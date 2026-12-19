import type { Readable } from "node:stream";
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";

import * as cardRepo from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import * as cardAttachmentRepo from "@kan/db/repository/cardAttachment.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";
import {
  assertBoardAccess,
  assertPermission,
} from "@kan/server/utils/permissions";
import {
  generateUID,
  generateUploadUrl,
  getObjectMetadata,
  uploadObject,
} from "@kan/shared/utils";

import { assertFound } from "../../common/assert-found.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import { deleteCardCoverObjects } from "../card/card-cover-preview.js";

const log = createLogger("attachment");

const getBucket = () => process.env.NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME;

const sanitizeFilename = (filename: string) =>
  filename.replace(/[^a-zA-Z0-9._-]/g, "_").substring(0, 200);

@Injectable()
export class AttachmentService {
  private async assertCanEditCard(cardPublicId: string, userId: string) {
    const card = await assertFound(
      cardRepo.getWorkspaceAndCardIdByCardPublicId(db, cardPublicId),
      `Card with public ID ${cardPublicId} not found`,
    );

    await assertPermission(db, userId, card.workspaceId, "card:edit");
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    return card;
  }

  private async keyPrefix(card: { workspaceId: number }, cardPublicId: string) {
    const workspace = await assertFound(
      workspaceRepo.getById(db, card.workspaceId),
      `Workspace not found`,
    );
    return `${workspace.publicId}/${cardPublicId}/`;
  }

  private bucket() {
    const bucket = getBucket();
    if (!bucket)
      throw new InternalServerErrorException(
        `Attachments bucket not configured`,
      );
    return bucket;
  }

  async generateUploadUrl(input: {
    cardPublicId: string;
    filename: string;
    contentType: string;
    userId: string;
  }) {
    const card = await this.assertCanEditCard(input.cardPublicId, input.userId);
    const bucket = this.bucket();
    const key = `${await this.keyPrefix(card, input.cardPublicId)}${generateUID()}-${sanitizeFilename(input.filename)}`;

    const url = await generateUploadUrl(bucket, key, input.contentType, 3600);

    return { url, key };
  }

  async upload(input: {
    cardPublicId: string;
    body: Readable;
    filename: string;
    contentType: string;
    size: number;
    userId: string;
  }) {
    const card = await this.assertCanEditCard(input.cardPublicId, input.userId);
    const bucket = this.bucket();
    const filename = sanitizeFilename(input.filename);
    const s3Key = `${await this.keyPrefix(card, input.cardPublicId)}${generateUID()}-${filename}`;

    await uploadObject(
      bucket,
      s3Key,
      input.body,
      input.contentType,
      input.size,
    );

    return this.saveAttachment(card, {
      cardPublicId: input.cardPublicId,
      s3Key,
      filename,
      originalFilename: input.filename,
      contentType: input.contentType,
      size: input.size,
      userId: input.userId,
    });
  }

  async confirm(input: {
    cardPublicId: string;
    s3Key: string;
    filename: string;
    originalFilename: string;
    contentType: string;
    size: number;
    userId: string;
  }) {
    const card = await this.assertCanEditCard(input.cardPublicId, input.userId);

    const prefix = await this.keyPrefix(card, input.cardPublicId);
    const filename = input.s3Key.slice(prefix.length);
    if (!input.s3Key.startsWith(prefix) || !filename || filename.includes("/"))
      throw new BadRequestException("Invalid attachment key");

    const object = await getObjectMetadata(this.bucket(), input.s3Key);
    if (!object)
      throw new BadRequestException("Uploaded attachment object not found");
    if (object.contentLength !== input.size)
      throw new BadRequestException(
        "Uploaded attachment size does not match confirmation",
      );
    const contentType = object.contentType ?? input.contentType;
    if (contentType.length > 100)
      throw new BadRequestException(
        "Uploaded attachment content type is too long",
      );

    return this.saveAttachment(card, { ...input, contentType });
  }

  private async saveAttachment(
    card: { id: number; boardId: number },
    input: {
      cardPublicId: string;
      s3Key: string;
      filename: string;
      originalFilename: string;
      contentType: string;
      size: number;
      userId: string;
    },
  ) {
    const attachment = await cardAttachmentRepo.create(db, {
      cardId: card.id,
      filename: input.filename,
      originalFilename: input.originalFilename,
      contentType: input.contentType,
      size: input.size,
      s3Key: input.s3Key,
      createdBy: input.userId,
    });

    if (!attachment)
      throw new InternalServerErrorException("Failed to create attachment");

    await cardActivityRepo.create(db, {
      type: "card.updated.attachment.added",
      cardId: card.id,
      attachmentId: attachment.id,
      toTitle: input.originalFilename,
      createdBy: input.userId,
    });

    publishBoardChange(card.boardId, input.cardPublicId);

    return {
      publicId: attachment.publicId,
      filename: attachment.filename,
      originalFilename: attachment.originalFilename,
      contentType: attachment.contentType,
      size: attachment.size,
      createdAt: attachment.createdAt.toISOString(),
    };
  }

  async delete(input: { attachmentPublicId: string; userId: string }) {
    const attachment = await cardAttachmentRepo.getByPublicId(
      db,
      input.attachmentPublicId,
    );

    if (!attachment || attachment.deletedAt)
      throw new NotFoundException(
        `Attachment with public ID ${input.attachmentPublicId} not found`,
      );

    const board = attachment.card.list.board;
    await assertPermission(db, input.userId, board.workspaceId, "card:edit");
    await assertBoardAccess(db, input.userId, {
      id: board.id,
      workspaceId: board.workspaceId,
      type: board.type,
    });

    const deleted = await assertFound(
      cardAttachmentRepo.softDeleteWithActivity(db, {
        attachmentId: attachment.id,
        cardId: attachment.cardId,
        createdBy: input.userId,
      }),
      "Attachment not found",
    );

    const bucket = getBucket();
    if (bucket) {
      const deletions = await deleteCardCoverObjects({
        bucket,
        attachmentPublicId: deleted.publicId,
        s3Key: deleted.s3Key,
      });
      for (const { key, result } of deletions) {
        if (result?.status === "rejected")
          log.error(
            { err: result.reason, s3Key: key },
            "Failed to delete attachment object from S3",
          );
      }
    }

    publishBoardChange(board.id, attachment.card.publicId);

    return { success: true };
  }
}
