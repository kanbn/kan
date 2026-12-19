import { t } from "@lingui/core/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { authClient } from "@kan/auth/client";

import Button from "~/components/Button";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { PASSKEYS_QUERY_KEY } from "./PasskeySettings";

export function RemovePasskeyConfirmation() {
  const { closeModal, entityId } = useModal();
  const { showPopup } = usePopup();
  const qc = useQueryClient();

  const removePasskeyMutation = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.passkey.deletePasskey({
        id: entityId,
      });
      if (error) throw new Error(error.message ?? "Failed to remove passkey");
    },
    onSuccess: () => {
      closeModal();
      showPopup({
        header: t`Passkey removed`,
        message: t`It can no longer be used to sign in.`,
        icon: "success",
      });
      void qc.invalidateQueries({ queryKey: PASSKEYS_QUERY_KEY });
    },
    onError: () => {
      closeModal();
      showPopup({
        header: t`Couldn't remove passkey`,
        message: t`Please try again later.`,
        icon: "error",
      });
    },
  });

  return (
    <div className="p-5">
      <h2 className="pb-2 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
        {t`Remove this passkey?`}
      </h2>
      <p className="text-sm text-light-900 dark:text-dark-900">
        {t`You won't be able to sign in with it any more. To stop your device offering it, also delete it from your password manager.`}
      </p>
      <div className="mt-5 flex justify-end space-x-2">
        <Button size="sm" variant="secondary" onClick={() => closeModal()}>
          {t`Cancel`}
        </Button>
        <Button
          size="sm"
          onClick={() => removePasskeyMutation.mutate()}
          isLoading={removePasskeyMutation.isPending}
        >
          {t`Remove passkey`}
        </Button>
      </div>
    </div>
  );
}
