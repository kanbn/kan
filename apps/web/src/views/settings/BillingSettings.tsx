import { useRouter } from "next/navigation";
import { t } from "@lingui/core/macro";
import { HiMiniArrowTopRightOnSquare } from "react-icons/hi2";

import { useGetWorkspaceSubscriptions } from "@kan/api-client/hooks";
import { env } from "@kan/shared/env";

import Button from "~/components/Button";
import FeedbackModal from "~/components/FeedbackModal";
import Modal from "~/components/modal";
import { NewWorkspaceForm } from "~/components/NewWorkspaceForm";
import { PageHead } from "~/components/PageHead";
import { useModal } from "~/providers/modal";
import { useWorkspace } from "~/providers/workspace";
import { SettingsRow } from "./components/SettingsRow";

export default function BillingSettings() {
  const { modalContentType, isOpen } = useModal();
  const router = useRouter();
  const isCloud = env("NEXT_PUBLIC_KAN_ENV") === "cloud";
  const { workspace } = useWorkspace();

  const { data: subscriptions } = useGetWorkspaceSubscriptions(
    workspace.publicId,
    {
      query: {
        enabled: !!workspace.publicId && workspace.publicId.length >= 12,
        select: (res) => res.data.results,
      },
    },
  );

  const subscription = subscriptions?.find((s) =>
    ["active", "trialing", "past_due"].includes(s.status),
  );

  const planLabel = (() => {
    if (!subscription) return t`Free (1 member)`;
    if (subscription.unlimitedSeats) {
      const name =
        subscription.plan.charAt(0).toUpperCase() + subscription.plan.slice(1);
      return `${name} (${t`unlimited members`})`;
    }
    if (subscription.seats != null) {
      const name =
        subscription.plan.charAt(0).toUpperCase() + subscription.plan.slice(1);
      return `${name} (${subscription.seats} ${subscription.seats === 1 ? t`member` : t`members`})`;
    }
    return (
      subscription.plan.charAt(0).toUpperCase() + subscription.plan.slice(1)
    );
  })();

  const handleOpenBillingPortal = async () => {
    try {
      const response = await fetch("/api/v1/billing/portal-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const { url } = (await response.json()) as { url: string };
      if (url) window.location.href = url;
    } catch (error) {
      console.error("Error creating billing session:", error);
    }
  };

  return (
    <>
      <PageHead title={t`Settings | Billing`} />

      <div className="mb-8 divide-y divide-light-300 dark:divide-dark-200">
        <div className="py-3">
          <SettingsRow title={t`Plan`} description={planLabel}>
            {!subscription && isCloud && (
              <Button
                size="sm"
                onClick={() =>
                  router.push(
                    `/upgrade/select-plan?plan=team&workspacePublicId=${workspace.publicId}&returnUrl=${encodeURIComponent("/settings/billing")}`,
                  )
                }
              >
                {t`Choose plan`}
              </Button>
            )}
          </SettingsRow>
        </div>
        <div className="py-3">
          <SettingsRow
            title={t`Billing`}
            description={t`View and manage your billing and subscription.`}
          >
            <Button
              size="sm"
              variant="secondary"
              iconRight={<HiMiniArrowTopRightOnSquare />}
              onClick={handleOpenBillingPortal}
            >
              {t`Billing portal`}
            </Button>
          </SettingsRow>
        </div>
      </div>

      {/* Global modals */}
      <Modal
        modalSize="md"
        isVisible={isOpen && modalContentType === "NEW_FEEDBACK"}
      >
        <FeedbackModal />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "NEW_WORKSPACE"}
      >
        <NewWorkspaceForm />
      </Modal>
    </>
  );
}
