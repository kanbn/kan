import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";

import * as cardRepo from "@kan/db/repository/card.repo";
import { CardLabelBoardError } from "@kan/db/repository/card.repo";
import * as cardActivityRepo from "@kan/db/repository/cardActivity.repo";
import * as cardAttachmentRepo from "@kan/db/repository/cardAttachment.repo";
import * as cardCommentRepo from "@kan/db/repository/cardComment.repo";
import * as checklistRepo from "@kan/db/repository/checklist.repo";
import * as labelRepo from "@kan/db/repository/label.repo";
import * as listRepo from "@kan/db/repository/list.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";
import { mergeActivities } from "@kan/server/utils/activities";
import { createAvatarUrlResolver } from "@kan/server/utils/avatarUrls";
import { assertNoNewPausedMentions } from "@kan/server/utils/mention-permissions";
import { sendMentionEmails } from "@kan/server/utils/notifications";
import {
  assertBoardAccess,
  assertCanDelete,
  assertCanEdit,
  assertPermission,
  canSeeMemberEmails,
  filterBoardAssignable,
  hasPermission,
} from "@kan/server/utils/permissions";
import {
  createCardWebhookPayload,
  sendWebhooksForWorkspace,
} from "@kan/server/utils/webhook";
import { generateAttachmentUrl, normalizeDescription } from "@kan/shared/utils";

import type { SetCardCoverDto } from "./dto/card-cover.dto.js";
import { assertFound } from "../../common/assert-found.util.js";
import { badCursorAs400 } from "../../common/pagination.js";
import { publishBoardChange } from "../../common/realtime.js";
import { resolveSlot } from "../../common/resolve-slot.util.js";
import { db } from "../../common/session.util.js";
import { toJson } from "../../common/to-json.util.js";
import {
  CardCoverPreviewError,
  ensureCardCoverPreviews,
} from "./card-cover-preview.js";
import { formatCardCover } from "./card-cover.js";

const log = createLogger("card");

const withoutEmail = <T extends { email?: unknown }>({
  email: _email,
  ...rest
}: T) => rest;

const resolveCardSlot = (
  input: {
    index?: number;
    afterCardPublicId?: string;
    beforeCardPublicId?: string;
  },
  listId: number,
  movingCardId?: number,
) =>
  resolveSlot(
    {
      index: input.index,
      after: input.afterCardPublicId,
      before: input.beforeCardPublicId,
    },
    {
      after: "afterCardPublicId",
      before: "beforeCardPublicId",
      sibling: "card in the target list",
    },
    async (publicId) => {
      const anchor = await cardRepo.getByPublicId(db, publicId);
      return anchor &&
        !anchor.deletedAt &&
        !anchor.archivedAt &&
        anchor.listId === listId &&
        anchor.id !== movingCardId
        ? anchor.id
        : undefined;
    },
  );

