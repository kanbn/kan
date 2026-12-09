import {
  and,
  count,
  countDistinct,
  eq,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import type { MemberRole, MemberStatus } from "@kan/db/schema";
import { workspaceMembers, workspaces } from "@kan/db/schema";
import { generateUID } from "@kan/shared/utils";

import * as boardMemberRepo from "./boardMember.repo";

export const getActiveCount = async (db: dbClient) => {
  const result = await db
    .select({ count: count() })
    .from(workspaceMembers)
    .where(
      and(
        isNull(workspaceMembers.deletedAt),
        eq(workspaceMembers.status, "active"),
      ),
    );

  return result[0]?.count ?? 0;
};

// Serialize membership mutations and Stripe quantity writes for the same workspace.
export async function withWorkspaceLock<T>(
  db: dbClient,
  workspaceId: number,
  operation: (connection: dbClient) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .for("update");
    return operation(tx as unknown as dbClient);
  });
}

export function getPendingByWorkspaceEmail(
  db: dbClient,
  workspaceId: number,
  email: string,
) {
  return db.query.workspaceMembers.findFirst({
    where: and(
      eq(workspaceMembers.workspaceId, workspaceId),
      eq(workspaceMembers.status, "invited"),
      isNull(workspaceMembers.deletedAt),
      eq(
        sql`lower(trim(${workspaceMembers.email}))`,
        email.trim().toLowerCase(),
      ),
    ),
  });
}

export function revokePendingByWorkspaceEmail(
  db: dbClient,
  workspaceId: number,
  email: string,
  deletedBy: string,
) {
  return db
    .update(workspaceMembers)
    .set({ deletedAt: new Date(), deletedBy })
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.status, "invited"),
        isNull(workspaceMembers.deletedAt),
        eq(
          sql`lower(trim(${workspaceMembers.email}))`,
          email.trim().toLowerCase(),
        ),
      ),
    );
}

export const getCountByWorkspaceId = async (
  db: dbClient,
  workspaceId: number,
  options?: { includeUnsentInvites: boolean },
) => {
  const result = await db
    .select({
      count: countDistinct(sql`lower(trim(${workspaceMembers.email}))`),
    })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        isNull(workspaceMembers.deletedAt),
        or(
          eq(workspaceMembers.status, "active"),
          and(
            eq(workspaceMembers.status, "invited"),
            options?.includeUnsentInvites
              ? undefined
              : eq(workspaceMembers.inviteEmailSent, true),
          ),
        ),
      ),
    );

  return result[0]?.count ?? 0;
};

export const create = async (
  db: dbClient,
  memberInput: {
    userId: string | null;
    email: string;
    workspaceId: number;
    createdBy: string;
    role: MemberRole;
    roleId?: number | null;
    status: MemberStatus;
    inviteEmailSent?: boolean;
  },
) => {
  const [result] = await db
    .insert(workspaceMembers)
    .values({
      publicId: generateUID(),
      email: memberInput.email,
      userId: memberInput.userId,
      workspaceId: memberInput.workspaceId,
      createdBy: memberInput.createdBy,
      role: memberInput.role,
      roleId: memberInput.roleId ?? null,
      status: memberInput.status,
      inviteEmailSent: memberInput.inviteEmailSent,
    })
    .returning({
      id: workspaceMembers.id,
      publicId: workspaceMembers.publicId,
    });

  return result;
};

export const getByPublicId = async (db: dbClient, publicId: string) => {
  return db.query.workspaceMembers.findFirst({
    where: eq(workspaceMembers.publicId, publicId),
  });
};

export const getById = async (db: dbClient, memberId: number) => {
  return db.query.workspaceMembers.findFirst({
    where: eq(workspaceMembers.id, memberId),
  });
};

