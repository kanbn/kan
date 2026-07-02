import { useState } from "react";
import { t } from "@lingui/core/macro";
import {
  HiOutlinePencil,
  HiOutlinePlus,
  HiOutlineTrash,
} from "react-icons/hi2";

import { getDefaultPermissions, permissionCategories } from "@kan/shared";
import type { Permission } from "@kan/shared";

import Button from "~/components/Button";
import Input from "~/components/Input";
import Modal from "~/components/modal";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useWorkspace } from "~/providers/workspace";
import { api } from "~/utils/api";

type WorkspaceRole = {
  publicId: string;
  name: string;
  description: string | null;
  hierarchyLevel: number;
  isSystem: boolean;
  permissions: string[];
};

function formatRoleLabel(name: string) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const permissionLabels: Record<Permission, string> = {
  "workspace:view": t`Can view workspace`,
  "workspace:edit": t`Can edit workspace`,
  "workspace:delete": t`Can delete workspace`,
  "workspace:manage": t`Can manage workspace settings`,

  "board:view": t`Can view boards`,
  "board:create": t`Can create boards`,
  "board:edit": t`Can edit boards`,
  "board:delete": t`Can delete boards`,

  "template:view": t`Can view templates`,
  "template:create": t`Can create templates`,
  "template:edit": t`Can edit templates`,
  "template:delete": t`Can delete templates`,

  "list:view": t`Can view lists`,
  "list:create": t`Can create lists`,
  "list:edit": t`Can edit lists`,
  "list:delete": t`Can delete lists`,

  "card:view": t`Can view cards`,
  "card:create": t`Can create cards`,
  "card:edit": t`Can edit cards`,
  "card:delete": t`Can delete cards`,

  "comment:view": t`Can view comments`,
  "comment:create": t`Can add comments`,
  "comment:edit": t`Can edit comments`,
  "comment:delete": t`Can delete comments`,

  "member:view": t`Can view members`,
  "member:invite": t`Can invite members`,
  "member:edit": t`Can edit member roles and permissions`,
  "member:remove": t`Can remove members`,

  "settings:view": t`Can view settings`,
};