@Injectable()
export class CardService {
  async create(input: {
    title: string;
    description: string;
    listPublicId: string;
    labelPublicIds: string[];
    memberPublicIds: string[];
    position: "start" | "end";
    dueDate?: Date | null;
    userId: string;
    userName: string;
  }) {
    const { userId } = input;
    const list = await listRepo.getWorkspaceAndListIdByListPublicId(
      db,
      input.listPublicId,
    );

    if (!list)
      throw new NotFoundException(
        `List with public ID ${input.listPublicId} not found`,
      );

    await assertPermission(db, userId, list.workspaceId, "card:create");
    await assertBoardAccess(db, userId, {
      id: list.boardId,
      workspaceId: list.workspaceId,
      type: list.boardType,
    });

    // Resolved before the card is created: the labels must belong to the
    // board the card is being created on, and a rejection after cardRepo.create
    // would leave the card behind with a 500 for what is a client-correctable
    // input.
    const labelsToLink = input.labelPublicIds.length
      ? await labelRepo.getAllByPublicIds(db, input.labelPublicIds)
      : [];

    // Every requested label must resolve. Accepting a subset would create the
    // card holding fewer labels than asked for, and report success.
    const requestedLabelIds = [...new Set(input.labelPublicIds)];

    if (labelsToLink.length !== requestedLabelIds.length)
      throw new NotFoundException(
        `Labels with public IDs (${input.labelPublicIds.join(", ")}) not found`,
      );

    const labelsFromAnotherBoard = labelsToLink.filter(
      (label) => label.boardId !== list.boardId,
    );

    if (labelsFromAnotherBoard.length)
      throw new BadRequestException(
        `Labels belong to a different board than list ${input.listPublicId}`,
      );

    const members = input.memberPublicIds.length
      ? await workspaceRepo.getAllMembersByPublicIds(
          db,
          input.memberPublicIds,
          list.workspaceId,
        )
      : [];

    if (members.length !== new Set(input.memberPublicIds).size)
      throw new NotFoundException(
        `Members with public IDs (${input.memberPublicIds.join(", ")}) not found`,
      );

    const assignableMembers = await filterBoardAssignable(
      db,
      { id: list.boardId, type: list.boardType },
      members,
    );

    if (assignableMembers.length !== members.length)
      throw new BadRequestException(
        `Members must be on the board to be assigned`,
      );

    if (members.some((member) => member.status === "paused"))
      throw new BadRequestException(
        `Paused members cannot be assigned to cards`,
      );

    const description = normalizeDescription(input.description);
    await assertNoNewPausedMentions(
      db,
      list.workspaceId,
      null,
      description ?? "",
    );

    const newCard = await cardRepo.create(db, {
      title: input.title,
      description,
      createdBy: userId,
      listId: list.id,
      workspaceId: list.workspaceId,
      position: input.position,
      dueDate: input.dueDate ?? null,
    });

    const newCardId = newCard.id;

    if (!newCardId)
      throw new InternalServerErrorException(`Failed to create card`);

    if (newCardId && labelsToLink.length) {
      const labelsInsert = labelsToLink.map((label) => ({
        cardId: newCardId,
        labelId: label.id,
      }));

      const cardLabels = await cardRepo.bulkCreateCardLabelRelationships(
        db,
        labelsInsert,
      );

      if (!cardLabels.length)
        throw new InternalServerErrorException(
          `Failed to create card label relationships`,
        );

      const cardActivitesInsert = cardLabels.map((cardLabel) => ({
        type: "card.updated.label.added" as const,
        cardId: cardLabel.cardId,
        labelId: cardLabel.labelId,
        createdBy: userId,
      }));

      await cardActivityRepo.bulkCreate(db, cardActivitesInsert);
    }

    if (newCardId && members.length) {
      const membersInsert = members.map((member) => ({
        cardId: newCardId,
        workspaceMemberId: member.id,
      }));

      const cardMembers =
        await cardRepo.bulkCreateCardWorkspaceMemberRelationships(
          db,
          membersInsert,
        );

      if (!cardMembers.length)
        throw new InternalServerErrorException(
          `Failed to create card member relationships`,
        );

      const cardActivitesInsert = cardMembers.map((cardMember) => ({
        type: "card.updated.member.added" as const,
        cardId: cardMember.cardId,
        workspaceMemberId: cardMember.workspaceMemberId,
        createdBy: userId,
      }));

      await cardActivityRepo.bulkCreate(db, cardActivitesInsert);
    }

    if (input.description) {
      void sendMentionEmails({
        db: db,
        cardPublicId: newCard.publicId,
        previousHtml: null,
        nextHtml: input.description,
        commenterUserId: userId,
      });
    }

    // Fire webhooks (non-blocking)
    sendWebhooksForWorkspace(
      db,
      list.workspaceId,
      createCardWebhookPayload(
        "card.created",
        {
          publicId: newCard.publicId,
          title: input.title,
          description: input.description,
          dueDate: input.dueDate ?? null,
          listPublicId: list.publicId,
        },
        {
          boardPublicId: list.boardPublicId,
          boardName: list.boardName,
          listName: list.name,
          user: { id: userId, name: input.userName },
        },
      ),
    ).catch((error) => {
      log.error({ err: error }, "Webhook delivery failed");
    });

    publishBoardChange(list.boardId, newCard.publicId);

    return this.byId({ cardPublicId: newCard.publicId, userId });
  }

  async addComment(input: {
    cardPublicId: string;
    comment: string;
    userId: string;
  }) {
    const { userId } = input;
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertPermission(db, userId, card.workspaceId, "comment:create");
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    await assertNoNewPausedMentions(db, card.workspaceId, null, input.comment);

    const newComment = await cardCommentRepo.create(db, {
      comment: input.comment,
      createdBy: userId,
      cardId: card.id,
    });

    if (!newComment?.id)
      throw new InternalServerErrorException(`Failed to create comment`);

    await cardActivityRepo.create(db, {
      type: "card.updated.comment.added" as const,
      cardId: card.id,
      commentId: newComment.id,
      toComment: newComment.comment,
      createdBy: userId,
    });

    void sendMentionEmails({
      db: db,
      cardPublicId: input.cardPublicId,
      previousHtml: null,
      nextHtml: input.comment,
      commenterUserId: userId,
      commentId: newComment.id,
    });

    publishBoardChange(card.boardId, input.cardPublicId);

    return this.getComment({ ...input, commentPublicId: newComment.publicId });
  }

