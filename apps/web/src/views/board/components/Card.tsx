import type { ReactNode } from "react";
import { format, isBefore, isSameYear, startOfDay } from "date-fns";
import { HiOutlinePaperClip } from "react-icons/hi";
import {
  HiBars3BottomLeft,
  HiChatBubbleLeft,
  HiOutlineClock,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { CardDetail } from "~/utils/cardCache";
import Avatar from "~/components/Avatar";
import Badge from "~/components/Badge";
import CircularProgress from "~/components/CircularProgress";
import LabelIcon from "~/components/LabelIcon";
import { useLocalisation } from "~/hooks/useLocalisation";
import { useCardCoverDisplay } from "~/providers/card-cover-display";
import { getContrastingTextColour } from "~/utils/cardCovers";
import { getCardCoverImageAttributes } from "~/utils/cardCoverUrls";
import { getAvatarUrl } from "~/utils/helpers";
import { useCardCoverImage } from "./CardCoverImages";

const Card = ({
  title,
  ticketNumber,
  labels,
  members,
  summary,
  checklists,
  description,
  comments,
  attachments,
  dueDate: dueDateIso,
  cover,
}: {
  title: string;
  ticketNumber?: string | null;
  labels: { name: string; colourCode: string | null }[];
  members: {
    publicId: string;
    email?: string;
    status: string;
    user: { name: string | null; email?: string; image: string | null } | null;
    icon?: ReactNode;
  }[];
  summary?: {
    hasDescription: boolean;
    attachmentCount: number;
    hasComments: boolean;
    checklistItemCount: number;
    completedChecklistItemCount: number;
  };
  checklists: {
    publicId: string;
    name: string;
    items: {
      publicId: string;
      title: string;
      completed: boolean;
      index: number;
    }[];
  }[];
  description: string | null;
  comments: { publicId: string }[];
  attachments: { publicId: string }[];
  dueDate?: string | null;
  cover?: CardDetail["cover"];
}) => {
  const { dateLocale } = useLocalisation();
  const { display: coverDisplay, isReady: isCoverDisplayReady } =
    useCardCoverDisplay();
  const showCover = isCoverDisplayReady && coverDisplay !== "hidden";
  const attachmentPublicId =
    showCover && cover?.kind === "attachment"
      ? cover.attachmentPublicId
      : undefined;
  const {
    ref: coverRef,
    isResolved: isCoverResolved,
    sources: coverSources,
  } = useCardCoverImage(attachmentPublicId);
  const coverImage = getCardCoverImageAttributes(coverSources);
  const dueDate = dueDateIso ? new Date(dueDateIso) : null;
  const showYear = dueDate ? !isSameYear(dueDate, new Date()) : false;
  const isOverdue = dueDate ? isBefore(dueDate, startOfDay(new Date())) : false;
  const cardSummary = summary ?? {
    hasDescription:
      (description?.replace(/<[^>]*>/g, "").trim().length ?? 0) > 0,
    attachmentCount: attachments.length,
    hasComments: comments.length > 0,
    checklistItemCount: checklists.reduce(
      (count, checklist) => count + checklist.items.length,
      0,
    ),
    completedChecklistItemCount: checklists.reduce(
      (count, checklist) =>
        count + checklist.items.filter((item) => item.completed).length,
      0,
    ),
  };
  const progress =
    cardSummary.checklistItemCount > 0
      ? Math.round(
          (cardSummary.completedChecklistItemCount /
            cardSummary.checklistItemCount) *
            100,
        )
      : 0;
  const hasDueDate = !!dueDate;

  const isFullColourCover =
    showCover && cover?.kind === "colour" && cover.size === "full";
  const isFullImageCover =
    showCover &&
    cover?.kind === "attachment" &&
    cover.size === "full" &&
    (!isCoverResolved || !!coverImage);
  const showNormalImageCover =
    showCover &&
    cover?.kind === "attachment" &&
    cover.size === "normal" &&
    (!isCoverResolved || !!coverImage);
  const isFullCover = isFullColourCover || isFullImageCover;

  return (
    <div
      ref={coverRef}
      className={twMerge(
        "relative flex flex-col overflow-hidden rounded-lg bg-light-50 px-3 py-2 text-sm text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)] ring-1 ring-black/5 transition-colors hover:bg-white dark:bg-dark-200 dark:text-dark-1000 dark:shadow-none dark:ring-white/5 dark:hover:bg-dark-300",
        isFullColourCover && "min-h-28 justify-end py-3",
        isFullImageCover && "min-h-40 justify-end py-3",
      )}
      style={
        isFullColourCover ? { backgroundColor: cover.colourCode } : undefined
      }
    >
      {isFullColourCover && coverDisplay === "subdued" && (
        <div
          className="pointer-events-none absolute inset-0 bg-white/60 dark:bg-black/55"
          aria-hidden="true"
        />
      )}
      {showCover && cover?.kind === "colour" && !isFullColourCover && (
        <div
          className={twMerge(
            "-mx-3 -mt-2 mb-2 h-6",
            coverDisplay === "subdued" &&
              "opacity-50 saturate-50 dark:opacity-40",
          )}
          style={{ backgroundColor: cover.colourCode }}
          aria-hidden="true"
        />
      )}
      {showNormalImageCover && (
        <div className="-mx-3 -mt-2 mb-2 h-32 overflow-hidden bg-light-200 dark:bg-dark-100">
          {coverImage && (
            // The URL already points to a resized preview; proxying it through
            // Next Image would add a second image pipeline for a signed URL.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverImage.src}
              srcSet={coverImage.srcSet}
              sizes="264px"
              alt=""
              loading="lazy"
              decoding="async"
              className={twMerge(
                "h-full w-full object-cover",
                coverDisplay === "subdued" &&
                  "opacity-60 saturate-50 dark:opacity-50 dark:brightness-75",
              )}
            />
          )}
        </div>
      )}
      {isFullImageCover && (
        <>
          {coverImage && (
            // The URL already points to a resized preview; proxying it through
            // Next Image would add a second image pipeline for a signed URL.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverImage.src}
              srcSet={coverImage.srcSet}
              sizes="264px"
              alt=""
              loading="lazy"
              decoding="async"
              className={twMerge(
                "pointer-events-none absolute inset-0 h-full w-full object-cover",
                coverDisplay === "subdued" &&
                  "opacity-60 saturate-50 dark:opacity-50 dark:brightness-75",
              )}
            />
          )}
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/5"
            aria-hidden="true"
          />
        </>
      )}
      {ticketNumber && !isFullCover && (
        <span className="relative z-[1] mb-1 text-xs text-light-800 dark:text-dark-800">
          {ticketNumber}
        </span>
      )}
      <span
        className={twMerge(
          "relative z-[1] wrap-break-word",
          isFullCover && "text-base font-semibold",
          isFullImageCover && "text-white drop-shadow-sm",
        )}
        style={
          isFullColourCover
            ? coverDisplay === "subdued"
              ? undefined
              : { color: getContrastingTextColour(cover.colourCode) }
            : undefined
        }
      >
        {title}
      </span>
      {!isFullCover &&
      (labels.length ||
        members.length ||
        cardSummary.checklistItemCount > 0 ||
        cardSummary.hasDescription ||
        cardSummary.hasComments ||
        hasDueDate ||
        cardSummary.attachmentCount > 0) ? (
        <div className="mt-2 flex flex-col justify-end">
          <div className="space-x-0.5">
            {labels.map((label, index) => (
              <Badge
                key={index}
                value={label.name}
                iconLeft={<LabelIcon colourCode={label.colourCode} />}
              />
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between gap-1">
            <div className="flex items-center gap-2">
              {cardSummary.hasDescription && (
                <div className="flex items-center gap-1 text-light-800 dark:text-dark-800">
                  <HiBars3BottomLeft className="h-4 w-4" />
                </div>
              )}
              {dueDate && (
                <div
                  className={twMerge(
                    "flex items-center gap-1",
                    isOverdue
                      ? "text-red-600 dark:text-red-400"
                      : "text-light-800 dark:text-dark-800",
                  )}
                >
                  <HiOutlineClock className="h-4 w-4" />
                  <span className="text-[11px]">
                    {format(dueDate, showYear ? "do MMM yyyy" : "do MMM", {
                      locale: dateLocale,
                    })}
                  </span>
                </div>
              )}
              {cardSummary.hasComments && (
                <div className="flex items-center gap-1 text-light-800 dark:text-dark-800">
                  <HiChatBubbleLeft className="h-4 w-4" />
                </div>
              )}
              {cardSummary.attachmentCount > 0 && (
                <div className="flex items-center gap-1 text-light-800 dark:text-dark-800">
                  <HiOutlinePaperClip className="h-4 w-4" />
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-1">
              {cardSummary.checklistItemCount > 0 && (
                <div className="flex items-center gap-1 rounded-full border border-light-300 px-2 py-1 dark:border-dark-600">
                  <CircularProgress
                    progress={progress || 2}
                    size="sm"
                    className="shrink-0"
                  />
                  <span className="text-[10px] text-light-900 dark:text-dark-950">
                    {cardSummary.completedChecklistItemCount}/
                    {cardSummary.checklistItemCount}
                  </span>
                </div>
              )}
              {members.length > 0 && (
                <div className="isolate flex justify-end -space-x-1 overflow-hidden">
                  {members.map(({ publicId, user, email, status, icon }) => {
                    const avatarUrl = user?.image
                      ? getAvatarUrl(user.image)
                      : undefined;

                    return (
                      <Avatar
                        key={publicId}
                        name={user?.name ?? ""}
                        email={user?.email ?? email ?? ""}
                        imageUrl={avatarUrl}
                        icon={icon}
                        size="sm"
                        paused={status === "paused"}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default Card;