export const getByPublicIdsWithUsers = async (
  db: dbClient,
  memberPublicIds: string[],
  workspaceId?: number,
) => {
  return db.query.workspaceMembers.findMany({
    where: (members, { inArray: inArrayFn, eq, and, isNull: isNullFn }) => {
      const conditions = [inArrayFn(members.publicId, memberPublicIds)];

      if (workspaceId) {
        conditions.push(eq(members.workspaceId, workspaceId));
      }

      conditions.push(eq(members.status, "active"));
      conditions.push(isNullFn(members.deletedAt));

      return and(...conditions);
    },
    with: {
      user: {
        columns: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });
};

export const getByEmailAndStatus = async (
  db: dbClient,
  email: string,
  status: MemberStatus,
) => {
  return db.query.workspaceMembers.findFirst({
    where: and(
      eq(workspaceMembers.email, email),
      eq(workspaceMembers.status, status),
      isNull(workspaceMembers.deletedAt),
    ),
  });
};

export const acceptInvite = async (
  db: dbClient,
  args: { memberId: number; userId: string },
) => {
  const [result] = await db
    .update(workspaceMembers)
    .set({ status: "active", userId: args.userId })
    .where(
      and(
        eq(workspaceMembers.id, args.memberId),
        eq(workspaceMembers.status, "invited"),
        isNull(workspaceMembers.deletedAt),
      ),
    )
    .returning({
      id: workspaceMembers.id,
      publicId: workspaceMembers.publicId,
    });

  return result;
};

export const markInviteEmailSent = (db: dbClient, memberId: number) =>
  db
    .update(workspaceMembers)
    .set({ inviteEmailSent: true })
    .where(
      and(
        eq(workspaceMembers.id, memberId),
        isNull(workspaceMembers.deletedAt),
      ),
    );

export const softDelete = async (
  db: dbClient,
  args: {
    memberId: number;
    deletedAt: Date;
    deletedBy: string;
  },
) => {
  return db.transaction(async (tx) => {
    const [result] = await tx
      .update(workspaceMembers)
      .set({ deletedAt: args.deletedAt, deletedBy: args.deletedBy })
      .where(
        and(
          eq(workspaceMembers.id, args.memberId),
          isNull(workspaceMembers.deletedAt),
        ),
      )
      .returning({
        id: workspaceMembers.id,
        publicId: workspaceMembers.publicId,
      });

    if (result) {
      await boardMemberRepo.removeAllForMember(tx, result.id);
    }

    return result;
  });
};

export const unpauseAllMembers = async (db: dbClient, workspaceId: number) => {
  await db
    .update(workspaceMembers)
    .set({ status: "active" })
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.status, "paused"),
      ),
    );
};

export const pauseAllMembers = async (db: dbClient, workspaceId: number) => {
  await db
    .update(workspaceMembers)
    .set({ status: "paused" })
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.status, "active"),
      ),
    );
};

export const getPreservableMemberId = async (
  db: dbClient,
  workspaceId: number,
  ownerUserId: string | null,
): Promise<string | null> => {
  if (ownerUserId) {
    const owner = await db.query.workspaceMembers.findFirst({
      columns: { userId: true },
      where: and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, ownerUserId),
        eq(workspaceMembers.status, "active"),
        isNull(workspaceMembers.deletedAt),
      ),
    });
    if (owner?.userId) return owner.userId;
  }

  const admin = await db.query.workspaceMembers.findFirst({
    columns: { userId: true },
    where: and(
      eq(workspaceMembers.workspaceId, workspaceId),
      eq(workspaceMembers.role, "admin"),
      eq(workspaceMembers.status, "active"),
      isNull(workspaceMembers.deletedAt),
    ),
    orderBy: (m, { asc }) => [asc(m.createdAt)],
  });
  if (admin?.userId) return admin.userId;

  const anyMember = await db.query.workspaceMembers.findFirst({
    columns: { userId: true },
    where: and(
      eq(workspaceMembers.workspaceId, workspaceId),
      eq(workspaceMembers.status, "active"),
      isNull(workspaceMembers.deletedAt),
    ),
    orderBy: (m, { asc }) => [asc(m.createdAt)],
  });
  return anyMember?.userId ?? null;
};

export const pauseMembersExcept = async (
  db: dbClient,
  workspaceId: number,
  preserveUserId: string,
) => {
  await db
    .update(workspaceMembers)
    .set({ status: "paused" })
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.status, "active"),
        or(
          isNull(workspaceMembers.userId),
          ne(workspaceMembers.userId, preserveUserId),
        ),
      ),
    );
};

export const updateRole = async (
  db: dbClient,
  args: {
    memberId: number;
    role: MemberRole;
    roleId: number | null;
  },
) => {
  const [result] = await db
    .update(workspaceMembers)
    .set({
      role: args.role,
      roleId: args.roleId,
      updatedAt: new Date(),
    })
    .where(eq(workspaceMembers.id, args.memberId))
    .returning({
      id: workspaceMembers.id,
      publicId: workspaceMembers.publicId,
      role: workspaceMembers.role,
    });

  return result;
};
