import { and, eq, isNull, inArray } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import {
  workspaceMemberPermissions,
  workspaceMembers,
  workspaceRolePermissions,
  workspaceRoles,
} from "@kan/db/schema";
import type { Permission, Role } from "@kan/shared";
import { generateUID, getDefaultPermissions } from "@kan/shared";

/**
 * Get permissions by role ID
 */
export const getPermissionsByRoleId = async (
  db: dbClient,
  roleId: number,
): Promise<Permission[]> => {
  const permissions = await db
    .select({ permission: workspaceRolePermissions.permission })
    .from(workspaceRolePermissions)
    .where(
      and(
        eq(workspaceRolePermissions.workspaceRoleId, roleId),
        eq(workspaceRolePermissions.granted, true),
      ),
    );

  return permissions.map((p) => p.permission as Permission);
};

/**
 * Get role by workspace ID and name
 */
export const getRoleByWorkspaceIdAndName = async (
  db: dbClient,
  workspaceId: number,
  name: string,
) => {
  const [role] = await db
    .select()
    .from(workspaceRoles)
    .where(
      and(
        eq(workspaceRoles.workspaceId, workspaceId),
        eq(workspaceRoles.name, name),
      ),
    )
    .limit(1);

  return role;
};

/**
 * Get role by workspace ID and publicId
 */
export const getRoleByWorkspaceIdAndPublicId = async (
  db: dbClient,
  workspaceId: number,
  rolePublicId: string,
) => {
  const [role] = await db
    .select()
    .from(workspaceRoles)
    .where(
      and(
        eq(workspaceRoles.workspaceId, workspaceId),
        eq(workspaceRoles.publicId, rolePublicId),
      ),
    )
    .limit(1);

  return role;
};

/**
 * Get a role by its numeric ID
 */
export const getRoleById = async (db: dbClient, roleId: number) => {
  const [role] = await db
    .select()
    .from(workspaceRoles)
    .where(eq(workspaceRoles.id, roleId))
    .limit(1);

  return role;
};

/**
 * Get all custom permission overrides for a workspace member
 */
export const getMemberPermissionOverrides = async (
  db: dbClient,
  workspaceMemberId: number,
) => {
  return db
    .select()
    .from(workspaceMemberPermissions)
    .where(eq(workspaceMemberPermissions.workspaceMemberId, workspaceMemberId));
};

/**
 * Get a single permission override for a member
 */
export const getMemberPermissionOverride = async (
  db: dbClient,
  workspaceMemberId: number,
  permission: string,
) => {
  const [override] = await db
    .select()
    .from(workspaceMemberPermissions)
    .where(
      and(
        eq(workspaceMemberPermissions.workspaceMemberId, workspaceMemberId),
        eq(workspaceMemberPermissions.permission, permission),
      ),
    )
    .limit(1);

  return override;
};

/**
 * Get effective permissions for a workspace member
 * Combines role template (from DB) with custom overrides
 */
export const getMemberEffectivePermissions = async (
  db: dbClient,
  workspaceMemberId: number,
  roleId: number | null,
  roleName: string,
): Promise<Permission[]> => {
  let roleDefaults: Set<Permission>;

  // Try to get role permissions from database first
  if (roleId) {
    const dbPermissions = await getPermissionsByRoleId(db, roleId);
    roleDefaults = new Set<Permission>(dbPermissions);
  } else {
    // Fallback to code-based defaults if roleId not set
    const codeDefaults = getDefaultPermissions(roleName as Role);
    roleDefaults = new Set<Permission>([...codeDefaults]);
  }

  // Get custom overrides
  const overrides = await getMemberPermissionOverrides(db, workspaceMemberId);

  // Apply overrides
  for (const override of overrides) {
    if (override.granted) {
      roleDefaults.add(override.permission as Permission);
    } else {
      roleDefaults.delete(override.permission as Permission);
    }
  }

  return Array.from(roleDefaults);
};

/**
 * Check if a member has a specific permission
 */