  async getComment(input: {
    cardPublicId: string;
    commentPublicId: string;
    userId: string;
  }) {
    const card = await assertFound(
      cardRepo.getWorkspaceAndCardIdByCardPublicId(db, input.cardPublicId),
      `Card with public ID ${input.cardPublicId} not found`,
    );

    await assertPermission(db, input.userId, card.workspaceId, "comment:view");
    await assertBoardAccess(db, input.userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    const comment = await cardCommentRepo.getByPublicId(
      db,
      input.commentPublicId,
    );

    if (comment?.cardId !== card.id)
      throw new NotFoundException(
        `Comment with public ID ${input.commentPublicId} not found`,
      );

    return {
      publicId: comment.publicId,
      comment: comment.comment,
      createdBy: comment.createdBy,
      createdAt: comment.createdAt.toISOString(),
      updatedAt: comment.updatedAt?.toISOString() ?? null,
    };
  }

  async updateComment(input: {
    cardPublicId: string;
    commentPublicId: string;
    comment: string;
    userId: string;
  }) {
    const { userId } = input;
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    const existingComment = await cardCommentRepo.getByPublicId(
      db,
      input.commentPublicId,
    );

    if (existingComment?.cardId !== card.id)
      throw new NotFoundException(
        `Comment with public ID ${input.commentPublicId} not found`,
      );

    await assertCanEdit(
      db,
      userId,
      card.workspaceId,
      "comment:edit",
      existingComment.createdBy,
    );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    await assertNoNewPausedMentions(
      db,
      card.workspaceId,
      existingComment.comment,
      input.comment,
    );

    const updatedComment = await cardCommentRepo.update(db, {
      id: existingComment.id,
      comment: input.comment,
    });

    if (!updatedComment?.id)
      throw new InternalServerErrorException(`Failed to update comment`);

    await cardActivityRepo.create(db, {
      type: "card.updated.comment.updated" as const,
      cardId: card.id,
      commentId: updatedComment.id,
      fromComment: existingComment.comment,
      toComment: updatedComment.comment,
      createdBy: userId,
    });

    void sendMentionEmails({
      db: db,
      cardPublicId: input.cardPublicId,
      previousHtml: existingComment.comment,
      nextHtml: input.comment,
      commenterUserId: userId,
      commentId: updatedComment.id,
    });

    publishBoardChange(card.boardId, input.cardPublicId);

    return this.getComment(input);
  }

  async deleteComment(input: {
    cardPublicId: string;
    commentPublicId: string;
    userId: string;
  }) {
    const { userId } = input;
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    const existingComment = await cardCommentRepo.getByPublicId(
      db,
      input.commentPublicId,
    );

    if (existingComment?.cardId !== card.id)
      throw new NotFoundException(
        `Comment with public ID ${input.commentPublicId} not found`,
      );

    await assertCanDelete(
      db,
      userId,
      card.workspaceId,
      "comment:delete",
      existingComment.createdBy,
    );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    const deletedComment = await cardCommentRepo.softDelete(db, {
      commentId: existingComment.id,
      deletedAt: new Date(),
      deletedBy: userId,
    });

    if (!deletedComment)
      throw new InternalServerErrorException(`Failed to delete comment`);

    await cardActivityRepo.create(db, {
      type: "card.updated.comment.deleted" as const,
      cardId: card.id,
      commentId: existingComment.id,
      createdBy: userId,
    });

    publishBoardChange(card.boardId, input.cardPublicId);

    return { publicId: input.commentPublicId };
  }

  private async editableCard(cardPublicId: string, userId: string) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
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

  private async cardAndLabel(input: {
    cardPublicId: string;
    labelPublicId: string;
    userId: string;
  }) {
    const card = await this.editableCard(input.cardPublicId, input.userId);
    const label = await labelRepo.getByPublicId(db, input.labelPublicId);

    if (!label)
      throw new NotFoundException(
        `Label with public ID ${input.labelPublicId} not found`,
      );

    return { card, ids: { cardId: card.id, labelId: label.id } };
  }

  private async cardAndMember(input: {
    cardPublicId: string;
    workspaceMemberPublicId: string;
    userId: string;
  }) {
    const card = await this.editableCard(input.cardPublicId, input.userId);
    const member = await workspaceRepo.getMemberByPublicId(
      db,
      input.workspaceMemberPublicId,
      card.workspaceId,
    );

    if (!member)
      throw new NotFoundException(
        `Member with public ID ${input.workspaceMemberPublicId} not found`,
      );

    return { card, member, ids: { cardId: card.id, memberId: member.id } };
  }

  // Adding a label the card already has changes nothing.
  async addLabel(input: {
    cardPublicId: string;
    labelPublicId: string;
    userId: string;
  }) {
    const { card, ids } = await this.cardAndLabel(input);

    // This path isn't pre-validated, so map the domain error to a 4xx, not a 500.
    const added = await cardRepo
      .createCardLabelRelationship(db, ids)
      .catch((error: unknown) => {
        if (error instanceof CardLabelBoardError)
          throw error.violation === "board_mismatch"
            ? new BadRequestException(error.message)
            : new NotFoundException(error.message);
        throw error;
      });

    if (added) {
      await cardActivityRepo.create(db, {
        type: "card.updated.label.added" as const,
        cardId: card.id,
        labelId: ids.labelId,
        createdBy: input.userId,
      });
      publishBoardChange(card.boardId, input.cardPublicId);
    }

    return { success: true };
  }

  // Removing a label the card doesn't have changes nothing.
  async removeLabel(input: {
    cardPublicId: string;
    labelPublicId: string;
    userId: string;
  }) {
    const { card, ids } = await this.cardAndLabel(input);

    if (await cardRepo.hardDeleteCardLabelRelationship(db, ids)) {
      await cardActivityRepo.create(db, {
        type: "card.updated.label.removed" as const,
        cardId: card.id,
        labelId: ids.labelId,
        createdBy: input.userId,
      });
      publishBoardChange(card.boardId, input.cardPublicId);
    }

    return { success: true };
  }

  async addMember(input: {
    cardPublicId: string;
    workspaceMemberPublicId: string;
    userId: string;
  }) {
    const { card, member, ids } = await this.cardAndMember(input);

    const [assignable] = await filterBoardAssignable(
      db,
      { id: card.boardId, type: card.boardType },
      [member],
    );

    if (!assignable)
      throw new BadRequestException(`Member is not on this board`);

    if (member.status === "paused")
      throw new BadRequestException(
        `Paused members cannot be assigned to cards`,
      );

    const { success: added } = await cardRepo.createCardMemberRelationship(
      db,
      ids,
    );

    if (added) {
      await cardActivityRepo.create(db, {
        type: "card.updated.member.added" as const,
        cardId: card.id,
        workspaceMemberId: member.id,
        createdBy: input.userId,
      });
      publishBoardChange(card.boardId, input.cardPublicId);
    }

    return { success: true };
  }

  async removeMember(input: {
    cardPublicId: string;
    workspaceMemberPublicId: string;
    userId: string;
  }) {
    const { card, member, ids } = await this.cardAndMember(input);

    const { success: removed } =
      await cardRepo.hardDeleteCardMemberRelationship(db, ids);

    if (removed) {
      await cardActivityRepo.create(db, {
        type: "card.updated.member.removed" as const,
        cardId: card.id,
        workspaceMemberId: member.id,
        createdBy: input.userId,
      });
      publishBoardChange(card.boardId, input.cardPublicId);
    }

    return { success: true };
  }

  // Cards on public boards can be read signed out, so emails are only shown
  // to workspace members.
  private async getViewableCard(input: {
    cardPublicId: string;
    userId?: string;
  }) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    if (card.workspaceVisibility === "private" || card.archivedAt) {
      const userId = input.userId;

      if (!userId) throw new UnauthorizedException(`User not authenticated`);

      await assertPermission(db, userId, card.workspaceId, "card:view");
      await assertBoardAccess(db, userId, {
        id: card.boardId,
        workspaceId: card.workspaceId,
        type: card.boardType,
      });
      return {
        card,
        showEmails: await canSeeMemberEmails(db, userId, card.workspaceId),
      };
    }

    const showEmails =
      !!input.userId &&
      (await hasPermission(db, input.userId, card.workspaceId, "card:view")) &&
      (await canSeeMemberEmails(db, input.userId, card.workspaceId));
    return { card, showEmails };
  }

