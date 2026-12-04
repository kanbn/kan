import { t } from "@lingui/core/macro";
import { twMerge } from "tailwind-merge";

import type { CardPriority } from "@kan/shared/constants";

const COLOURS: Record<CardPriority, string> = {
  urgent: "text-red-600 dark:text-red-400",
  high: "text-orange-600 dark:text-orange-400",
  medium: "text-amber-500 dark:text-amber-400",
  low: "text-sky-600 dark:text-sky-400",
};

// How many of the three bars are filled. Urgent has its own mark.
const FILLED_BARS: Record<Exclude<CardPriority, "urgent">, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

// Three rising bars, bottom-aligned, in a 16×16 box.
const BARS = [
  { x: 1.5, y: 9, height: 5.5 },
  { x: 6.5, y: 5.5, height: 9 },
  { x: 11.5, y: 1.5, height: 13 },
];

/** The priority's name, in the user's language. */
export const getPriorityLabel = (priority: CardPriority) => {
  switch (priority) {
    case "urgent":
      return t`Urgent`;
    case "high":
      return t`High`;
    case "medium":
      return t`Medium`;
    case "low":
      return t`Low`;
  }
};

/**
 * The priority's mark in its colour: one to three filled bars for low to
 * high, so the level reads without the colour, and a square with "!" for
 * urgent. Decorative unless `labelled` is set.
 */
const PriorityIcon = ({
  priority,
  className,
  labelled = false,
}: {
  priority: CardPriority;
  className?: string;
  /** Names the priority for screen readers, for when no text sits beside it. */
  labelled?: boolean;
}) => (
  <svg
    viewBox="0 0 16 16"
    fill="currentColor"
    data-priority={priority}
    className={twMerge("h-4 w-4 shrink-0", COLOURS[priority], className)}
    {...(labelled
      ? { role: "img", "aria-label": getPriorityLabel(priority) }
      : { "aria-hidden": true })}
  >
    {priority === "urgent" ? (
      <>
        <rect x="1" y="1" width="14" height="14" rx="3.5" />
        <rect x="7" y="3.75" width="2" height="5.5" rx="1" fill="white" />
        <circle cx="8" cy="11.75" r="1.1" fill="white" />
      </>
    ) : (
      BARS.map((bar, index) => (
        <rect
          key={bar.x}
          x={bar.x}
          y={bar.y}
          width="3"
          height={bar.height}
          rx="1"
          opacity={index < FILLED_BARS[priority] ? 1 : 0.25}
        />
      ))
    )}
  </svg>
);

/** The bars alone, in the text colour: the icon for "Priority" in menus. */
export const PriorityMenuIcon = ({
  className,
  size = "1em",
}: {
  className?: string;
  size?: number | string;
}) => (
  <svg
    viewBox="0 0 16 16"
    fill="currentColor"
    width={size}
    height={size}
    className={className}
    aria-hidden
  >
    {BARS.map((bar) => (
      <rect
        key={bar.x}
        x={bar.x}
        y={bar.y}
        width="3"
        height={bar.height}
        rx="1"
      />
    ))}
  </svg>
);

export default PriorityIcon;
