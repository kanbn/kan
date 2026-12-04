import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";

import type { WorkspacePlan } from "@kan/db/schema";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as boardMemberRepo from "@kan/db/repository/boardMember.repo";
import * as subscriptionRepo from "@kan/db/repository/subscription.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import * as workspaceSlugRepo from "@kan/db/repository/workspaceSlug.repo";
import { createAvatarUrlResolver } from "@kan/server/utils/avatarUrls";
import {
  assertBoardAccess,
  assertPermission,
  filterBoardAssignable,
  isWorkspaceAdmin,
} from "@kan/server/utils/permissions";
import { generateUID } from "@kan/shared/utils";

import { assertFound } from "../../common/assert-found.util.js";
import { invalidCursor, offsetCursor } from "../../common/pagination.js";
import { db } from "../../common/session.util.js";

// Paging stops here so a vague query can't make the database rank everything.
const MAX_SEARCH_RESULTS = 200;

const isCloudEnv = () => process.env.NEXT_PUBLIC_KAN_ENV === "cloud";

type WorkspaceWithMembers = NonNullable<
  Awaited<ReturnType<typeof workspaceRepo.getByPublicIdWithMembers>>
>;

// Signs avatar URLs, and hides emails from non-admins unless the workspace shows them.
export async function presentMembers(
  workspace: WorkspaceWithMembers,
  userId: string,
) {
  const userMember = workspace.members.find(
    (member) => member.user?.id === userId,
  );
  const shouldShowEmails =
    userMember?.role === "admin" || workspace.showEmailsToMembers === true;

  const resolveAvatarUrl = createAvatarUrlResolver();
  const members = await Promise.all(
    workspace.members.map(async (member) => ({
      ...member,
      createdAt: member.createdAt.toISOString(),
      user: member.user?.image
        ? { ...member.user, image: await resolveAvatarUrl(member.user.image) }
        : member.user,
    })),
  );

  if (shouldShowEmails) return members;

  return members.map((member) => {
    const displayName =
      member.user?.name?.trim() ?? `anonymous_${member.publicId}`;
    const { email: _memberEmail, ...memberWithoutEmail } = member;
    const sanitizedUser = member.user
      ? (() => {
          const { email: _userEmail, ...userWithoutEmail } = member.user;
          return { ...userWithoutEmail, name: displayName };
        })()
      : { id: null, name: displayName, image: null };

    return { ...memberWithoutEmail, user: sanitizedUser };
  });
}

@Injectable()
export class WorkspaceService {
  async all(input: { userId: string }) {
    const result = await workspaceRepo.getAllByUserId(db, input.userId);

    return result.map((membership) => ({
      ...membership,
      workspace: {
        ...membership.workspace,
        deletedAt: membership.workspace.deletedAt?.toISOString() ?? null,
      },
    }));
  }

  async slugExists(workspaceSlug: string) {
    return {
      exists: !(await workspaceRepo.isWorkspaceSlugAvailable(
        db,
        workspaceSlug.toLowerCase(),
      )),
    };
  }

  async checkSlugAvailability(input: {
    workspaceSlug: string;
    workspacePublicId?: string;
    userId: string;
  }) {
    const slug = input.workspaceSlug.toLowerCase();
    const workspaceSlug = await workspaceSlugRepo.getWorkspaceSlug(db, slug);

    const currentWorkspace = input.workspacePublicId
      ? await workspaceRepo.getByPublicId(db, input.workspacePublicId)
      : undefined;

    const isWorkspaceSlugAvailable =
      await workspaceRepo.isWorkspaceSlugAvailable(
        db,
        slug,
        currentWorkspace?.id,
      );

    const isAvailable =
      isWorkspaceSlugAvailable && workspaceSlug?.type !== "reserved";
    const isReserved = workspaceSlug?.type === "reserved";

    if (isCloudEnv()) {
      await workspaceSlugRepo.createWorkspaceSlugCheck(db, {
        slug,
        userId: input.userId,
        available: isAvailable,
        reserved: isReserved,
      });
    }

    return { isAvailable, isReserved };
  }

  async byId(input: { workspacePublicId: string; userId: string }) {
    const result = await assertFound(
      workspaceRepo.getByPublicIdWithMembers(db, input.workspacePublicId),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, result.id, "workspace:view");

    return {
      ...result,
      members: await presentMembers(result, input.userId),
    };
  }

