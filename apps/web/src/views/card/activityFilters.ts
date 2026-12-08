export const ACTIVITY_FILTERS = ["comments", "activity", "all"] as const;

export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number];

export const DEFAULT_ACTIVITY_FILTER: ActivityFilter = "all";

const COMMENT_ACTIVITY_TYPE = "card.updated.comment.added";

export const isCommentActivity = (activity: { type: string }) =>
  activity.type === COMMENT_ACTIVITY_TYPE;

export const matchesActivityFilter = (
  activity: { type: string },
  filter: ActivityFilter,
) => {
  if (filter === "comments") return isCommentActivity(activity);
  if (filter === "activity") return !isCommentActivity(activity);
  return true;
};

export const filterActivities = <T extends { type: string }>(
  activities: T[],
  filter: ActivityFilter,
): T[] =>
  filter === "all"
    ? activities
    : activities.filter((activity) => matchesActivityFilter(activity, filter));