  async byId(input: { cardPublicId: string; userId?: string }) {
    const { showEmails } = await this.getViewableCard(input);

    const result = await cardRepo.getWithListAndMembersByPublicId(
      db,
      input.cardPublicId,
    );

    if (!result)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    const attachmentsWithUrls = await Promise.all(
      result.attachments.map(async (attachment) => {
        const [url, downloadUrl] = await Promise.all([
          generateAttachmentUrl(attachment.s3Key),
          generateAttachmentUrl(
            attachment.s3Key,
            undefined,
            attachment.originalFilename,
          ),
        ]);
        return {
          publicId: attachment.publicId,
          contentType: attachment.contentType,
          originalFilename: attachment.originalFilename,
          size: attachment.size,
          url,
          downloadUrl,
        };
      }),
    );

    return toJson({
      ...result,
      cover: formatCardCover(result),
      attachments: attachmentsWithUrls,
      members: showEmails ? result.members : result.members.map(withoutEmail),
    });
  }

  async setCover(
    input: SetCardCoverDto & {
      cardPublicId: string;
      userId: string;
      userName: string;
    },
  ) {
    const { cardPublicId, userId } = input;
    const card = await assertFound(
      cardRepo.getWorkspaceAndCardIdByCardPublicId(db, cardPublicId),
      "Card not found",
    );
    await assertCanEdit(
      db,
      userId,
      card.workspaceId,
      "card:edit",
      card.createdBy,
    );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    const existing = await assertFound(
      cardRepo.getByPublicId(db, cardPublicId),
      "Card not found",
    );
    const coverColourCode =
      input.cover?.kind === "colour" ? input.cover.colourCode : null;
    const coverAttachmentPublicId =
      input.cover?.kind === "attachment"
        ? input.cover.attachmentPublicId
        : null;
    const coverSize = input.cover?.size ?? existing.coverSize;
    const previousCover = formatCardCover(existing);

    if (coverAttachmentPublicId) {
      const attachment = await assertFound(
        cardAttachmentRepo.getCoverCandidateByPublicId(
          db,
          coverAttachmentPublicId,
        ),
        "Cover attachment not found",
      );
      if (attachment.cardId !== existing.id || attachment.deletedAt)
        throw new BadRequestException(
          "Cover must be an active attachment on this card",
        );
      const bucket = process.env.NEXT_PUBLIC_ATTACHMENTS_BUCKET_NAME;
      if (!bucket)
        throw new InternalServerErrorException(
          "Attachments bucket not configured",
        );

      try {
        const preview = await ensureCardCoverPreviews({
          bucket,
          attachmentPublicId: attachment.publicId,
          s3Key: attachment.s3Key,
        });
        if (
          preview.sourceContentType &&
          preview.sourceContentType !== attachment.contentType
        )
          await cardAttachmentRepo.updateContentType(db, {
            attachmentId: attachment.id,
            contentType: preview.sourceContentType,
          });
      } catch (error) {
        if (
          error instanceof CardCoverPreviewError &&
          error.code !== "STORAGE_FAILURE"
        )
          throw new BadRequestException(error.message, { cause: error });
        throw new InternalServerErrorException(
          "Failed to prepare card cover previews",
          { cause: error },
        );
      }
    }

    if (
      existing.coverColourCode === coverColourCode &&
      (existing.coverAttachment?.publicId ?? null) ===
        coverAttachmentPublicId &&
      existing.coverSize === coverSize
    )
      return { publicId: existing.publicId, cover: previousCover };

    const result = await cardRepo.updateCover(db, {
      cardPublicId,
      coverColourCode,
      coverAttachmentPublicId,
      coverSize,
      createdBy: userId,
    });
    if (!result)
      throw new ConflictException(
        "Card or attachment changed while the cover was being updated",
      );
    const cover = formatCardCover({
      coverColourCode,
      coverAttachment: coverAttachmentPublicId
        ? { publicId: coverAttachmentPublicId }
        : null,
      coverSize,
    });
    publishBoardChange(card.boardId, cardPublicId);
    void sendWebhooksForWorkspace(
      db,
      card.workspaceId,
      createCardWebhookPayload(
        "card.updated",
        {
          publicId: result.publicId,
          title: result.title,
          description: result.description,
          dueDate: result.dueDate,
          listPublicId: existing.list.publicId,
          cover,
        },
        {
          boardPublicId: card.boardPublicId,
          boardName: card.boardName,
          listName: existing.list.name,
          user: { id: userId, name: input.userName },
          changes: { cover: { from: previousCover, to: cover } },
        },
      ),
    );
    return { publicId: result.publicId, cover };
  }

