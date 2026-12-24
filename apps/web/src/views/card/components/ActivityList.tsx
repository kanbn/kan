import type { Locale as DateFnsLocale } from "date-fns";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { format, formatDistanceToNow, isSameYear } from "date-fns";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  HiOutlineArrowLeft,
  HiOutlineArrowRight,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineInboxStack,
  HiOutlinePaperClip,
  HiOutlinePencil,
  HiOutlinePlus,
  HiOutlineTag,
  HiOutlineTrash,
  HiOutlineUserMinus,
  HiOutlineUserPlus,
} from "react-icons/hi2";

import { useGetCardActivities } from "@kan/api-client/hooks";
import { authClient } from "@kan/auth/client";

import type { ActivityFilter } from "../activityFilters";
import type { ActivitySortOrder } from "~/hooks/useActivitySortOrder";
import type { CardActivities } from "~/utils/cardCache";
import Avatar from "~/components/Avatar";
import { useLocalisation } from "~/hooks/useLocalisation";
import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { getAvatarUrl } from "~/utils/helpers";
import { DEFAULT_ACTIVITY_FILTER, filterActivities } from "../activityFilters";
import Comment from "./Comment";

type ActivityType = CardActivities["results"][number]["type"];

type ActivityWithMergedLabels = CardActivities["results"][number] & {
  mergedLabels?: string[];
  attachment?: {
    publicId: string;
    filename: string;
    originalFilename: string;
  } | null;
};

const truncate = (value: string | null, maxLength = 50) => {
  if (!value) return value;
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
};

const getUserDisplayName = (
  user: { name?: string | null; email?: string | null } | null | undefined,
): string => {
  if (user?.name?.trim()) return user.name;
  if (user?.email) return user.email;
  return t`Member`;
};