export function RolePermissions() {
  const { workspace } = useWorkspace();
  const { openModal, closeModal, isOpen, modalContentType, entityId } =
    useModal();
  const utils = api.useUtils();

  const { data, isLoading } =
    api.permission.getWorkspaceRolePermissions.useQuery(
      { workspacePublicId: workspace.publicId },
      { enabled: !!workspace.publicId },
    );

  const orderedRoles: WorkspaceRole[] = [...(data?.roles ?? [])].sort(
    (a, b) => b.hierarchyLevel - a.hierarchyLevel || a.name.localeCompare(b.name),
  );

  const selectedRole = orderedRoles.find((r) => r.publicId === entityId);

  const invalidate = async () => {
    if (!workspace.publicId) return;
    await utils.permission.getWorkspaceRolePermissions.invalidate({
      workspacePublicId: workspace.publicId,
    });
  };

  const grantMutation = api.permission.grantRolePermission.useMutation({
    onSettled: invalidate,
  });
  const revokeMutation = api.permission.revokeRolePermission.useMutation({
    onSettled: invalidate,
  });

  const isBusy = grantMutation.isPending || revokeMutation.isPending;

  const isAdminRole = (role: WorkspaceRole) =>
    role.isSystem && role.name === "admin";

  const handleToggle = (
    rolePublicId: string,
    permission: Permission,
    checked: boolean,
  ) => {
    if (!workspace.publicId || !rolePublicId) return;

    if (checked) {
      grantMutation.mutate({
        workspacePublicId: workspace.publicId,
        rolePublicId,
        permission,
      });
    } else {
      revokeMutation.mutate({
        workspacePublicId: workspace.publicId,
        rolePublicId,
        permission,
      });
    }
  };

  return (
    <div className="mt-2">
      <div className="mb-3 flex justify-end">
        <Button
          variant="secondary"
          size="sm"
          iconLeft={<HiOutlinePlus />}
          onClick={() => openModal("ROLE_FORM")}
          disabled={!workspace.publicId || isLoading}
        >
          {t`Add role`}
        </Button>
      </div>

      {orderedRoles.length === 0 && !isLoading ? (
        <p className="mb-4 text-sm text-neutral-500 dark:text-dark-800">
          {t`No roles found for this workspace yet.`}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-md border border-light-300 bg-light-50 dark:border-dark-300 dark:bg-dark-100">
        <table className="min-w-full table-fixed divide-y divide-light-600 overflow-visible text-left text-sm dark:divide-dark-600">
          <thead className="rounded-t-lg bg-light-300 dark:bg-dark-300">
            <tr>
              <th className="w-1/2 rounded-tl-lg px-4 py-3 text-left text-xs font-semibold tracking-wide text-light-900 dark:text-dark-900">
                {t`Permission`}
              </th>
              {orderedRoles.map((role) => (
                <th
                  key={role.publicId}
                  className="px-4 py-3 text-center text-xs font-semibold tracking-wide text-light-900 dark:text-dark-900"
                >
                  <div className="flex items-center justify-center gap-1">
                    <span>{formatRoleLabel(role.name)}</span>
                    {!role.isSystem && (
                      <>
                        <button
                          type="button"
                          aria-label={t`Rename role`}
                          className="rounded p-0.5 text-light-800 hover:bg-light-400 dark:text-dark-800 dark:hover:bg-dark-400"
                          onClick={() =>
                            openModal("ROLE_FORM", role.publicId, role.name)
                          }
                        >
                          <HiOutlinePencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={t`Delete role`}
                          className="rounded p-0.5 text-light-800 hover:bg-light-400 dark:text-dark-800 dark:hover:bg-dark-400"
                          onClick={() =>
                            openModal("DELETE_ROLE", role.publicId, role.name)
                          }
                        >
                          <HiOutlineTrash className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          {Object.values(permissionCategories).map((category) => (
            <tbody
              key={category.label}
              className="divide-y divide-light-600 overflow-visible bg-light-50 dark:divide-dark-600 dark:bg-dark-100"
            >
              <tr className="bg-light-100 dark:bg-dark-200">
                <td
                  colSpan={1 + orderedRoles.length}
                  className="px-4 py-2 text-xs font-semibold tracking-wide text-light-900 dark:text-dark-900"
                >
                  {category.label}
                </td>
              </tr>
              {category.permissions.map((permission) => (
                <tr key={permission}>
                  <td className="w-1/2 px-4 py-2 text-sm text-light-900 dark:text-dark-900">
                    {permissionLabels[permission] ?? permission}
                  </td>
                  {orderedRoles.map((role) => {
                    const checked = role.permissions.includes(permission);
                    const isBillingOrDeletePermission =
                      permission === "workspace:manage" ||
                      permission === "workspace:delete";
                    const lockedForRole =
                      isAdminRole(role) ||
                      (isBillingOrDeletePermission && role.name !== "admin");

                    return (
                      <td
                        key={role.publicId}
                        className="px-4 py-2 text-center align-middle"
                      >
                        <input
                          type="checkbox"
                          className="h-[16px] w-[16px] appearance-none rounded-md border border-light-500 bg-transparent outline-none ring-0 checked:bg-blue-600 focus:shadow-none focus:ring-0 focus:ring-offset-0 focus-visible:outline-none disabled:opacity-60 dark:border-dark-500 dark:hover:border-dark-500"
                          disabled={lockedForRole || isLoading || isBusy}
                          checked={checked}
                          onChange={(e) =>
                            !lockedForRole &&
                            handleToggle(
                              role.publicId,
                              permission,
                              e.target.checked,
                            )
                          }
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>

      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "ROLE_FORM"}
      >
        <RoleForm
          role={selectedRole}
          onClose={closeModal}
          onSaved={invalidate}
        />
      </Modal>

      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "DELETE_ROLE"}
      >
        {selectedRole && (
          <DeleteRoleConfirmation
            role={selectedRole}
            onClose={closeModal}
            onDeleted={invalidate}
          />
        )}
      </Modal>
    </div>
  );
}

function RoleForm({
  role,
  onClose,
  onSaved,
}: {
  role?: WorkspaceRole;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { workspace } = useWorkspace();
  const { showPopup } = usePopup();
  const isEdit = !!role;

  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");

  const createMutation = api.permission.createWorkspaceRole.useMutation({
    onSuccess: async () => {
      await onSaved();
      showPopup({
        header: t`Role created`,
        message: t`The new role is ready to configure.`,
        icon: "success",
      });
      onClose();
    },
    onError: (error) => {
      showPopup({
        header: t`Unable to create role`,
        message: error.message,
        icon: "error",
      });
    },
  });

  const updateMutation = api.permission.updateWorkspaceRole.useMutation({
    onSuccess: async () => {
      await onSaved();
      showPopup({
        header: t`Role updated`,
        message: t`The role has been updated.`,
        icon: "success",
      });
      onClose();
    },
    onError: (error) => {
      showPopup({
        header: t`Unable to update role`,
        message: error.message,
        icon: "error",
      });
    },
  });

  const isPending = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!workspace.publicId || !trimmed) return;

    if (isEdit && role) {
      updateMutation.mutate({
        workspacePublicId: workspace.publicId,
        rolePublicId: role.publicId,
        name: trimmed,
        description: description.trim(),
      });
    } else {
      createMutation.mutate({
        workspacePublicId: workspace.publicId,
        name: trimmed,
        description: description.trim(),
        // Seed a sensible view-only baseline the admin can then extend.
        permissions: [...getDefaultPermissions("guest")],
      });
    }
  };

  return (
    <div className="p-5">
      <h2 className="pb-4 text-base font-medium text-neutral-900 dark:text-dark-1000">
        {isEdit ? t`Edit role` : t`New role`}
      </h2>
      <div className="mb-4 space-y-3">
        <Input
          placeholder={t`Role name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          placeholder={t`Description (optional)`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={isPending}>
          {t`Cancel`}
        </Button>
        <Button
          onClick={handleSubmit}
          disabled={isPending || !name.trim()}
          isLoading={isPending}
        >
          {isEdit ? t`Save` : t`Create role`}
        </Button>
      </div>
    </div>
  );
}

function DeleteRoleConfirmation({
  role,
  onClose,
  onDeleted,
}: {
  role: WorkspaceRole;
  onClose: () => void;
  onDeleted: () => Promise<void>;
}) {
  const { workspace } = useWorkspace();
  const { showPopup } = usePopup();

  const deleteMutation = api.permission.deleteWorkspaceRole.useMutation({
    onSuccess: async () => {
      await onDeleted();
      showPopup({
        header: t`Role deleted`,
        message: t`Members with this role were moved to the Member role.`,
        icon: "success",
      });
      onClose();
    },
    onError: (error) => {
      showPopup({
        header: t`Unable to delete role`,
        message: error.message,
        icon: "error",
      });
    },
  });

  return (
    <div className="p-5">
      <h2 className="pb-4 text-base font-medium text-neutral-900 dark:text-dark-1000">
        {t`Delete role`}
      </h2>
      <p className="mb-6 text-sm text-light-900 dark:text-dark-900">
        {t`Delete the "${formatRoleLabel(role.name)}" role? Any members with this role will be reassigned to the Member role.`}
      </p>
      <div className="flex justify-end gap-2">
        <Button
          variant="secondary"
          onClick={onClose}
          disabled={deleteMutation.isPending}
        >
          {t`Cancel`}
        </Button>
        <Button
          variant="danger"
          onClick={() =>
            workspace.publicId &&
            deleteMutation.mutate({
              workspacePublicId: workspace.publicId,
              rolePublicId: role.publicId,
            })
          }
          disabled={deleteMutation.isPending}
          isLoading={deleteMutation.isPending}
        >
          {t`Delete`}
        </Button>
      </div>
    </div>
  );
}
