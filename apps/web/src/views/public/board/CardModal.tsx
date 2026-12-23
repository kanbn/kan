import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useEffect, useRef, useState } from "react";
import { HiLink, HiXMark } from "react-icons/hi2";

import { useGetCard } from "@kan/api-client/hooks";

import Badge from "~/components/Badge";
import Editor from "~/components/Editor";
import LabelIcon from "~/components/LabelIcon";
import { useActivitySortOrder } from "~/hooks/useActivitySortOrder";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { getApiErrorStatus } from "~/utils/apiError";
import ActivityList from "~/views/card/components/ActivityList";
import { AttachmentThumbnails } from "~/views/card/components/AttachmentThumbnails";
import Checklists from "~/views/card/components/Checklists";
import { CustomFields } from "~/views/card/components/custom-fields/custom-fields";

export function CardModal({
  cardPublicId,
  workspaceSlug,
  boardSlug,
}: {
  cardPublicId: string | null | undefined;
  workspaceSlug: string | null | undefined;
  boardSlug: string | null | undefined;
}) {
  const router = useRouter();
  const activitySortOrder = useActivitySortOrder();
  const { closeModal, isOpen } = useModal();
  const { showPopup } = usePopup();
  const [showFade, setShowFade] = useState(false);
  const [showTopFade, setShowTopFade] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const handleCopyCardLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showPopup({
        header: t`Link copied`,
        icon: "success",
        message: t`Card URL copied to clipboard`,
      });
    } catch (error) {
      console.error(error);
      showPopup({
        header: t`Unable to copy link`,
        icon: "error",
        message: t`Please try again.`,
      });
    }
  };

  const { data, isLoading, error } = useGetCard(cardPublicId ?? "", {
    query: {
      enabled: isOpen && !!cardPublicId && cardPublicId.length >= 12,
      select: (res) => res.data,
    },
  });

  useEffect(() => {
    if (isOpen && cardPublicId && !isLoading) {
      if (getApiErrorStatus(error) === 404 || (!data && error)) {
        closeModal();
        void router.replace("/404");
      }
    }
  }, [isOpen, cardPublicId, isLoading, error, data, closeModal, router]);

  const labels = data?.labels ?? [];

  const handleScroll = () => {
    if (!scrollRef.current) return;

    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    const isAtBottom = scrollTop + clientHeight >= scrollHeight - 5;
    const isAtTop = scrollTop <= 5;

    setShowFade(!isAtBottom);
    setShowTopFade(!isAtTop);
  };

  useEffect(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    handleScroll();

    scrollElement.addEventListener("scroll", handleScroll);
    return () => scrollElement.removeEventListener("scroll", handleScroll);
  }, [data]);

  return (
    <div className="flex h-full flex-1 flex-row">
      <div className="flex h-full w-full flex-col overflow-hidden">
        <div className="h-full p-8">
          <div className="mb-6">
            <div className="flex w-full items-start justify-between gap-4">
              <div className="flex-1">
                {isLoading ? (
                  <>
                    <div className="mb-1 flex h-4 items-center">
                      <div className="h-2.5 w-10 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
                    </div>
                    <div className="flex h-[2.3rem] items-center">
                      <div className="h-4 w-56 max-w-full animate-pulse rounded bg-light-300 dark:bg-dark-300" />
                    </div>
                  </>
                ) : (
                  <>
                    {data?.cardNumber != null &&
                      data.list.board.workspace.cardPrefix && (
                        <span className="mb-1 block text-xs font-medium text-light-700 dark:text-dark-800">
                          {data.list.board.workspace.cardPrefix}-
                          {data.cardNumber}
                        </span>
                      )}
                    <h1 className="leading-[2.3rem] font-bold tracking-tight text-neutral-900 sm:text-[1.2rem] dark:text-dark-1000">
                      {data?.title}
                    </h1>
                  </>
                )}
              </div>
              <div className="-mr-1 flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={handleCopyCardLink}
                  className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-light-200 focus:outline-hidden dark:hover:bg-dark-300"
                  aria-label="Copy card link"
                >
                  <HiLink className="h-3.5 w-3.5 text-light-900 dark:text-dark-900" />
                </button>
                <button
                  type="button"
                  aria-label={t`Close`}
                  className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-light-200 focus:outline-hidden dark:hover:bg-dark-300"
                  onClick={(e) => {
                    e.preventDefault();
                    closeModal();

                    setTimeout(() => {
                      void router.replace(
                        {
                          pathname: router.pathname,
                          query: {
                            ...router.query,
                            workspaceSlug: workspaceSlug ?? "",
                            boardSlug: [boardSlug ?? ""],
                          },
                        },
                        undefined,
                        { shallow: true },
                      );
                    }, 400);
                  }}
                >
                  <HiXMark
                    size={16}
                    className="text-light-900 dark:text-dark-900"
                  />
                </button>
              </div>
            </div>
            {labels.length > 0 && (
              <div className="mt-2">
                {labels.map((label) => (
                  <Badge
                    key={label.publicId}
                    value={label.name}
                    iconLeft={<LabelIcon colourCode={label.colourCode} />}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="relative">
            <div
              ref={scrollRef}
              className="h-full max-h-[425px] overflow-y-auto"
            >
              {isLoading && (
                <div className="mt-2 mb-10">
                  <div className="flex h-6 items-center">
                    <div className="h-3 w-4/5 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
                  </div>
                  <div className="flex h-6 items-center">
                    <div className="h-3 w-1/2 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
                  </div>
                </div>
              )}
              {data?.description && (
                <div className="mb-10 flex w-full max-w-2xl justify-between">
                  <div className="mt-2">
                    <Editor
                      content={data.description}
                      readOnly
                      workspaceMembers={[]}
                    />
                  </div>
                </div>
              )}
              {data?.attachments &&
                data.attachments.length > 0 &&
                cardPublicId && (
                  <div className="mb-10 max-w-2xl">
                    <AttachmentThumbnails
                      attachments={data.attachments}
                      cardPublicId={cardPublicId}
                      isReadOnly
                    />
                  </div>
                )}
              {data && (
                <>
                  <CustomFields
                    cardPublicId={data.publicId}
                    definitions={data.list.board.customFields}
                    values={data.customFieldValues}
                    disabled
                    placement="main"
                  />
                  <CustomFields
                    cardPublicId={data.publicId}
                    definitions={data.list.board.customFields}
                    values={data.customFieldValues}
                    disabled
                    placement="sidebar"
                  />
                </>
              )}
              {data?.checklists && data.checklists.length > 0 && (
                <Checklists
                  checklists={data.checklists}
                  cardPublicId={cardPublicId ?? ""}
                  viewOnly
                />
              )}
              <div className="border-t border-light-600 pt-12 pb-4 dark:border-dark-400">
                <h2 className="text-md pb-4 font-medium text-light-900 dark:text-dark-1000">
                  {t`Activity`}
                </h2>
                <div>
                  {cardPublicId && (
                    <ActivityList
                      cardPublicId={cardPublicId}
                      isLoading={isLoading}
                      order={activitySortOrder}
                      isViewOnly={true}
                    />
                  )}
                </div>
              </div>
            </div>
            {showTopFade && (
              <div className="pointer-events-none absolute top-0 right-0 left-0 h-6 bg-linear-to-b from-white/80 to-transparent dark:from-dark-100/80" />
            )}
            {showFade && (
              <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-6 bg-linear-to-t from-white/80 to-transparent dark:from-dark-100/80" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