const getActivityText = ({
  type,
  toTitle,
  fromList,
  toList,
  memberName,
  memberEmail,
  isSelf,
  label,
  fromTitle,
  toDueDate,
  dateLocale,
  mergedLabels,
  attachmentName,
}: {
  type: ActivityType;
  toTitle: string | null;
  fromList: string | null;
  toList: string | null;
  memberName: string | null;
  memberEmail: string | null;
  isSelf: boolean;
  label: string | null;
  fromTitle?: string | null;
  fromDueDate?: Date | null;
  toDueDate?: Date | null;
  dateLocale: DateFnsLocale;
  mergedLabels?: string[];
  attachmentName?: string | null;
}) => {
  const displayName = memberName ?? memberEmail ?? t`Member`;
  const TextHighlight = ({ children }: { children: React.ReactNode }) => (
    <span className="font-medium text-light-1000 dark:text-dark-1000">
      {children}
    </span>
  );

  if (
    type === "card.updated.label.added" &&
    mergedLabels &&
    mergedLabels.length > 1
  ) {
    const labelList = mergedLabels.join(", ");
    return (
      <Trans>
        added {mergedLabels.length} labels:{" "}
        <TextHighlight>{labelList}</TextHighlight>
      </Trans>
    );
  }

  if (
    type === "card.updated.label.removed" &&
    mergedLabels &&
    mergedLabels.length > 1
  ) {
    const labelList = mergedLabels.join(", ");
    return (
      <Trans>
        removed {mergedLabels.length} labels:{" "}
        <TextHighlight>{labelList}</TextHighlight>
      </Trans>
    );
  }

  const ACTIVITY_TYPE_MAP = {
    "card.created": t`created the card`,
    "card.updated.title": t`updated the title`,
    "card.updated.description": t`updated the description`,
    "card.updated.list": t`moved the card to another list`,
    "card.updated.label.added": t`added a label to the card`,
    "card.updated.label.removed": t`removed a label from the card`,
    "card.updated.member.added": t`added a member to the card`,
    "card.updated.member.removed": t`removed a member from the card`,
    "card.updated.checklist.added": t`added a checklist`,
    "card.updated.checklist.renamed": t`renamed a checklist`,
    "card.updated.checklist.deleted": t`deleted a checklist`,
    "card.updated.checklist.item.added": t`added a checklist item`,
    "card.updated.checklist.item.updated": t`updated a checklist item`,
    "card.updated.checklist.item.completed": t`completed a checklist item`,
    "card.updated.checklist.item.uncompleted": t`marked a checklist item as incomplete`,
    "card.updated.checklist.item.deleted": t`deleted a checklist item`,
    "card.updated.attachment.added": t`added an attachment`,
    "card.updated.attachment.removed": t`removed an attachment`,
    "card.updated.dueDate.added": t`set the due date`,
    "card.updated.dueDate.updated": t`updated the due date`,
    "card.updated.dueDate.removed": t`removed the due date`,
    "card.archived": t`archived the card`,
    "card.unarchived": t`unarchived the card`,
  } as const;

  if (!(type in ACTIVITY_TYPE_MAP)) return null;
  const baseText = ACTIVITY_TYPE_MAP[type as keyof typeof ACTIVITY_TYPE_MAP];

  if (type === "card.updated.title" && toTitle) {
    return (
      <Trans>
        updated the title to <TextHighlight>{truncate(toTitle)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.list" && fromList && toList) {
    return (
      <Trans>
        moved the card from <TextHighlight>{truncate(fromList)}</TextHighlight>{" "}
        to
        <TextHighlight>{truncate(toList)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.member.added" && displayName) {
    if (isSelf) return <Trans>self-assigned the card</Trans>;

    return (
      <Trans>
        assigned <TextHighlight>{truncate(displayName)}</TextHighlight> to the
        card
      </Trans>
    );
  }

  if (type === "card.updated.member.removed" && displayName) {
    if (isSelf) return <Trans>unassigned themselves from the card</Trans>;

    return (
      <Trans>
        unassigned <TextHighlight>{truncate(displayName)}</TextHighlight> from
        the card
      </Trans>
    );
  }

  if (type === "card.updated.label.added" && label) {
    return (
      <Trans>
        added label <TextHighlight>{truncate(label)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.label.removed" && label) {
    return (
      <Trans>
        removed label <TextHighlight>{truncate(label)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.checklist.added" && toTitle) {
    return (
      <Trans>
        added checklist <TextHighlight>{truncate(toTitle)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.checklist.renamed" && toTitle) {
    return (
      <Trans>
        renamed checklist <TextHighlight>{truncate(toTitle)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.checklist.deleted" && fromTitle) {
    return (
      <Trans>
        deleted checklist <TextHighlight>{truncate(fromTitle)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.checklist.item.added" && toTitle) {
    return (
      <Trans>
        added checklist item <TextHighlight>{truncate(toTitle)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.checklist.item.updated" && toTitle) {
    return (
      <Trans>
        renamed checklist item to{" "}
        <TextHighlight>{truncate(toTitle)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.checklist.item.completed" && toTitle) {
    return (
      <Trans>
        completed checklist item{" "}
        <TextHighlight>{truncate(toTitle)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.checklist.item.uncompleted" && toTitle) {
    return (
      <Trans>
        marked checklist item <TextHighlight>{truncate(toTitle)}</TextHighlight>{" "}
        as incomplete
      </Trans>
    );
  }

  if (type === "card.updated.checklist.item.deleted" && fromTitle) {
    return (
      <Trans>
        deleted checklist item{" "}
        <TextHighlight>{truncate(fromTitle)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.attachment.added") {
    const filename = attachmentName ?? toTitle;
    if (!filename) return baseText;
    return (
      <Trans>
        added an attachment <TextHighlight>{truncate(filename)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.attachment.removed") {
    const filename = attachmentName ?? fromTitle;
    if (!filename) return baseText;
    return (
      <Trans>
        removed an attachment{" "}
        <TextHighlight>{truncate(filename)}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.dueDate.added" && toDueDate) {
    const showYear = !isSameYear(toDueDate, new Date());
    const formattedDate = format(
      toDueDate,
      showYear ? "do MMM yyyy" : "do MMM",
      { locale: dateLocale },
    );
    return (
      <Trans>
        changed the due date to <TextHighlight>{formattedDate}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.dueDate.updated" && toDueDate) {
    const showYear = !isSameYear(toDueDate, new Date());
    const formattedDate = format(
      toDueDate,
      showYear ? "do MMM yyyy" : "do MMM",
      { locale: dateLocale },
    );
    return (
      <Trans>
        changed the due date to <TextHighlight>{formattedDate}</TextHighlight>
      </Trans>
    );
  }

  if (type === "card.updated.dueDate.removed") {
    return <Trans>removed the due date</Trans>;
  }

  return baseText;
};

const ACTIVITY_ICON_MAP: Partial<Record<ActivityType, React.ReactNode | null>> =
  {
    "card.created": <HiOutlinePlus />,
    "card.updated.title": <HiOutlinePencil />,
    "card.updated.description": <HiOutlinePencil />,
    "card.updated.label.added": <HiOutlineTag />,
    "card.updated.label.removed": <HiOutlineTag />,
    "card.updated.member.added": <HiOutlineUserPlus />,
    "card.updated.member.removed": <HiOutlineUserMinus />,
    "card.updated.checklist.added": <HiOutlinePlus />,
    "card.updated.checklist.renamed": <HiOutlinePencil />,
    "card.updated.checklist.deleted": <HiOutlineTrash />,
    "card.updated.checklist.item.added": <HiOutlinePlus />,
    "card.updated.checklist.item.updated": <HiOutlinePencil />,
    "card.updated.checklist.item.completed": <HiOutlineCheckCircle />,
    "card.updated.checklist.item.uncompleted": <HiOutlineCheckCircle />,
    "card.updated.checklist.item.deleted": <HiOutlineTrash />,
    "card.updated.attachment.added": <HiOutlinePaperClip />,
    "card.updated.attachment.removed": <HiOutlinePaperClip />,
    "card.updated.dueDate.added": <HiOutlineClock />,
    "card.updated.dueDate.updated": <HiOutlineClock />,
    "card.updated.dueDate.removed": <HiOutlineClock />,
    "card.archived": <HiOutlineInboxStack />,
    "card.unarchived": <HiOutlineInboxStack />,
  } as const;

const getActivityIcon = (
  type: ActivityType,
  fromIndex?: number | null,
  toIndex?: number | null,
): React.ReactNode | null => {
  if (type === "card.updated.list" && fromIndex != null && toIndex != null) {
    return fromIndex > toIndex ? (
      <HiOutlineArrowLeft />
    ) : (
      <HiOutlineArrowRight />
    );
  }
  return ACTIVITY_ICON_MAP[type] ?? null;
};

const ACTIVITIES_PAGE_SIZE = 20;

const ActivityItems = ({
  activities,
  cardPublicId,
  isLoading,
  isViewOnly,
}: {
  activities: CardActivities["results"];
  cardPublicId: string;
  isLoading: boolean;
  isViewOnly?: boolean;
}) => {
  const { dateLocale } = useLocalisation();
  const { data: sessionData } = authClient.useSession();

  return activities.map((activity, index) => {
    const activityText = getActivityText({
      type: activity.type,
      toTitle: activity.toTitle,
      fromList: activity.fromList?.name ?? null,
      toList: activity.toList?.name ?? null,
      memberName: activity.member?.user?.name ?? null,
      memberEmail: activity.member?.user?.email ?? null,
      isSelf: activity.member?.user?.id === sessionData?.user.id,
      label: activity.label?.name ?? null,
      fromTitle: activity.fromTitle ?? null,
      fromDueDate: activity.fromDueDate ? new Date(activity.fromDueDate) : null,
      toDueDate: activity.toDueDate ? new Date(activity.toDueDate) : null,
      dateLocale,
      mergedLabels: (activity as ActivityWithMergedLabels).mergedLabels,
      attachmentName:
        (activity as ActivityWithMergedLabels).attachment?.originalFilename ??
        null,
    });

    if (activity.type === "card.updated.comment.added")
      return (
        <Comment
          key={activity.publicId}
          publicId={activity.comment?.publicId}
          cardPublicId={cardPublicId}
          userId={activity.user?.id ?? null}
          name={getUserDisplayName(activity.user)}
          email={activity.user?.email ?? ""}
          image={activity.user?.image ?? null}
          isLoading={isLoading}
          createdAt={activity.createdAt}
          comment={activity.comment?.comment}
          isEdited={!!activity.comment?.updatedAt}
          isAuthor={activity.comment?.createdBy === sessionData?.user.id}
          isViewOnly={!!isViewOnly}
        />
      );

    if (!activityText) return null;

    return (
      <div
        key={activity.publicId}
        className="relative flex items-center space-x-2"
      >
        <div className="relative">
          <Avatar
            size="sm"
            name={activity.user?.name ?? ""}
            email={activity.user?.email ?? ""}
            imageUrl={getAvatarUrl(activity.user?.image ?? null) || undefined}
            icon={getActivityIcon(
              activity.type,
              activity.fromList?.index,
              activity.toList?.index,
            )}
            isLoading={isLoading}
          />
          {index !== activities.length - 1 && (
            <div className="absolute top-[30px] bottom-[-14px] left-1/2 w-0.5 -translate-x-1/2 bg-light-600 dark:bg-dark-600" />
          )}
        </div>
        <p className="text-sm">
          <span className="font-medium dark:text-dark-1000">{`${getUserDisplayName(activity.user)} `}</span>
          <span className="space-x-1 text-light-900 dark:text-dark-800">
            {activityText}
          </span>
          <span className="mx-1 text-light-900 dark:text-dark-800">·</span>
          <span className="space-x-1 text-light-900 dark:text-dark-800">
            {formatDistanceToNow(new Date(activity.createdAt), {
              addSuffix: true,
              locale: dateLocale,
            })}
          </span>
        </p>
      </div>
    );
  });
};

const ActivityList = ({
  cardPublicId,
  isLoading: cardIsLoading,
  order,
  recentCommentPublicIds = [],
  isViewOnly,
  filter = DEFAULT_ACTIVITY_FILTER,
}: {
  cardPublicId: string;
  isLoading: boolean;
  order: ActivitySortOrder;
  recentCommentPublicIds?: string[];
  isViewOnly?: boolean;
  filter?: ActivityFilter;
}) => {
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const showLoadError = useCallback(
    () =>
      showPopup({
        header: t`Unable to load activities`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      }),
    [showPopup],
  );
  const [allActivities, setAllActivities] = useState<CardActivities["results"]>(
    [],
  );
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const hasMore = nextCursor !== null;

  const isFullyExpandedRef = useRef(false);
  const lastDataUpdatedAtRef = useRef<number | null>(null);
  const resetCountRef = useRef(0);
  // Stops the filtered-tab auto-fill from retrying (and re-showing the error
  // popup) in a loop after a failed request; "Load more" still retries.
  const autoFillFailedRef = useRef(false);

  const {
    data: firstPageData,
    isFetching: isFetchingFirst,
    dataUpdatedAt,
  } = useGetCardActivities(
    cardPublicId,
    { limit: ACTIVITIES_PAGE_SIZE, order },
    {
      query: {
        enabled: !!cardPublicId && cardPublicId.length >= 12,
        select: (res) => res.data,
      },
    },
  );
  const { data: recentPageData } = useGetCardActivities(
    cardPublicId,
    { limit: 100, order: "newest" },
    {
      query: {
        enabled:
          order === "oldest" &&
          recentCommentPublicIds.length > 0 &&
          !!cardPublicId &&
          cardPublicId.length >= 12,
        select: (res) => res.data,
      },
    },
  );

  useEffect(() => {
    setAllActivities([]);
    setNextCursor(null);
    isFullyExpandedRef.current = false;
    lastDataUpdatedAtRef.current = null;
    resetCountRef.current += 1;
    autoFillFailedRef.current = false;
  }, [cardPublicId, order]);

  useEffect(() => {
    let cancelled = false;

    if (firstPageData && dataUpdatedAt !== lastDataUpdatedAtRef.current) {
      lastDataUpdatedAtRef.current = dataUpdatedAt;

      if (isFullyExpandedRef.current && firstPageData.nextCursor) {
        setAllActivities(firstPageData.results);

        const fetchAllRemaining = async () => {
          let currentActivities = [...firstPageData.results];
          let currentCursor = firstPageData.nextCursor;

          while (currentCursor) {
            const nextPage = await cardCache.getActivities.fetch({
              cardPublicId,
              limit: ACTIVITIES_PAGE_SIZE,
              cursor: currentCursor,
              order,
            });
            if (cancelled) return;

            const existingIds = new Set(
              currentActivities.map((a) => a.publicId),
            );
            const newActivities = nextPage.results.filter(
              (a: { publicId: string }) => !existingIds.has(a.publicId),
            );
            currentActivities = [...currentActivities, ...newActivities];
            currentCursor = nextPage.nextCursor;
          }

          if (cancelled) return;
          setAllActivities(currentActivities);
          setNextCursor(currentCursor);
        };

        fetchAllRemaining().catch(showLoadError);
      } else {
        setAllActivities(firstPageData.results);
        setNextCursor(firstPageData.nextCursor);

        if (!firstPageData.nextCursor) {
          isFullyExpandedRef.current = true;
        }
      }
    }

    return () => {
      cancelled = true;
    };
  }, [
    firstPageData,
    dataUpdatedAt,
    cardPublicId,
    order,
    cardCache.getActivities,
    showLoadError,
  ]);

  // Pages are fetched unfiltered, so a filtered tab may get few (or no) items
  // from a page. Keep fetching until `minNewVisible` items matching the current
  // filter have been added, or there is nothing left to load.
  const loadMore = useCallback(
    async (minNewVisible: number) => {
      if (isLoadingMore || !nextCursor) return;

      const resetCount = resetCountRef.current;
      setIsLoadingMore(true);
      try {
        const existingIds = new Set(allActivities.map((a) => a.publicId));
        let cursor: string | null = nextCursor;
        let newActivities: CardActivities["results"] = [];

        do {
          const nextPage = await cardCache.getActivities.fetch({
            cardPublicId,
            limit: ACTIVITIES_PAGE_SIZE,
            cursor,
            order,
          });
          if (resetCountRef.current !== resetCount) return;

          const pageActivities = nextPage.results.filter(
            (a: { publicId: string }) => !existingIds.has(a.publicId),
          );
          pageActivities.forEach((a) => existingIds.add(a.publicId));
          newActivities = [...newActivities, ...pageActivities];
          cursor = nextPage.nextCursor;
        } while (
          cursor &&
          filter !== "all" &&
          filterActivities(newActivities, filter).length < minNewVisible
        );

        setAllActivities((prev) => [...prev, ...newActivities]);
        setNextCursor(cursor);
        autoFillFailedRef.current = false;

        if (!cursor) {
          isFullyExpandedRef.current = true;
        }
      } catch {
        autoFillFailedRef.current = true;
        showLoadError();
      } finally {
        setIsLoadingMore(false);
      }
    },
    [
      isLoadingMore,
      nextCursor,
      allActivities,
      cardCache.getActivities,
      cardPublicId,
      order,
      filter,
      showLoadError,
    ],
  );

  const visibleActivities = filterActivities(allActivities, filter);
  const visibleCount = visibleActivities.length;

  // When switching to a filtered tab, fill it up to a full page if more
  // activities are available, so it never sits empty behind a "Load more".
  useEffect(() => {
    if (
      filter === "all" ||
      autoFillFailedRef.current ||
      !hasMore ||
      isFetchingFirst ||
      isLoadingMore ||
      visibleCount >= ACTIVITIES_PAGE_SIZE
    )
      return;
    void loadMore(ACTIVITIES_PAGE_SIZE - visibleCount);
  }, [filter, hasMore, isFetchingFirst, isLoadingMore, visibleCount, loadMore]);

  const isFetching = isFetchingFirst || isLoadingMore;
  const isLoading =
    cardIsLoading || (isFetchingFirst && allActivities.length === 0);
  const loadedActivityIds = new Set(
    allActivities.map((activity) => activity.publicId),
  );
  const recentCommentIds = new Set(recentCommentPublicIds);
  const recentActivities =
    order === "oldest"
      ? filterActivities(
          (recentPageData?.results ?? []).filter(
            (activity) =>
              activity.comment?.publicId &&
              recentCommentIds.has(activity.comment.publicId) &&
              !loadedActivityIds.has(activity.publicId),
          ),
          filter,
        ).reverse()
      : [];

  const emptyMessage =
    filter === "comments"
      ? t`No comments yet`
      : filter === "activity"
        ? t`No activity yet`
        : null;
  const isEmpty =
    emptyMessage !== null &&
    !isLoading &&
    !isFetching &&
    !hasMore &&
    visibleCount === 0 &&
    recentActivities.length === 0;

  return (
    <div className="flex flex-col space-y-4 pt-4">
      <ActivityItems
        activities={visibleActivities}
        cardPublicId={cardPublicId}
        isLoading={isLoading}
        isViewOnly={isViewOnly}
      />
      {isEmpty && (
        <p className="text-sm text-light-900 dark:text-dark-800">
          {emptyMessage}
        </p>
      )}
      {hasMore && (
        <div className="flex justify-center pt-4">
          <button
            onClick={() => void loadMore(ACTIVITIES_PAGE_SIZE)}
            disabled={isFetching}
            className="text-sm font-medium text-light-900 hover:text-light-1000 disabled:opacity-50 dark:text-dark-800 dark:hover:text-dark-1000"
          >
            {isFetching ? t`Loading...` : t`Load more activities`}
          </button>
        </div>
      )}
      <ActivityItems
        activities={recentActivities}
        cardPublicId={cardPublicId}
        isLoading={isLoading}
        isViewOnly={isViewOnly}
      />
    </div>
  );
};

export default ActivityList;
