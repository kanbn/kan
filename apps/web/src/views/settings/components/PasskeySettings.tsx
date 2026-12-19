import { t } from "@lingui/core/macro";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GoPasskeyFill } from "react-icons/go";

import { authClient } from "@kan/auth/client";

import Button from "~/components/Button";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { SettingsRow } from "./SettingsRow";

export const PASSKEYS_QUERY_KEY = ["passkeys"];

const formatDate = (date: Date | string | null | undefined) => {
  if (!date) return "";
  const dateObj = date instanceof Date ? date : new Date(date);
  return dateObj.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

export function PasskeySettings() {
  const { openModal } = useModal();
  const { showPopup } = usePopup();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: PASSKEYS_QUERY_KEY,
    queryFn: () => authClient.passkey.listUserPasskeys(),
  });
  const passkeys = data?.data ?? [];

  const addPasskeyMutation = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.passkey.addPasskey();
      // The error code says why, for example a passkey that was already added.
      if (error) {
        throw new Error("code" in error ? error.code : "UNKNOWN_ERROR");
      }
    },
    onSuccess: () => {
      showPopup({
        header: t`Passkey added`,
        message: t`You can now sign in with this passkey.`,
        icon: "success",
      });
      void qc.invalidateQueries({ queryKey: PASSKEYS_QUERY_KEY });
    },
    onError: (error) => {
      showPopup({
        header: t`Couldn't add passkey`,
        message:
          error.message === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED"
            ? t`This passkey is already added to your account.`
            : t`The passkey wasn't saved. Please try again.`,
        icon: "error",
      });
    },
  });

  return (
    <div className="py-3">
      <SettingsRow
        title={t`Passkeys`}
        description={t`Sign in with your fingerprint, face or device PIN instead of a password.`}
      >
        <Button
          size="sm"
          variant="secondary"
          iconLeft={<GoPasskeyFill />}
          isLoading={addPasskeyMutation.isPending}
          onClick={() => addPasskeyMutation.mutate()}
        >
          {t`Add passkey`}
        </Button>
      </SettingsRow>
      {!isLoading && passkeys.length > 0 && (
        <ul className="divide-y divide-light-300 dark:divide-dark-200">
          {passkeys.map((passkey) => {
            const name = passkey.name ?? t`Passkey`;
            return (
              <li
                key={passkey.id}
                className="flex items-center justify-between gap-4 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-neutral-900 dark:text-dark-1000">
                    {name}
                  </p>
                  <p className="text-xs text-light-900 dark:text-dark-900">
                    {t`Added ${formatDate(passkey.createdAt)}`}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => openModal("REMOVE_PASSKEY", passkey.id, name)}
                >
                  {t`Remove`}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
