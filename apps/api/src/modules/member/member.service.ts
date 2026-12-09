import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";

import * as inviteLinkRepo from "@kan/db/repository/inviteLink.repo";
import * as memberRepo from "@kan/db/repository/member.repo";
import * as permissionRepo from "@kan/db/repository/permission.repo";
import * as subscriptionRepo from "@kan/db/repository/subscription.repo";
import * as userRepo from "@kan/db/repository/user.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { createLogger } from "@kan/logger";
import {
  assertCanManageMember,
  assertCanManageRole,
  assertPermission,
} from "@kan/server/utils/permissions";
import {
  generateUID,
  getSeatLimit,
  getSubscriptionByPlan,
} from "@kan/shared/utils";

import { assertFound } from "../../common/assert-found.util.js";
import { closeBoardStreams } from "../../common/realtime.js";
import { db, sendMagicLinkInvite } from "../../common/session.util.js";
import { syncWorkspaceSeats } from "../billing/workspace-seats.js";
import { presentMembers } from "../workspace/workspace.service.js";

const log = createLogger("member");

const isCloudEnv = () => process.env.NEXT_PUBLIC_KAN_ENV === "cloud";

@Injectable()
export class MemberService {
  async invite(input: {
    workspacePublicId: string;
    email: string;
    userId: string;
    headers: Headers;
  }) {
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, input.workspacePublicId),
      `Workspace with public ID ${input.workspacePublicId} not found`,
    );

    await assertPermission(db, input.userId, workspace.id, "member:invite");

    const invite = await memberRepo.withWorkspaceLock(
      db,
      workspace.id,
      async (db) => {
        const current = await workspaceRepo.getByPublicIdWithMembers(
          db,
          input.workspacePublicId,
        );
        if (
          current?.members.some(
            (m) =>
              m.email.trim().toLowerCase() === input.email.trim().toLowerCase(),
          )
        )
          throw new ConflictException(
            "This address already has a workspace membership",
          );
        await this.checkSeatAvailability(db, workspace, true);
        const existingUser = await userRepo.getByEmail(db, input.email);

        const memberRole = await permissionRepo.getRoleByWorkspaceIdAndName(
          db,
          workspace.id,
          "member",
        );

        const invite = await memberRepo.create(db, {
          workspaceId: workspace.id,
          email: input.email,
          userId: existingUser?.id ?? null,
          createdBy: input.userId,
          role: "member",
          roleId: memberRole?.id ?? null,
          status: "invited",
          inviteEmailSent: false,
        });

        if (!invite)
          throw new InternalServerErrorException(
            `Unable to invite user with email ${input.email}`,
          );

        return invite;
      },
    );

    // Commit the reservation before handing the link to the mail server.
    try {
      const { status } = await sendMagicLinkInvite(input.headers, {
        email: input.email,
        callbackURL: `/boards?type=invite&memberPublicId=${invite.publicId}`,
      });
      if (!status) throw new Error("Invitation delivery failed");
    } catch (error) {
      log.error(
        { err: error, memberPublicId: invite.publicId },
        "Failed to deliver invitation",
      );
      await memberRepo.withWorkspaceLock(
        db,
        workspace.id,
        async (connection) => {
          const reservation = await memberRepo.getByPublicId(
            connection,
            invite.publicId,
          );
          if (reservation?.status !== "invited" || reservation.deletedAt)
            return;
          await memberRepo.softDelete(connection, {
            memberId: invite.id,
            deletedAt: new Date(),
            deletedBy: input.userId,
          });
        },
      );
      throw new InternalServerErrorException(
        "Failed to deliver workspace invitation",
      );
    }

    await memberRepo.markInviteEmailSent(db, invite.id);
    if (isCloudEnv()) {
      try {
        await memberRepo.withWorkspaceLock(db, workspace.id, async (db) => {
          const subscriptions = await subscriptionRepo.getByReferenceId(
            db,
            workspace.publicId,
          );
          await syncWorkspaceSeats(db, workspace.id, subscriptions);
        });
      } catch (error) {
        log.warn(
          { err: error, workspacePublicId: workspace.publicId },
          "Invite sent; seat sync will be retried by billing reconciliation",
        );
      }
    }
    return invite;
  }

  async delete(input: {
    workspacePublicId: string;
    memberPublicId: string;
    userId: string;
  }) {
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, input.workspacePublicId),
      `Workspace with public ID ${input.workspacePublicId} not found`,
    );

    await assertPermission(db, input.userId, workspace.id, "member:remove");

    return memberRepo.withWorkspaceLock(db, workspace.id, async (db) => {
      const member = await memberRepo.getByPublicId(db, input.memberPublicId);

      if (member?.workspaceId !== workspace.id)
        throw new NotFoundException(
          `Member with public ID ${input.memberPublicId} not found`,
        );

      // Older shared-link joins could leave a pending invitation for the same person.
      // Retire it when removing their active account so it cannot restore access.
      if (member.status === "active") {
        await memberRepo.revokePendingByWorkspaceEmail(
          db,
          workspace.id,
          member.email,
          input.userId,
        );
      }
      const deletedMember = await memberRepo.softDelete(db, {
        memberId: member.id,
        deletedAt: new Date(),
        deletedBy: input.userId,
      });

      if (!deletedMember)
        throw new InternalServerErrorException(
          `Failed to delete member with public ID ${input.memberPublicId}`,
        );

      if (member.userId) closeBoardStreams({ userId: member.userId });

      if (isCloudEnv())
        await syncWorkspaceSeats(
          db,
          workspace.id,
          await subscriptionRepo.getByReferenceId(db, workspace.publicId),
        );
      return { success: true };
    });
  }

  private async checkSeatAvailability(
    connection: typeof db,
    workspace: { id: number; publicId: string },
    needsSeat: boolean,
  ) {
    if (!isCloudEnv()) return [];
    const subscriptions = await subscriptionRepo.getByReferenceId(
      connection,
      workspace.publicId,
    );
    if (
      !getSubscriptionByPlan(subscriptions, "team") &&
      !getSubscriptionByPlan(subscriptions, "pro")
    )
      throw new NotFoundException("Workspace has no active subscription");
    const limit = getSeatLimit(subscriptions);
    if (
      needsSeat &&
      limit !== null &&
      (await memberRepo.getCountByWorkspaceId(connection, workspace.id, {
        includeUnsentInvites: true,
      })) >= limit
    )
      throw new ForbiddenException({
        code: "seat_limit_reached",
        message: "This workspace has no seats left",
      });
    return subscriptions;
  }

  async getActiveInviteLink(input: {
    workspacePublicId: string;
    userId: string;
  }) {
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, input.workspacePublicId),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, workspace.id, "member:view");

    const activeInviteLink = await inviteLinkRepo.getActiveForWorkspace(
      db,
      workspace.id,
    );

    if (
      activeInviteLink &&
      (!activeInviteLink.expiresAt || new Date() < activeInviteLink.expiresAt)
    ) {
      return {
        inviteCode: activeInviteLink.code,
        inviteLink: `${process.env.NEXT_PUBLIC_BASE_URL}/invite/${activeInviteLink.code}`,
        isActive: true,
        expiresAt: activeInviteLink.expiresAt?.toISOString(),
      };
    }

    return { isActive: false };
  }

  async createInviteLink(input: { workspacePublicId: string; userId: string }) {
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, input.workspacePublicId),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, workspace.id, "member:edit");

    if (isCloudEnv()) {
      const subscriptions = await subscriptionRepo.getByReferenceId(
        db,
        workspace.publicId,
      );

      const activeTeamSubscription = getSubscriptionByPlan(
        subscriptions,
        "team",
      );
      const activeProSubscription = getSubscriptionByPlan(subscriptions, "pro");

      if (!activeTeamSubscription && !activeProSubscription)
        throw new ForbiddenException(
          `Invite links require a Team or Pro subscription`,
        );
    }

    await inviteLinkRepo.deactivateAllActiveForWorkspace(db, {
      workspaceId: workspace.id,
      updatedBy: input.userId,
    });

    const inviteCode = generateUID();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const inviteLink = await inviteLinkRepo.createInviteLink(db, {
      workspaceId: workspace.id,
      code: inviteCode,
      expiresAt,
      createdBy: input.userId,
    });

    if (!inviteLink)
      throw new InternalServerErrorException(`Failed to create invite link`);

    return {
      publicId: inviteLink.publicId,
      inviteCode: inviteLink.code,
      inviteLink: `${process.env.NEXT_PUBLIC_BASE_URL}/invite/${inviteLink.code}`,
      expiresAt: inviteLink.expiresAt?.toISOString() ?? null,
    };
  }

  async deactivateInviteLink(input: {
    workspacePublicId: string;
    userId: string;
  }) {
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, input.workspacePublicId),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, workspace.id, "member:edit");

    await inviteLinkRepo.deactivateAllActiveForWorkspace(db, {
      workspaceId: workspace.id,
      updatedBy: input.userId,
    });

    return { success: true };
  }

  async getInviteByCode(input: { inviteCode: string }) {
    const invite = await inviteLinkRepo.getByCode(db, input.inviteCode);

    if (
      invite?.status !== "active" ||
      (invite.expiresAt && new Date() > invite.expiresAt)
    )
      throw new BadRequestException(`Invalid or expired invite link`);

    return {
      publicId: invite.publicId,
      status: invite.status,
      expiresAt: invite.expiresAt?.toISOString() ?? null,
    };
  }

  async acceptInviteLink(input: { inviteCode: string; userId: string }) {
    const invite = await inviteLinkRepo.getByCode(db, input.inviteCode);

    if (
      invite?.status !== "active" ||
      (invite.expiresAt && new Date() > invite.expiresAt)
    )
      throw new BadRequestException(`Invalid or expired invite link`);

    const workspace = await assertFound(
      workspaceRepo.getById(db, invite.workspaceId),
      `Workspace not found`,
    );

    return memberRepo.withWorkspaceLock(db, workspace.id, async (db) => {
      const isMember = await workspaceRepo.isUserInWorkspace(
        db,
        input.userId,
        invite.workspaceId,
      );

      if (isMember)
        throw new ConflictException(
          `User is already a member of this workspace`,
        );

      const user = await assertFound(
        userRepo.getById(db, input.userId),
        `User not found`,
      );

      const pending = await memberRepo.getPendingByWorkspaceEmail(
        db,
        workspace.id,
        user.email,
      );
      const subscriptions = await this.checkSeatAvailability(
        db,
        workspace,
        !pending,
      );
      if (pending) {
        await memberRepo.acceptInvite(db, {
          memberId: pending.id,
          userId: user.id,
        });
      } else {
        const memberRole = await permissionRepo.getRoleByWorkspaceIdAndName(
          db,
          invite.workspaceId,
          "member",
        );

        await memberRepo.create(db, {
          workspaceId: invite.workspaceId,
          email: user.email,
          userId: user.id,
          createdBy: user.id,
          role: "member",
          roleId: memberRole?.id ?? null,
          status: "active",
        });
      }
      await syncWorkspaceSeats(db, workspace.id, subscriptions);
      return {
        workspacePublicId: workspace.publicId,
        workspaceSlug: workspace.slug,
      };
    });
  }

  async updateRole(input: {
    workspacePublicId: string;
    memberPublicId: string;
    role: "admin" | "member" | "guest";
    userId: string;
  }) {
    const workspace = await assertFound(
      workspaceRepo.getByPublicId(db, input.workspacePublicId),
      `Workspace not found`,
    );

    await assertPermission(db, input.userId, workspace.id, "member:edit");

    const member = await memberRepo.getByPublicId(db, input.memberPublicId);

    if (member?.workspaceId !== workspace.id)
      throw new NotFoundException(`Member not found`);

    await assertCanManageMember(db, input.userId, workspace.id, member.id);
    await assertCanManageRole(db, input.userId, workspace.id, input.role);

    const workspaceRole = await permissionRepo.getRoleByWorkspaceIdAndName(
      db,
      workspace.id,
      input.role,
    );

    await memberRepo.updateRole(db, {
      memberId: member.id,
      role: input.role,
      roleId: workspaceRole?.id ?? null,
    });

    const updated = await assertFound(
      workspaceRepo.getByPublicIdWithMembers(db, input.workspacePublicId),
      `Workspace not found`,
    );
    const members = await presentMembers(updated, input.userId);
    const updatedMember = members.find(
      (m) => m.publicId === input.memberPublicId,
    );
    if (!updatedMember) throw new NotFoundException(`Member not found`);
    return updatedMember;
  }
}