export const memberHasPermission = async (
  db: dbClient,
  workspaceMemberId: number,
  roleId: number | null,
  roleName: string,
  permission: Permission,
): Promise<boolean> => {
  let hasRoleDefault: boolean;

  // Check role permission from database first
  if (roleId) {
    const dbPermissions = await getPermissionsByRoleId(db, roleId);
    hasRoleDefault = dbPermissions.includes(permission);
  } else {
    // Fallback to code-based defaults
    const codeDefaults = getDefaultPermissions(roleName as Role);
    hasRoleDefault = codeDefaults.includes(permission);
  }

  // Check for override
  const [override] = await db
    .select()
    .from(workspaceMemberPermissions)
    .where(
      and(
        eq(workspaceMemberPermissions.workspaceMemberId, workspaceMemberId),
        eq(workspaceMemberPermissions.permission, permission),
      ),
    )
    .limit(1);

  // Override takes precedence
  if (override) {
    return override.granted;
  }

  return hasRoleDefault;
};

/**
 * Grant a permission to a member
 */
export const grantPermission = async (
  db: dbClient,
  workspaceMemberId: number,
  permission: Permission,
) => {
  const [result] = await db
    .insert(workspaceMemberPermissions)
    .values({
      workspaceMemberId,
      permission,
      granted: true,
    })
    .onConflictDoUpdate({
      target: [
        workspaceMemberPermissions.workspaceMemberId,
        workspaceMemberPermissions.permission,
      ],
      set: {
        granted: true,
        updatedAt: new Date(),
      },
    })
    .returning();

  return result;
};

/**
 * Revoke a permission from a member
 */
export const revokePermission = async (
  db: dbClient,
  workspaceMemberId: number,
  permission: Permission,
) => {
  const [result] = await db
    .insert(workspaceMemberPermissions)
    .values({
      workspaceMemberId,
      permission,
      granted: false,
    })
    .onConflictDoUpdate({
      target: [
        workspaceMemberPermissions.workspaceMemberId,
        workspaceMemberPermissions.permission,
      ],
      set: {
        granted: false,
        updatedAt: new Date(),
      },
    })
    .returning();

  return result;
};

/**
 * Clear all permission overrides for a workspace member
 */
export const clearMemberPermissionOverrides = async (
  db: dbClient,
  workspaceMemberId: number,
) => {
  await db
    .delete(workspaceMemberPermissions)
    .where(eq(workspaceMemberPermissions.workspaceMemberId, workspaceMemberId));
};

/**
 * Clear all permission overrides for all members in a workspace
 */
export const clearAllMemberPermissionOverridesForWorkspace = async (
  db: dbClient,
  workspaceId: number,
) => {
  const memberIds = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        isNull(workspaceMembers.deletedAt),
      ),
    );

  if (memberIds.length === 0) return;

  const ids = memberIds.map((m) => m.id);

  await db
    .delete(workspaceMemberPermissions)
    .where(inArray(workspaceMemberPermissions.workspaceMemberId, ids));
};

/**
 * Get member with their role by userId and workspaceId
 */
export const getMemberWithRole = async (
  db: dbClient,
  userId: string,
  workspaceId: number,
) => {
  const [member] = await db
    .select({
      id: workspaceMembers.id,
      publicId: workspaceMembers.publicId,
      role: workspaceMembers.role,
      roleId: workspaceMembers.roleId,
    })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.userId, userId),
        eq(workspaceMembers.workspaceId, workspaceId),
        isNull(workspaceMembers.deletedAt),
      ),
    )
    .limit(1);

  return member;
};

/**
 * Check if user has permission in workspace
 */
export const userHasPermissionInWorkspace = async (
  db: dbClient,
  userId: string,
  workspaceId: number,
  permission: Permission,
): Promise<boolean> => {
  const member = await getMemberWithRole(db, userId, workspaceId);

  if (!member) {
    return false;
  }

  return memberHasPermission(
    db,
    member.id,
    member.roleId,
    member.role,
    permission,
  );
};

/**
 * Get all permissions for a user in a workspace
 */
export const getUserPermissionsInWorkspace = async (
  db: dbClient,
  userId: string,
  workspaceId: number,
): Promise<{
  permissions: Permission[];
  role: string;
  roleId: number | null;
} | null> => {
  const member = await getMemberWithRole(db, userId, workspaceId);

  if (!member) {
    return null;
  }

  const permissions = await getMemberEffectivePermissions(
    db,
    member.id,
    member.roleId,
    member.role,
  );

  return {
    permissions,
    role: member.role,
    roleId: member.roleId,
  };
};

