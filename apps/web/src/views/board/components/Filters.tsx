import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import {
  HiOutlineClock,
  HiOutlineSquare3Stack3D,
  HiOutlineTag,
  HiOutlineUserCircle,
} from "react-icons/hi2";
import { IoFilterOutline } from "react-icons/io5";

import type { BoardDetailDtoOutputWorkspaceMembersItemStatus } from "@kan/api-client/hooks";
import type {
  CardPriority,
  CardPriorityFilterValue,
} from "@kan/shared/constants";
import {
  CARD_PRIORITIES,
  CARD_PRIORITY_FILTER_VALUES,
  NO_PRIORITY_FILTER,
} from "@kan/shared/constants";

import Avatar from "~/components/Avatar";
import Button from "~/components/Button";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import LabelIcon from "~/components/LabelIcon";
import PriorityIcon, {
  getPriorityLabel,
  PriorityMenuIcon,
} from "~/components/PriorityIcon";
import {
  formatMemberDisplayName,
  formatToArray,
  getAvatarUrl,
} from "~/utils/helpers";
import { getBoardFilterMembers } from "../memberFilters";

interface Member {
  publicId: string;
  status: BoardDetailDtoOutputWorkspaceMembersItemStatus;
  user: {
    name: string | null;
    image: string | null;
    email: string;
  } | null;
}

interface Label {
  publicId: string;
  name: string;
  colourCode: string | null;
}

interface List {
  publicId: string;
  name: string;
}

/** The priorities in the URL's `priority` parameter, leaving out unknown values. */
export const getPriorityFilters = (
  query: string | string[] | undefined,
): CardPriorityFilterValue[] =>
  formatToArray(query).filter((value): value is CardPriorityFilterValue =>
    (CARD_PRIORITY_FILTER_VALUES as readonly string[]).includes(value),
  );