  async subscriptions(input: { workspacePublicId: string; userId: string }) {
    const result = await assertFound(
      workspaceRepo.getByPublicIdWithMembers(db, input.workspacePublicId),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, result.id, "workspace:view");

    return result.subscriptions.map((sub) => ({
      ...sub,
      periodStart: sub.periodStart?.toISOString() ?? null,
      periodEnd: sub.periodEnd?.toISOString() ?? null,
    }));
  }

  async members(input: {
    workspacePublicId: string;
    userId: string;
    boardPublicId?: string;
  }) {
    const result = await assertFound(
      workspaceRepo.getByPublicIdWithMembers(db, input.workspacePublicId),
      `Workspace not found`,
    );

    if (!input.boardPublicId) {
      await assertPermission(db, input.userId, result.id, "member:view");
      return presentMembers(result, input.userId);
    }

    // Same members GET /boards/{id} returns, so the same check as that.
    await assertPermission(db, input.userId, result.id, "board:view");
    const board = await boardRepo.getWorkspaceAndBoardIdByBoardPublicId(
      db,
      input.boardPublicId,
    );
    if (!board || board.deletedAt || board.workspaceId !== result.id)
      throw new NotFoundException(`Board not found`);
    await assertBoardAccess(db, input.userId, board);

    return presentMembers(
      {
        ...result,
        members: await filterBoardAssignable(db, board, result.members),
      },
      input.userId,
    );
  }

  async bySlug(input: { workspaceSlug: string; userId: string }) {
    const result = await assertFound(
      workspaceRepo.getBySlugWithBoards(db, input.workspaceSlug),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, result.id, "workspace:view");

    return result;
  }

  async create(input: {
    name: string;
    description?: string;
    slug?: string;
    userId: string;
    userEmail: string;
  }) {
    if (input.slug && isCloudEnv())
      throw new BadRequestException(
        "Custom URLs are only available for Pro workspaces",
      );

    const workspacePublicId = generateUID();
    // An empty-string slug must also fall back to the generated public id,
    // so `??` (which only catches null/undefined) won't do here.
    const workspaceSlug = input.slug ? input.slug : workspacePublicId;

    if (input.slug) {
      const reservedOrPremiumWorkspaceSlug =
        await workspaceSlugRepo.getWorkspaceSlug(db, input.slug);
      const isWorkspaceSlugAvailable =
        await workspaceRepo.isWorkspaceSlugAvailable(db, input.slug);

      if (reservedOrPremiumWorkspaceSlug)
        throw new BadRequestException(
          `Workspace slug '${input.slug}' is reserved or premium`,
        );

      if (!isWorkspaceSlugAvailable)
        throw new BadRequestException(
          `Workspace slug '${input.slug}' is already taken`,
        );
    }

    const result = await workspaceRepo.create(db, {
      publicId: workspacePublicId,
      name: input.name,
      slug: workspaceSlug,
      createdBy: input.userId,
      createdByEmail: input.userEmail,
      ...(input.description && { description: input.description }),
    });

    if (!result.publicId || !result.name || !result.slug || !result.cardPrefix)
      throw new InternalServerErrorException(`Unable to create workspace`);

    let unlinkedSlot: Awaited<
      ReturnType<typeof subscriptionRepo.getFirstUnlinkedSlotByLicenseKey>
    >;

    if (isCloudEnv()) {
      const memberships = await workspaceRepo.getAllByUserId(db, input.userId);
      const otherWorkspaceIds = memberships
        .map((m) => m.workspace.publicId)
        .filter((id) => id !== workspacePublicId);

      const partnerSub = otherWorkspaceIds.length
        ? await subscriptionRepo.getFirstActivePartnerSubByWorkspaceIds(
            db,
            otherWorkspaceIds,
          )
        : undefined;
      unlinkedSlot = partnerSub?.partnerLicenseKey
        ? await subscriptionRepo.getFirstUnlinkedSlotByLicenseKey(
            db,
            partnerSub.partnerLicenseKey,
          )
        : undefined;

      if (unlinkedSlot) {
        await Promise.all([
          subscriptionRepo.updateById(db, unlinkedSlot.id, {
            referenceId: workspacePublicId,
          }),
          workspaceRepo.update(db, workspacePublicId, {
            plan: unlinkedSlot.plan as WorkspacePlan,
          }),
        ]);
      }
    }

    return {
      publicId: result.publicId,
      name: result.name,
      slug: result.slug,
      description: result.description ?? null,
      plan: (unlinkedSlot?.plan ?? result.plan ?? "free") as WorkspacePlan,
      cardPrefix: result.cardPrefix,
      showEmailsToMembers: result.showEmailsToMembers ?? true,
      weekStartDay: result.weekStartDay ?? 1,
    };
  }