  async getActivities(input: {
    cardPublicId: string;
    limit: number;
    cursor?: string;
    order: "oldest" | "newest";
    userId?: string;
  }) {
    const { card, showEmails } = await this.getViewableCard(input);

    const result = await cardActivityRepo
      .getPaginatedActivities(db, card.id, {
        limit: input.limit,
        cursor: input.cursor,
        order: input.order,
      })
      .catch(badCursorAs400);

    const resolveAvatarUrl = createAvatarUrlResolver();
    const activitiesWithAvatarUrls = await Promise.all(
      result.activities.map(async (activity) => {
        const updatedActivity = { ...activity };

        if (activity.user?.image) {
          const userAvatarUrl = await resolveAvatarUrl(activity.user.image);
          updatedActivity.user = {
            ...activity.user,
            image: userAvatarUrl,
          };
        }

        if (activity.member?.user?.image) {
          const memberAvatarUrl = await resolveAvatarUrl(
            activity.member.user.image,
          );
          updatedActivity.member = {
            ...activity.member,
            user: {
              ...activity.member.user,
              image: memberAvatarUrl,
            },
          };
        }

        return updatedActivity;
      }),
    );

    const chronologicalActivities =
      input.order === "newest"
        ? [...activitiesWithAvatarUrls].reverse()
        : activitiesWithAvatarUrls;
    const mergedActivities = mergeActivities(chronologicalActivities);
    const orderedActivities =
      input.order === "newest"
        ? [...mergedActivities].reverse()
        : mergedActivities;

    return toJson({
      results: showEmails
        ? orderedActivities
        : orderedActivities.map((activity) => ({
            ...activity,
            user: activity.user && withoutEmail(activity.user),
            member: activity.member && {
              ...activity.member,
              user: activity.member.user && withoutEmail(activity.member.user),
            },
          })),
      nextCursor: result.nextCursor,
    });
  }

  async update(input: {
    cardPublicId: string;
    title?: string;
    description?: string;
    index?: number;
    afterCardPublicId?: string;
    beforeCardPublicId?: string;
    listPublicId?: string;
    dueDate?: Date | null;
    userId: string;
    userName: string;
  }) {
    const { userId } = input;
    const card = await this.getEditableCard(input);

    if (
      card.archivedAt &&
      [
        input.index,
        input.afterCardPublicId,
        input.beforeCardPublicId,
        input.listPublicId,
      ].some((value) => value !== undefined)
    )
      throw new BadRequestException(
        `Archived cards cannot be moved. Unarchive the card first.`,
      );

    const existingCard = await cardRepo.getByPublicId(db, input.cardPublicId);

    let newListId: number | undefined;
    let newList:
      | {
          id: number;
          publicId: string;
          name: string;
          boardId: number;
          workspaceId: number;
          boardType: string;
        }
      | undefined;

    if (input.listPublicId) {
      newList = await listRepo.getByPublicId(db, input.listPublicId);

      if (!newList)
        throw new NotFoundException(
          `List with public ID ${input.listPublicId} not found`,
        );

      if (newList.workspaceId !== card.workspaceId)
        throw new BadRequestException(
          `Target list must be in the same workspace`,
        );

      await assertBoardAccess(db, userId, {
        id: newList.boardId,
        workspaceId: newList.workspaceId,
        type: newList.boardType,
      });

      newListId = newList.id;
    }

    if (!existingCard) {
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );
    }

