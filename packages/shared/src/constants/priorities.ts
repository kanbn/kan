// Display order: most urgent first. A card without a priority has `null`.
export const CARD_PRIORITIES = ["urgent", "high", "medium", "low"] as const;

export type CardPriority = (typeof CARD_PRIORITIES)[number];

// Filter value that matches cards without a priority.
export const NO_PRIORITY_FILTER = "none" as const;

export const CARD_PRIORITY_FILTER_VALUES = [
  ...CARD_PRIORITIES,
  NO_PRIORITY_FILTER,
] as const;

export type CardPriorityFilterValue =
  (typeof CARD_PRIORITY_FILTER_VALUES)[number];
