import type Feather from "@expo/vector-icons/Feather";

import type { ActivitiesResponseDtoOutputResultsItem } from "@kan/api-client/hooks";

import { formatDate } from "./ui";

export type Activity = ActivitiesResponseDtoOutputResultsItem;

// Plain text, or { strong } for the highlighted name, title or date.
export type ActivityPart = string | { strong: string };

const truncate = (value: string, max = 50) =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

const BASE: Record<string, string> = {
  "card.created": "created the card",
  "card.updated.title": "updated the title",
  "card.updated.description": "updated the description",
  "card.updated.list": "moved the card to another list",
  "card.updated.label.added": "added a label to the card",
  "card.updated.label.removed": "removed a label from the card",
  "card.updated.member.added": "added a member to the card",
  "card.updated.member.removed": "removed a member from the card",
  "card.updated.checklist.added": "added a checklist",
  "card.updated.checklist.renamed": "renamed a checklist",
  "card.updated.checklist.deleted": "deleted a checklist",
  "card.updated.checklist.item.added": "added a checklist item",
  "card.updated.checklist.item.updated": "updated a checklist item",
  "card.updated.checklist.item.completed": "completed a checklist item",
  "card.updated.checklist.item.uncompleted":
    "marked a checklist item as incomplete",
  "card.updated.checklist.item.deleted": "deleted a checklist item",
  "card.updated.attachment.added": "added an attachment",
  "card.updated.attachment.removed": "removed an attachment",
  "card.updated.dueDate.added": "set the due date",
  "card.updated.dueDate.updated": "updated the due date",
  "card.updated.dueDate.removed": "removed the due date",
  "card.updated.cover": "changed the card cover",
  "card.archived": "archived the card",
  "card.unarchived": "unarchived the card",
};

// Mirrors getActivityText in apps/web/src/views/card/components/ActivityList.tsx.
export function activityText(
  activity: Activity,
  currentUserId: string | undefined,
): ActivityPart[] | null {
  const base = BASE[activity.type];
  if (!base) return null;
  const s = (value: string) => ({ strong: truncate(value) });
  const { toTitle, fromTitle } = activity;
  const member = activity.member?.user;
  const memberName = member?.name ?? member?.email ?? "Member";
  const isSelf = !!member?.id && member.id === currentUserId;
  const label = activity.label?.name;
  const labels = activity.mergedLabels ?? [];
  const due = activity.toDueDate ? new Date(activity.toDueDate) : null;
  const attachment =
    activity.attachment?.originalFilename ?? activity.attachment?.filename;

  switch (activity.type) {
    case "card.updated.title":
      if (toTitle) return ["updated the title to ", s(toTitle)];
      break;
    case "card.updated.list":
      if (activity.fromList && activity.toList)
        return [
          "moved the card from ",
          s(activity.fromList.name),
          " to ",
          s(activity.toList.name),
        ];
      break;
    case "card.updated.member.added":
      return isSelf
        ? ["self-assigned the card"]
        : ["assigned ", s(memberName), " to the card"];
    case "card.updated.member.removed":
      return isSelf
        ? ["unassigned themselves from the card"]
        : ["unassigned ", s(memberName), " from the card"];
    case "card.updated.label.added":
      if (labels.length > 1)
        return [
          `added ${labels.length} labels: `,
          { strong: labels.join(", ") },
        ];
      if (label) return ["added label ", s(label)];
      break;
    case "card.updated.label.removed":
      if (labels.length > 1)
        return [
          `removed ${labels.length} labels: `,
          { strong: labels.join(", ") },
        ];
      if (label) return ["removed label ", s(label)];
      break;
    case "card.updated.checklist.added":
      if (toTitle) return ["added checklist ", s(toTitle)];
      break;
    case "card.updated.checklist.renamed":
      if (toTitle) return ["renamed checklist ", s(toTitle)];
      break;
    case "card.updated.checklist.deleted":
      if (fromTitle) return ["deleted checklist ", s(fromTitle)];
      break;
    case "card.updated.checklist.item.added":
      if (toTitle) return ["added checklist item ", s(toTitle)];
      break;
    case "card.updated.checklist.item.updated":
      if (toTitle) return ["renamed checklist item to ", s(toTitle)];
      break;
    case "card.updated.checklist.item.completed":
      if (toTitle) return ["completed checklist item ", s(toTitle)];
      break;
    case "card.updated.checklist.item.uncompleted":
      if (toTitle)
        return ["marked checklist item ", s(toTitle), " as incomplete"];
      break;
    case "card.updated.checklist.item.deleted":
      if (fromTitle) return ["deleted checklist item ", s(fromTitle)];
      break;
    case "card.updated.attachment.added": {
      const name = attachment ?? toTitle;
      if (name) return ["added an attachment ", s(name)];
      break;
    }
    case "card.updated.attachment.removed": {
      const name = attachment ?? fromTitle;
      if (name) return ["removed an attachment ", s(name)];
      break;
    }
    case "card.updated.dueDate.added":
    case "card.updated.dueDate.updated":
      if (due) return ["changed the due date to ", s(formatDate(due))];
      break;
  }
  return [base];
}

type Icon = keyof typeof Feather.glyphMap;

const ICONS: Record<string, Icon> = {
  "card.created": "plus",
  "card.updated.title": "edit-2",
  "card.updated.description": "edit-2",
  "card.updated.label.added": "tag",
  "card.updated.label.removed": "tag",
  "card.updated.member.added": "user-plus",
  "card.updated.member.removed": "user-minus",
  "card.updated.checklist.added": "plus",
  "card.updated.checklist.renamed": "edit-2",
  "card.updated.checklist.deleted": "trash-2",
  "card.updated.checklist.item.added": "plus",
  "card.updated.checklist.item.updated": "edit-2",
  "card.updated.checklist.item.completed": "check-circle",
  "card.updated.checklist.item.uncompleted": "check-circle",
  "card.updated.checklist.item.deleted": "trash-2",
  "card.updated.attachment.added": "paperclip",
  "card.updated.attachment.removed": "paperclip",
  "card.updated.dueDate.added": "clock",
  "card.updated.dueDate.updated": "clock",
  "card.updated.dueDate.removed": "clock",
  "card.updated.cover": "image",
  "card.archived": "archive",
  "card.unarchived": "archive",
};

export function activityIcon(activity: Activity): Icon | null {
  const from = activity.fromList?.index;
  const to = activity.toList?.index;
  if (activity.type === "card.updated.list" && from != null && to != null)
    return from > to ? "arrow-left" : "arrow-right";
  return ICONS[activity.type] ?? null;
}