const Filters = ({
  position = "right",
  labels,
  members,
  assignedMemberPublicIds,
  lists,
  isLoading,
}: {
  position?: "left" | "right";
  labels: Label[];
  members: Member[];
  assignedMemberPublicIds?: ReadonlySet<string>;
  lists: List[];
  isLoading: boolean;
}) => {
  const router = useRouter();
  const { i18n } = useLingui();

  const clearFilters = async () => {
    try {
      await router.push({
        pathname: router.pathname,
        query: {
          ...router.query,
          members: [],
          labels: [],
          lists: [],
          dueDate: [],
          priority: [],
        },
      });
    } catch (error) {
      console.error(error);
    }
  };

  const formattedMembers = getBoardFilterMembers(
    members,
    assignedMemberPublicIds,
    i18n.locale,
  ).map((member) => ({
    key: member.publicId,
    value: `${formatMemberDisplayName(
      member.user?.name ?? null,
      member.user?.email ?? null,
    )}${member.status === "paused" ? ` (${t`Paused`})` : ""}`,
    selected: !!router.query.members?.includes(member.publicId),
    leftIcon: (
      <Avatar
        size="2xs"
        name={member.user?.name ?? ""}
        imageUrl={
          member.user?.image ? getAvatarUrl(member.user.image) : undefined
        }
        email={member.user?.email ?? ""}
        paused={member.status === "paused"}
      />
    ),
  }));

  const formattedLabels = labels.map((label) => ({
    key: label.publicId,
    value: label.name,
    selected: !!router.query.labels?.includes(label.publicId),
    leftIcon: <LabelIcon colourCode={label.colourCode} />,
  }));

  const formattedLists = lists.map((list) => ({
    key: list.publicId,
    value: list.name,
    selected: !!router.query.lists?.includes(list.publicId),
  }));

  const dueDateItems = [
    {
      key: "overdue",
      value: t`Overdue`,
      selected: !!router.query.dueDate?.includes("overdue"),
    },
    {
      key: "today",
      value: t`Due today`,
      selected: !!router.query.dueDate?.includes("today"),
    },
    {
      key: "tomorrow",
      value: t`Due tomorrow`,
      selected: !!router.query.dueDate?.includes("tomorrow"),
    },
    {
      key: "next-week",
      value: t`Due next week`,
      selected: !!router.query.dueDate?.includes("next-week"),
    },
    {
      key: "next-month",
      value: t`Due next month`,
      selected: !!router.query.dueDate?.includes("next-month"),
    },
    {
      key: "no-due-date",
      value: t`No dates`,
      selected: !!router.query.dueDate?.includes("no-due-date"),
    },
  ];

  const selectedPriorities = getPriorityFilters(router.query.priority);

  const priorityItems = [
    ...CARD_PRIORITIES.map((priority: CardPriority) => ({
      key: priority,
      value: getPriorityLabel(priority),
      selected: selectedPriorities.includes(priority),
      leftIcon: <PriorityIcon priority={priority} />,
    })),
    {
      key: NO_PRIORITY_FILTER,
      value: t`No priority`,
      selected: selectedPriorities.includes(NO_PRIORITY_FILTER),
    },
  ];

  const filterCounts = {
    members: formatToArray(router.query.members).length,
    labels: formatToArray(router.query.labels).length,
    lists: formatToArray(router.query.lists).length,
    dueDate: formatToArray(router.query.dueDate).length,
    priority: selectedPriorities.length,
  };

  const groups = [
    ...(formattedMembers.length
      ? [
          {
            key: "members",
            label: t`Members`,
            icon: <HiOutlineUserCircle size={16} />,
            items: formattedMembers,
            selectedCount: filterCounts.members,
          },
        ]
      : []),
    {
      key: "labels",
      label: t`Labels`,
      icon: <HiOutlineTag size={16} />,
      items: formattedLabels,
      selectedCount: filterCounts.labels,
    },
    ...(formattedLists.length
      ? [
          {
            key: "lists",
            label: t`Lists`,
            icon: <HiOutlineSquare3Stack3D size={16} />,
            items: formattedLists,
            selectedCount: filterCounts.lists,
          },
        ]
      : []),
    {
      key: "dueDate",
      label: t`Due date`,
      icon: <HiOutlineClock size={16} />,
      items: dueDateItems,
      selectedCount: filterCounts.dueDate,
    },
    {
      key: "priority",
      label: t`Priority`,
      icon: <PriorityMenuIcon size={16} />,
      items: priorityItems,
      selectedCount: filterCounts.priority,
    },
  ];

  const handleSelect = async (
    groupKey: string | null,
    item: { key: string },
  ) => {
    if (groupKey === null) return;
    const currentQuery = router.query[groupKey] ?? [];
    const formattedCurrentQuery = Array.isArray(currentQuery)
      ? currentQuery
      : [currentQuery];

    const updatedQuery = formattedCurrentQuery.includes(item.key)
      ? formattedCurrentQuery.filter((key) => key !== item.key)
      : [...formattedCurrentQuery, item.key];

    try {
      await router.push({
        pathname: router.pathname,
        query: { ...router.query, [groupKey]: updatedQuery },
      });
    } catch (error) {
      console.error(error);
    }
  };

  const numOfFilters = Object.values(filterCounts).reduce(
    (total, count) => total + count,
    0,
  );

  return (
    <div className="relative">
      <CheckboxDropdown
        groups={groups}
        handleSelect={handleSelect}
        position={position}
        onClear={numOfFilters > 0 ? clearFilters : undefined}
      >
        <Button variant="secondary" size="sm" disabled={isLoading}>
          <span className="flex items-center gap-2">
            <IoFilterOutline />
            <span className="hidden sm:inline">{t`Filter`}</span>
          </span>
        </Button>
        {numOfFilters > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-2.5 -right-2.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-light-100 bg-light-1000 text-[8px] leading-none font-bold text-light-600 dark:border-dark-50 dark:bg-dark-1000 dark:text-dark-600"
          >
            {numOfFilters}
          </span>
        )}
      </CheckboxDropdown>
    </div>
  );
};

export default Filters;