    const slot = await resolveCardSlot(
      input,
      newListId ?? existingCard.listId,
      existingCard.id,
    );

    let result:
      | {
          id: number;
          title: string;
          description: string | null;
          publicId: string;
          dueDate: Date | null;
        }
      | undefined;

    const previousDueDate = existingCard.dueDate;
    const normalizedDescription =
      input.description !== undefined
        ? normalizeDescription(input.description)
        : undefined;
    const descriptionChanged =
      normalizedDescription !== undefined &&
      existingCard.description !== normalizedDescription;

    if (descriptionChanged)
      await assertNoNewPausedMentions(
        db,
        card.workspaceId,
        existingCard.description,
        normalizedDescription ?? "",
      );

    if (
      input.title ||
      normalizedDescription !== undefined ||
      input.dueDate !== undefined
    ) {
      result = await cardRepo.update(
        db,
        {
          ...(input.title && { title: input.title }),
          ...(normalizedDescription !== undefined && {
            description: normalizedDescription,
          }),
          ...(input.dueDate !== undefined && { dueDate: input.dueDate }),
        },
        { cardPublicId: input.cardPublicId },
      );
    }

    if (slot || newListId !== undefined) {
      result = await cardRepo.reorder(db, {
        cardId: existingCard.id,
        slot: slot ?? {},
        newListId: newListId,
      });
    }

    if (!result)
      throw new InternalServerErrorException(`Failed to update card`);

    const activities = [];

    if (input.title && existingCard.title !== input.title) {
      activities.push({
        type: "card.updated.title" as const,
        cardId: result.id,
        createdBy: userId,
        fromTitle: existingCard.title,
        toTitle: input.title,
      });
    }

    if (descriptionChanged) {
      activities.push({
        type: "card.updated.description" as const,
        cardId: result.id,
        createdBy: userId,
        fromDescription: existingCard.description ?? undefined,
        toDescription: normalizedDescription ?? undefined,
      });

      if (normalizedDescription) {
        void sendMentionEmails({
          db: db,
          cardPublicId: input.cardPublicId,
          previousHtml: existingCard.description,
          nextHtml: normalizedDescription,
          commenterUserId: userId,
        });
      }
    }

    if (
      input.dueDate !== undefined &&
      previousDueDate?.getTime() !== input.dueDate?.getTime()
    ) {
      let activityType:
        | "card.updated.dueDate.added"
        | "card.updated.dueDate.updated"
        | "card.updated.dueDate.removed";

      if (!previousDueDate) {
        activityType = "card.updated.dueDate.added";
      } else if (!input.dueDate) {
        activityType = "card.updated.dueDate.removed";
      } else {
        activityType = "card.updated.dueDate.updated";
      }

      activities.push({
        type: activityType,
        cardId: result.id,
        createdBy: userId,
        fromDueDate: previousDueDate ?? undefined,
        toDueDate: input.dueDate ?? undefined,
      });
    }

    if (newListId && existingCard.listId !== newListId) {
      activities.push({
        type: "card.updated.list" as const,
        cardId: result.id,
        createdBy: userId,
        fromListId: existingCard.listId,
        toListId: newListId,
      });
    }

    // Moving to another board unassigns anyone who isn't on that board.
    if (newList && newList.boardId !== card.boardId) {
      const assignees = await cardRepo.getAssignees(db, card.id);
      const keep = new Set(
        (
          await filterBoardAssignable(
            db,
            { id: newList.boardId, type: newList.boardType },
            assignees,
          )
        ).map((member) => member.id),
      );

      for (const member of assignees.filter((m) => !keep.has(m.id))) {
        await cardRepo.hardDeleteCardMemberRelationship(db, {
          cardId: card.id,
          memberId: member.id,
        });
        activities.push({
          type: "card.updated.member.removed" as const,
          cardId: card.id,
          workspaceMemberId: member.id,
          createdBy: userId,
        });
      }
    }

    if (activities.length > 0) {
      await cardActivityRepo.bulkCreate(db, activities);
    }

    const webhookChanges: Record<string, { from: unknown; to: unknown }> = {};
    if (input.title && existingCard.title !== input.title) {
      webhookChanges.title = { from: existingCard.title, to: input.title };
    }
    if (descriptionChanged) {
      webhookChanges.description = {
        from: existingCard.description,
        to: normalizedDescription,
      };
    }
    if (
      input.dueDate !== undefined &&
      previousDueDate?.getTime() !== input.dueDate?.getTime()
    ) {
      webhookChanges.dueDate = { from: previousDueDate, to: input.dueDate };
    }
    // newList is set exactly when listPublicId was given and resolved.
    const movedToList =
      newList && existingCard.listId !== newList.id ? newList : undefined;
    const movedToNewList = Boolean(movedToList);
    const currentWebhookListPublicId =
      movedToList?.publicId ?? existingCard.list.publicId;
    const currentWebhookListName = movedToList?.name ?? existingCard.list.name;

    if (movedToList) {
      webhookChanges.listPublicId = {
        from: existingCard.list.publicId,
        to: movedToList.publicId,
      };
    }

