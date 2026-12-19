import type { Readable } from "node:stream";
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";
import {
  assertBoardAccess,
  assertCanEdit,
  assertPermission,
} from "@kan/server/utils/permissions";
import {
  generateAttachmentUrl,
  generateUID,
  uploadObject,
} from "@kan/shared/utils";

import type { SetBoardBackgroundDto } from "./dto/board-background.dto.js";
import { assertFound } from "../../common/assert-found.util.js";
import { publishBoardChange } from "../../common/realtime.js";
import { db } from "../../common/session.util.js";
import {
  BoardBackgroundPreviewError,
  deleteBoardBackgroundObjects,
  ensureBoardBackgroundPreviews,
  getBoardBackgroundPreviewKeys,
} from "./board-background-preview.js";

const log = createLogger("board-background");
const imageTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export const cleanBoardBackground = async (
  bucket: string,
  boardPublicId: string,
  s3Key: string,
) => {
  const deletions = await deleteBoardBackgroundObjects({
    bucket,
    boardPublicId,
    s3Key,
  });
  for (const { key, result } of deletions) {
    if (result?.status === "rejected")
      log.warn(
        { err: result.reason, key, boardPublicId },
        "Failed to delete board background object",
      );
  }
};

@Injectable()
export class BoardBackgroundService {
  private async getEditableBoard(boardPublicId: string, userId: string) {
    const board = await assertFound(
      boardRepo.getWorkspaceAndBoardIdByBoardPublicId(db, boardPublicId),
      "Board not found",
    );
    if (board.deletedAt) throw new NotFoundException("Board not found");
    await assertCanEdit(
      db,
      userId,
      board.workspaceId,
      "board:edit",
      board.createdBy,
    );
    await assertBoardAccess(db, userId, board);
    return board;
  }

  async set(
    input: SetBoardBackgroundDto & { boardPublicId: string; userId: string },
  ) {
    const { boardPublicId, userId, background } = input;
    await this.getEditableBoard(boardPublicId, userId);
    const updated = await assertFound(
      boardRepo.replaceBackground(db, { boardPublicId, background }),
      "Board not found",
    );
    const bucket = process.env.NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME;
    if (bucket && updated.previousImageKey)
      await cleanBoardBackground(
        bucket,
        boardPublicId,
        updated.previousImageKey,
      );
    publishBoardChange(updated.id);
    return { success: true };
  }

  async upload(input: {
    boardPublicId: string;
    userId: string;
    filename: string;
    contentType: string;
    size: number;
    body: Readable;
  }) {
    const { boardPublicId, userId } = input;
    const board = await this.getEditableBoard(boardPublicId, userId);
    if (!imageTypes.has(input.contentType))
      throw new BadRequestException("Unsupported board background image type");
    const workspace = await assertFound(
      workspaceRepo.getById(db, board.workspaceId),
      "Workspace not found",
    );
    const bucket = process.env.NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME;
    if (!bucket)
      throw new InternalServerErrorException(
        "Attachments bucket not configured",
      );
    const filename = input.filename
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .substring(0, 200);
    const imageKey = `${workspace.publicId}/board-backgrounds/${boardPublicId}/${generateUID()}-${filename}`;

    const updated = await (async () => {
      try {
        await uploadObject(
          bucket,
          imageKey,
          input.body,
          input.contentType,
          input.size,
        );
        await ensureBoardBackgroundPreviews({
          bucket,
          boardPublicId,
          s3Key: imageKey,
        });
        return await assertFound(
          boardRepo.replaceBackground(db, {
            boardPublicId,
            background: { kind: "image", imageKey },
          }),
          "Board not found",
        );
      } catch (error) {
        await cleanBoardBackground(bucket, boardPublicId, imageKey);
        if (error instanceof BoardBackgroundPreviewError) {
          if (error.code !== "STORAGE_FAILURE")
            throw new BadRequestException(error.message, { cause: error });
          throw new InternalServerErrorException(
            "Failed to process board background",
            { cause: error },
          );
        }
        throw error;
      }
    })();
    if (updated.previousImageKey)
      await cleanBoardBackground(
        bucket,
        boardPublicId,
        updated.previousImageKey,
      );
    publishBoardChange(updated.id);
    return { success: true };
  }

  async urls(input: { boardPublicIds: string[]; userId?: string }) {
    const boardPublicIds = [...new Set(input.boardPublicIds)];
    const boards = await boardRepo.getBackgroundsByPublicIds(
      db,
      boardPublicIds,
    );
    if (boards.length !== boardPublicIds.length)
      throw new NotFoundException("One or more boards were not found");

    const privateBoards = boards.filter(
      ({ visibility }) => visibility !== "public",
    );
    const { userId } = input;
    if (privateBoards.length && !userId) throw new UnauthorizedException();
    if (userId) {
      const workspaceIds = [
        ...new Set(privateBoards.map(({ workspaceId }) => workspaceId)),
      ];
      await Promise.all(
        workspaceIds.map((id) =>
          assertPermission(db, userId, id, "board:view"),
        ),
      );
      await Promise.all(
        privateBoards.map((board) => assertBoardAccess(db, userId, board)),
      );
    }

    return Object.fromEntries(
      await Promise.all(
        boards.map(async (board) => {
          if (!board.backgroundImageKey) return [board.publicId, null] as const;
          const previews = await Promise.all(
            getBoardBackgroundPreviewKeys(
              board.publicId,
              board.backgroundImageKey,
            ).map(async ({ width, key }) => {
              const url = await generateAttachmentUrl(key);
              return url ? { width, url } : null;
            }),
          );
          return [
            board.publicId,
            previews.filter((preview) => preview !== null),
          ] as const;
        }),
      ),
    );
  }
}