/**
 * Create a role for a workspace
 */
export const createRole = async (
  db: dbClient,
  args: {
    workspaceId: number;
    name: string;
    description: string;
    hierarchyLevel: number;
    isSystem: boolean;
    permissions: Permission[];
  },
) => {
  const [role] = await db
    .insert(workspaceRoles)
    .values({
      publicId: generateUID(),
      workspaceId: args.workspaceId,
      name: args.name,
      description: args.description,
      hierarchyLevel: args.hierarchyLevel,
      isSystem: args.isSystem,
    })
    .returning({
      id: workspaceRoles.id,
      name: workspaceRoles.name,
      publicId: workspaceRoles.publicId,
    });

  if (role && args.permissions.length > 0) {
    await db.insert(workspaceRolePermissions).values(
      args.permissions.map((perm) => ({
        workspaceRoleId: role.id,
        permission: perm,
        granted: true,
      })),
    );
  }

  return role;
};

/**
 * Grant a permission to a role
 */
export const grantRolePermission = async (
  db: dbClient,
  roleId: number,
  permission: Permission,
) => {
  const [result] = await db
    .insert(workspaceRolePermissions)
    .values({
      workspaceRoleId: roleId,
      permission,
      granted: true,
    })
    .onConflictDoUpdate({
      target: [
        workspaceRolePermissions.workspaceRoleId,
        workspaceRolePermissions.permission,
      ],
      set: {
        granted: true,
      },
    })
    .returning();

  return result;
};

/**
 * Revoke a permission from a role
 */
export const revokeRolePermission = async (
  db: dbClient,
  roleId: number,
  permission: Permission,
) => {
  const [result] = await db
    .insert(workspaceRolePermissions)
    .values({
      workspaceRoleId: roleId,
      permission,
      granted: false,
    })
    .onConflictDoUpdate({
      target: [
        workspaceRolePermissions.workspaceRoleId,
        workspaceRolePermissions.permission,
      ],
      set: {
        granted: false,
      },
    })
    .returning();

  return result;
};

/**
 * Update a role's metadata (name, description, hierarchy level)
 */
export const updateRole = async (
  db: dbClient,
  roleId: number,
  args: {
    name?: string;
    description?: string | null;
    hierarchyLevel?: number;
  },
) => {
  const [role] = await db
    .update(workspaceRoles)
    .set({
      ...(args.name !== undefined && { name: args.name }),
      ...(args.description !== undefined && { description: args.description }),
      ...(args.hierarchyLevel !== undefined && {
        hierarchyLevel: args.hierarchyLevel,
      }),
      updatedAt: new Date(),
    })
    .where(eq(workspaceRoles.id, roleId))
    .returning();

  return role;
};

/**
 * Delete a role. Its granted permissions cascade; callers must first reassign
 * any members holding this role (the members FK is ON DELETE RESTRICT).
 */
export const deleteRole = async (db: dbClient, roleId: number) => {
  await db.delete(workspaceRoles).where(eq(workspaceRoles.id, roleId));
};

/**
 * Replace a role's entire granted-permission set with the given list.
 */
export const setRolePermissions = async (
  db: dbClient,
  roleId: number,
  permissions: Permission[],
) => {
  await db
    .delete(workspaceRolePermissions)
    .where(eq(workspaceRolePermissions.workspaceRoleId, roleId));

  if (permissions.length) {
    await db.insert(workspaceRolePermissions).values(
      permissions.map((permission) => ({
        workspaceRoleId: roleId,
        permission,
        granted: true,
      })),
    );
  }
};

/**
 * Get all roles for a workspace
 */
export const getRolesByWorkspaceId = async (
  db: dbClient,
  workspaceId: number,
) => {
  return db
    .select({
      id: workspaceRoles.id,
      publicId: workspaceRoles.publicId,
      name: workspaceRoles.name,
      description: workspaceRoles.description,
      hierarchyLevel: workspaceRoles.hierarchyLevel,
      isSystem: workspaceRoles.isSystem,
    })
    .from(workspaceRoles)
    .where(eq(workspaceRoles.workspaceId, workspaceId));
};


