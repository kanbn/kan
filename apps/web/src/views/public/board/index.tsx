import Link from "next/link";
import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { HiLink, HiOutlineLockClosed } from "react-icons/hi2";

import { useGetPublicBoardBySlug } from "@kan/api-client/hooks";
import { env } from "@kan/shared/env";

import {
  BoardBackground,
  BoardBackgroundImagesProvider,
} from "~/components/BoardBackground";
import Button from "~/components/Button";
import Modal from "~/components/modal";
import { PageHead } from "~/components/PageHead";
import Popup from "~/components/Popup";
import ThemeToggle from "~/components/ThemeToggle";
import { useDragToScroll } from "~/hooks/useDragToScroll";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { formatToArray } from "~/utils/helpers";
import Card from "~/views/board/components/Card";
import Filters from "~/views/board/components/Filters";
import { CardModal } from "./CardModal";

const HIDE_POWERED_BY =
  env("NEXT_PUBLIC_WHITE_LABEL_HIDE_POWERED_BY") === "true";

export default function PublicBoardView() {
  const router = useRouter();
  const { showPopup } = usePopup();
  const [isRouteLoaded, setIsRouteLoaded] = useState(false);
  const { openModal } = useModal();

  const { ref: scrollRef, onMouseDown } = useDragToScroll({
    enabled: true,
    direction: "horizontal",
  });

  const boardSlug = Array.isArray(router.query.boardSlug)
    ? router.query.boardSlug[0]
    : router.query.boardSlug;

  const workspaceSlug = Array.isArray(router.query.workspaceSlug)
    ? router.query.workspaceSlug[0]
    : router.query.workspaceSlug;

  const dueDateFilters = formatToArray(router.query.dueDate) as (
    | "overdue"
    | "today"
    | "tomorrow"
    | "next-week"
    | "next-month"
    | "no-due-date"
  )[];

  const { data, isLoading } = useGetPublicBoardBySlug(
    workspaceSlug ?? "",
    boardSlug ?? "",
    {
      members: formatToArray(router.query.members),
      labels: formatToArray(router.query.labels),
      lists: formatToArray(router.query.lists),
      ...(dueDateFilters.length > 0 && { dueDateFilters }),
    },
    {
      query: {
        enabled: router.isReady && !!boardSlug,
        placeholderData: keepPreviousData,
        // An unknown or private board is a 404; show "not found" straight away.
        retry: false,
        select: (res) => res.data,
      },
    },
  );

  const labelsById = useMemo(
    () => new Map(data?.labels.map((label) => [label.publicId, label])),
    [data?.labels],
  );

  const handleCopyBoardLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showPopup({
        header: t`Link copied`,
        icon: "success",
        message: t`Board URL copied to clipboard`,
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

  const pathWithoutQuery = router.asPath.split("?")[0];
  const splitPath = pathWithoutQuery?.split("/") ?? [];
  const cardPublicId = splitPath.length > 3 ? splitPath[3] : null;

  useEffect(() => {
    if (!isRouteLoaded && router.isReady) {
      setIsRouteLoaded(true);

      if (cardPublicId) {
        openModal("CARD");
      }
    }
  }, [
    router.isReady,
    isRouteLoaded,
    setIsRouteLoaded,
    cardPublicId,
    openModal,
  ]);

  return (
    <>
      <PageHead
        title={`${data?.name ?? t`Board`} | ${data?.workspace.name ?? t`Workspace`}`}
      />
      <style jsx global>{`
        html {
          height: 100vh;
          overflow: hidden;
        }
      `}</style>

      <div className="relative flex h-screen flex-col bg-light-100 px-4 pt-4 dark:bg-dark-50">
        <div className="relative h-full overflow-hidden rounded-md border pb-8 dark:border-dark-200">
          <BoardBackgroundImagesProvider>
            <BoardBackground
              boardPublicId={data?.publicId ?? ""}
              background={data?.background}
            />
          </BoardBackgroundImagesProvider>
          <div className="z-10 flex w-full justify-between p-8">
            {isLoading || !router.isReady ? (
              <div className="flex h-[2.3rem] items-center">
                <div className="h-4 w-32 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
              </div>
            ) : (
              <h1
                className={`relative leading-[2.3rem] font-bold tracking-tight text-neutral-900 focus:ring-0 focus-visible:outline-hidden sm:text-base dark:text-dark-1000 ${data?.background ? "rounded-md bg-light-50/80 px-2 shadow-xs backdrop-blur-xs dark:bg-dark-50/80" : ""}`}
              >
                {data?.name}
              </h1>
            )}
            {data && (
              <div className="z-10 flex items-center space-x-2">
                <div className="inline-flex cursor-default items-center justify-center rounded-md border border-light-300 bg-light-50 px-3 py-2 text-xs font-semibold whitespace-nowrap text-light-950 shadow-xs dark:border-dark-300 dark:bg-dark-50 dark:text-dark-950">
                  <span className="mr-2">
                    <HiOutlineLockClosed />
                  </span>
                  {t`View only`}
                </div>
                <Filters
                  labels={data.labels}
                  members={[]}
                  lists={data.allLists}
                  isLoading={isLoading}
                />
              </div>
            )}
          </div>

          <div
            ref={scrollRef}
            onMouseDown={onMouseDown}
            className="scrollbar-w-none scrollbar-track-rounded-[4px] scrollbar-thumb-rounded-[4px] scrollbar-h-[8px] relative scrollbar h-full flex-1 snap-x snap-mandatory scroll-pl-[10px] scrollbar-thumb-light-400 scrollbar-track-light-200 overflow-x-scroll overflow-y-hidden overscroll-contain md:snap-none dark:scrollbar-thumb-dark-300 dark:scrollbar-track-dark-100"
          >
            {isLoading || !router.isReady ? (
              <div className="ml-8 flex">
                <div className="0 mr-5 h-[500px] w-[18rem] animate-pulse rounded-md bg-light-200 dark:bg-dark-100" />
                <div className="0 mr-5 h-[275px] w-[18rem] animate-pulse rounded-md bg-light-200 dark:bg-dark-100" />
                <div className="0 mr-5 h-[375px] w-[18rem] animate-pulse rounded-md bg-light-200 dark:bg-dark-100" />
              </div>
            ) : !data && !!boardSlug ? (
              <div className="z-10 flex h-full w-full flex-col items-center justify-center space-y-8 pb-[150px]">
                <div className="flex flex-col items-center">
                  <HiOutlineLockClosed className="h-10 w-10 text-light-800 dark:text-dark-800" />
                  <p className="mt-4 mb-2 text-[14px] font-bold text-light-1000 dark:text-dark-950">
                    {t`Board not found`}
                  </p>
                  <p className="text-[14px] text-light-900 dark:text-dark-900">
                    {t`This board is private or does not exist`}
                  </p>
                </div>
                <Button href={`/${workspaceSlug}`}>{t`View workspace`}</Button>
              </div>
            ) : (
              <div className="flex">
                <div className="min-w-[10px] md:min-w-8" />
                {data?.lists.map((list) => (
                  <div
                    key={list.publicId}
                    className="mr-5 h-fit max-w-[18rem] min-w-[18rem] snap-start rounded-lg bg-light-200 py-2 pr-1 pl-2 text-neutral-900 md:snap-align-none dark:bg-dark-100 dark:text-dark-1000"
                  >
                    <div className="flex justify-between">
                      <span className="mb-1 block px-3 py-1 text-sm font-medium text-neutral-900 dark:text-dark-1000">
                        {list.name}
                      </span>
                      <span className="px-2 py-1 text-[11px] text-light-800 tabular-nums dark:text-dark-800">
                        {list.cards.length}
                      </span>
                    </div>
                    <div className="scrollbar-track-rounded-[4px] scrollbar-thumb-rounded-[4px] scrollbar-w-[8px] z-10 -mt-0.5 -ml-1 scrollbar h-full max-h-[calc(100dvh-265px)] min-h-8 overflow-y-auto pt-0.5 pr-1 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-1 dark:scrollbar-thumb-dark-600 dark:scrollbar-track-dark-100">
                      {list.cards.map((card) => {
                        return (
                          <Link
                            key={card.publicId}
                            href={{
                              pathname: router.pathname,
                              query: {
                                ...router.query,
                                workspaceSlug: data.workspace.slug,
                                boardSlug: [data.slug, card.publicId],
                              },
                            }}
                            className={`mb-2 flex cursor-pointer! flex-col`}
                            shallow={true}
                            onClick={() => {
                              openModal("CARD");
                            }}
                          >
                            <Card
                              title={card.title}
                              labels={card.labelPublicIds.flatMap(
                                (id) => labelsById.get(id) ?? [],
                              )}
                              checklists={card.checklists}
                              members={[]}
                              description={card.description}
                              comments={card.comments}
                              attachments={card.attachments}
                              dueDate={card.dueDate ?? null}
                            />
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <div className="min-w-[calc(100vw-18rem)] md:min-w-3" />
              </div>
            )}
          </div>
        </div>
        <div className="flex h-[54px] items-center justify-center">
          <div className="absolute left-4">
            <ThemeToggle />
            <button
              type="button"
              onClick={handleCopyBoardLink}
              className="rounded-sm p-1.5 transition-all hover:bg-light-200 focus:outline-hidden dark:hover:bg-dark-100"
              aria-label="Copy board URL"
            >
              <HiLink className="h-4 w-4 text-light-900 dark:text-dark-900" />
            </button>
          </div>

          {!HIDE_POWERED_BY && (
            <a
              href="https://kan.bn"
              target="_blank"
              rel="noreferrer noopener"
              className="mr-1.5 ml-auto text-xs text-light-900 transition-colors hover:text-light-1000 dark:text-dark-900 dark:hover:text-dark-1000"
            >
              Powered by <span className="font-semibold">Kan</span>
            </a>
          )}
        </div>
      </div>
      <Popup />
      <Modal modalSize={"md"} positionFromTop={"sm"}>
        <CardModal
          cardPublicId={cardPublicId}
          workspaceSlug={data?.workspace.slug}
          boardSlug={data?.slug}
        />
      </Modal>
    </>
  );
}