    // Fire webhooks (non-blocking)
    sendWebhooksForWorkspace(
      db,
      card.workspaceId,
      createCardWebhookPayload(
        movedToNewList ? "card.moved" : "card.updated",
        {
          publicId: result.publicId,
          title: result.title,
          description: result.description,
          dueDate: result.dueDate,
          listPublicId: currentWebhookListPublicId,
        },
        {
          boardPublicId: card.boardPublicId,
          boardName: card.boardName,
          listName: currentWebhookListName,
          user: { id: userId, name: input.userName },
          changes:
            Object.keys(webhookChanges).length > 0 ? webhookChanges : undefined,
        },
      ),
    ).catch((error) => {
      log.error({ err: error }, "Webhook delivery failed");
    });

    publishBoardChange(card.boardId, input.cardPublicId);
    if (newList && newList.boardId !== card.boardId)
      publishBoardChange(newList.boardId, input.cardPublicId);

    return this.byId(input);
  }

  async delete(input: {
    cardPublicId: string;
    userId: string;
    userName: string;
  }) {
    const { userId } = input;
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertCanDelete(
      db,
      userId,
      card.workspaceId,
      "card:delete",
      card.createdBy,
    );
    await assertBoardAccess(db, userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    // Fetched first: the webhook describes the card as it was.
    const fullCard = await cardRepo.getByPublicId(db, input.cardPublicId);

    await cardRepo.softDelete(db, {
      cardId: card.id,
      deletedAt: new Date(),
      deletedBy: userId,
    });

    await cardActivityRepo.create(db, {
      type: "card.deleted",
      cardId: card.id,
      createdBy: userId,
    });

    if (fullCard) this.sendCardWebhook("card.deleted", card, fullCard, input);

    publishBoardChange(card.boardId, input.cardPublicId);

    return { success: true };
  }

  async archive(input: {
    cardPublicId: string;
    userId: string;
    userName: string;
  }) {
    const card = await this.getEditableCard(input);

    if (card.boardType === "template")
      throw new BadRequestException(`Template cards cannot be archived`);

    const archived = await cardRepo.archive(db, {
      cardId: card.id,
      archivedAt: new Date(),
      archivedBy: input.userId,
    });

    if (!archived) throw new BadRequestException(`Card is already archived`);

    await cardActivityRepo.create(db, {
      type: "card.archived",
      cardId: card.id,
      createdBy: input.userId,
    });

    const fullCard = await cardRepo.getByPublicId(db, input.cardPublicId);
    if (fullCard) this.sendCardWebhook("card.archived", card, fullCard, input);

    publishBoardChange(card.boardId, input.cardPublicId);

    return this.byId(input);
  }

  async unarchive(input: {
    cardPublicId: string;
    userId: string;
    userName: string;
  }) {
    const card = await this.getEditableCard(input);

    if (!card.archivedAt) throw new BadRequestException(`Card is not archived`);

    const list = await cardRepo.unarchive(db, {
      cardId: card.id,
      boardId: card.boardId,
      listPublicId: card.listPublicId,
    });

    if (!list)
      throw new BadRequestException(
        `Could not unarchive the card. Its board needs at least one list.`,
      );

    await cardActivityRepo.create(db, {
      type: "card.unarchived",
      cardId: card.id,
      createdBy: input.userId,
      toListId: list.id,
    });

    const fullCard = await cardRepo.getByPublicId(db, input.cardPublicId);
    if (fullCard)
      this.sendCardWebhook("card.unarchived", card, fullCard, input);

    publishBoardChange(card.boardId, input.cardPublicId);

    return this.byId(input);
  }

  private async getEditableCard(input: {
    cardPublicId: string;
    userId: string;
  }) {
    const card = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!card)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertCanEdit(
      db,
      input.userId,
      card.workspaceId,
      "card:edit",
      card.createdBy,
    );
    await assertBoardAccess(db, input.userId, {
      id: card.boardId,
      workspaceId: card.workspaceId,
      type: card.boardType,
    });

    return card;
  }

  private sendCardWebhook(
    event: "card.archived" | "card.unarchived" | "card.deleted",
    card: { workspaceId: number; boardPublicId: string; boardName: string },
    fullCard: NonNullable<Awaited<ReturnType<typeof cardRepo.getByPublicId>>>,
    user: { userId: string; userName: string },
  ) {
    sendWebhooksForWorkspace(
      db,
      card.workspaceId,
      createCardWebhookPayload(
        event,
        {
          publicId: fullCard.publicId,
          title: fullCard.title,
          description: fullCard.description,
          dueDate: fullCard.dueDate,
          listPublicId: fullCard.list.publicId,
        },
        {
          boardPublicId: card.boardPublicId,
          boardName: card.boardName,
          listName: fullCard.list.name,
          user: { id: user.userId, name: user.userName },
        },
      ),
    ).catch((error) => {
      log.error({ err: error }, "Webhook delivery failed");
    });
  }

  async duplicate(input: {
    cardPublicId: string;
    listPublicId: string;
    index?: number;
    afterCardPublicId?: string;
    beforeCardPublicId?: string;
    title?: string;
    copyLabels: boolean;
    copyMembers: boolean;
    copyChecklists: boolean;
    userId: string;
  }) {
    const { userId } = input;
    const sourceCardMeta = await cardRepo.getWorkspaceAndCardIdByCardPublicId(
      db,
      input.cardPublicId,
    );

    if (!sourceCardMeta)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    await assertPermission(
      db,
      userId,
      sourceCardMeta.workspaceId,
      "card:create",
    );
    await assertBoardAccess(db, userId, {
      id: sourceCardMeta.boardId,
      workspaceId: sourceCardMeta.workspaceId,
      type: sourceCardMeta.boardType,
    });

    const targetList = await listRepo.getWorkspaceAndListIdByListPublicId(
      db,
      input.listPublicId,
    );

    if (!targetList)
      throw new NotFoundException(
        `List with public ID ${input.listPublicId} not found`,
      );

    if (targetList.workspaceId !== sourceCardMeta.workspaceId)
      throw new BadRequestException(
        `Target list must be in the same workspace`,
      );

    await assertBoardAccess(db, userId, {
      id: targetList.boardId,
      workspaceId: targetList.workspaceId,
      type: targetList.boardType,
    });

    const sourceCard = await cardRepo.getWithListAndMembersByPublicId(
      db,
      input.cardPublicId,
    );

    if (!sourceCard)
      throw new NotFoundException(
        `Card with public ID ${input.cardPublicId} not found`,
      );

    // Checked before the card exists. cardRepo.create opens its own
    // transaction, so the router cannot roll it back: a refusal after this
    // point leaves a duplicate behind, and the caller retrying as the error
    // message suggests would make a second one.
    const sourceLabels = sourceCard.labels;
    const sourceLabelRecords =
      input.copyLabels && sourceLabels.length
        ? await labelRepo.getAllByPublicIds(
            db,
            sourceLabels.map((label) => label.publicId),
          )
        : [];

    if (
      sourceLabelRecords.some((label) => label.boardId !== targetList.boardId)
    )
      throw new BadRequestException(
        `Cannot copy labels to a list on a different board. Labels belong to a board, so duplicate with copyLabels: false when the target list is on another board.`,
      );

    const slot = await resolveCardSlot(input, targetList.id);

    const newCard = await cardRepo.create(db, {
      title: input.title ?? sourceCard.title,
      description: normalizeDescription(sourceCard.description),
      createdBy: userId,
      listId: targetList.id,
      workspaceId: targetList.workspaceId,
      position: slot ?? "end",
      dueDate: sourceCard.dueDate ?? null,
      coverColourCode: sourceCard.coverColourCode,
      coverSize: sourceCard.coverColourCode ? sourceCard.coverSize : "normal",
    });

    if (input.copyLabels && sourceLabelRecords.length) {
      const labels = sourceLabelRecords;
      if (labels.length) {
        const labelsInsert = labels.map((label) => ({
          cardId: newCard.id,
          labelId: label.id,
        }));
        await cardRepo.bulkCreateCardLabelRelationships(db, labelsInsert);
        const cardActivitesInsert = labels.map((cardLabel) => ({
          type: "card.updated.label.added" as const,
          cardId: newCard.id,
          labelId: cardLabel.id,
          createdBy: userId,
        }));
        await cardActivityRepo.bulkCreate(db, cardActivitesInsert);
      }
    }

    if (input.copyMembers && sourceCard.members.length) {
      const memberPublicIds = sourceCard.members.map((m) => m.publicId);
      // Drop anyone who isn't on the target board (e.g. copying a card
      // from a board they're on to one they aren't).
      const members = await filterBoardAssignable(
        db,
        { id: targetList.boardId, type: targetList.boardType },
        (
          await workspaceRepo.getAllMembersByPublicIds(
            db,
            memberPublicIds,
            sourceCardMeta.workspaceId,
          )
        ).filter((member) => member.status !== "paused"),
      );
      if (members.length) {
        const membersInsert = members.map((member) => ({
          cardId: newCard.id,
          workspaceMemberId: member.id,
        }));
        await cardRepo.bulkCreateCardWorkspaceMemberRelationships(
          db,
          membersInsert,
        );
        const cardActivitesInsert = members.map((member) => ({
          type: "card.updated.member.added" as const,
          cardId: newCard.id,
          workspaceMemberId: member.id,
          createdBy: userId,
        }));
        await cardActivityRepo.bulkCreate(db, cardActivitesInsert);
      }
    }

    if (input.copyChecklists && sourceCard.checklists.length) {
      for (const checklist of sourceCard.checklists) {
        const newChecklist = await checklistRepo.create(db, {
          cardId: newCard.id,
          name: checklist.name,
          createdBy: userId,
        });
        if (!newChecklist?.id) continue;
        if (checklist.items.length) {
          for (const item of checklist.items) {
            await checklistRepo.createItem(db, {
              checklistId: newChecklist.id,
              title: item.title,
              createdBy: userId,
              completed: false,
            });
          }
        }
        await cardActivityRepo.create(db, {
          type: "card.updated.checklist.added",
          cardId: newCard.id,
          toTitle: newChecklist.name,
          createdBy: userId,
        });
      }
    }

    publishBoardChange(targetList.boardId, newCard.publicId);

    return this.byId({ cardPublicId: newCard.publicId, userId: input.userId });
  }
}