  async update(input: {
    workspacePublicId: string;
    userId: string;
    name?: string;
    slug?: string;
    description?: string;
    showEmailsToMembers?: boolean;
    weekStartDay?: 0 | 1 | 6;
  }) {
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, input.workspacePublicId),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, workspace.id, "workspace:edit");

    if (input.slug) {
      const reservedOrPremiumWorkspaceSlug =
        await workspaceSlugRepo.getWorkspaceSlug(db, input.slug);
      const isWorkspaceSlugAvailable =
        await workspaceRepo.isWorkspaceSlugAvailable(
          db,
          input.slug,
          workspace.id,
        );

      if (
        isCloudEnv() &&
        workspace.plan === "free" &&
        input.slug !== workspace.publicId
      )
        throw new ForbiddenException(
          `Workspace slug cannot be changed in cloud without upgrading to a paid plan`,
        );

      if (
        reservedOrPremiumWorkspaceSlug?.type === "reserved" ||
        !isWorkspaceSlugAvailable
      )
        throw new ConflictException(`Workspace slug already taken`);
    }

    const result = await workspaceRepo.update(db, input.workspacePublicId, {
      name: input.name,
      slug: input.slug,
      description: input.description,
      showEmailsToMembers: input.showEmailsToMembers,
      weekStartDay: input.weekStartDay,
    });

    if (!result)
      throw new InternalServerErrorException(`Unable to delete workspace`);

    return result;
  }

  async delete(input: { workspacePublicId: string; userId: string }) {
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, input.workspacePublicId),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, workspace.id, "workspace:delete");

    if (isCloudEnv()) {
      const subs = await subscriptionRepo.getByReferenceId(
        db,
        input.workspacePublicId,
      );
      await Promise.all(
        subs
          .filter((s) => !!s.partnerLicenseKey)
          .map((s) =>
            subscriptionRepo.updateById(db, s.id, { referenceId: null }),
          ),
      );
    }

    await workspaceRepo.hardDelete(db, input.workspacePublicId);

    return { success: true };
  }

  async search(input: {
    workspacePublicId: string;
    query: string;
    type?: "board" | "card";
    limit: number;
    cursor?: string;
    userId: string;
  }) {
    const offset = input.cursor ? offsetCursor.decode(input.cursor) : 0;
    if (offset >= MAX_SEARCH_RESULTS) throw invalidCursor();
    const limit = Math.min(input.limit, MAX_SEARCH_RESULTS - offset);
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, input.workspacePublicId),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, workspace.id, "workspace:view");

    const memberBoardIds = (await isWorkspaceAdmin(
      db,
      input.userId,
      workspace.id,
    ))
      ? undefined
      : await boardMemberRepo.getMemberBoardIds(db, {
          workspaceId: workspace.id,
          userId: input.userId,
        });

    const rows = await workspaceRepo.searchBoardsAndCards(
      db,
      workspace.id,
      input.query,
      {
        limit: limit + 1,
        offset,
        type: input.type,
        memberBoardIds,
      },
    );

    const next = offset + limit;
    return {
      results: rows.slice(0, limit).map((row) => {
        const dates = {
          updatedAt: row.updatedAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
        };
        return row.type === "board"
          ? {
              type: "board" as const,
              publicId: row.publicId,
              title: row.title,
              slug: row.slug ?? "",
              ...dates,
            }
          : {
              type: "card" as const,
              publicId: row.publicId,
              title: row.title,
              boardPublicId: row.boardPublicId ?? "",
              boardName: row.boardName ?? "",
              listName: row.listName ?? "",
              cardNumber: row.cardNumber,
              ...dates,
            };
      }),
      nextCursor:
        rows.length > limit && next < MAX_SEARCH_RESULTS
          ? offsetCursor.encode(next)
          : null,
    };
  }

  async hasAvailablePartnerSlot(input: { userId: string }) {
    const memberships = await workspaceRepo.getAllByUserId(db, input.userId);
    const workspaceIds = memberships.map((m) => m.workspace.publicId);

    if (!workspaceIds.length) return false;

    const partnerSub =
      await subscriptionRepo.getFirstActivePartnerSubByWorkspaceIds(
        db,
        workspaceIds,
      );
    if (!partnerSub?.partnerLicenseKey) return false;

    const unlinkedSlot =
      await subscriptionRepo.getFirstUnlinkedSlotByLicenseKey(
        db,
        partnerSub.partnerLicenseKey,
      );

    return !!unlinkedSlot;
  }
}
