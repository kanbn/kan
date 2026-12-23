import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useState } from "react";
import {
  HiOutlineClock,
  HiOutlineSquare3Stack3D,
  HiOutlineTableCells,
  HiOutlineTag,
  HiOutlineUserCircle,
} from "react-icons/hi2";
import { IoFilterOutline } from "react-icons/io5";

import type {
  BoardDetailDtoOutput,
  BoardDetailDtoOutputWorkspaceMembersItemStatus,
} from "@kan/api-client/hooks";

import type { ScalarCustomFieldFilter } from "./custom-fields/custom-field-filters";
import Avatar from "~/components/Avatar";
import Button from "~/components/Button";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import LabelIcon from "~/components/LabelIcon";
import {
  formatMemberDisplayName,
  formatToArray,
  getAvatarUrl,
} from "~/utils/helpers";
import { getBoardFilterMembers } from "../memberFilters";
import CustomFieldFilterPanel from "./custom-fields/custom-field-filter-panel";
import {
  countCustomFieldFilters,
  decodeScalarFilter,
  encodeCheckboxFilter,
  encodeScalarFilter,
  encodeSelectFilter,
  replaceCustomFieldFilter,
} from "./custom-fields/custom-field-filters";

interface Member {
  publicId: string;
  status: BoardDetailDtoOutputWorkspaceMembersItemStatus;
  user: {
    name: string | null;
    image: string | null;
    email?: string;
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

type CustomFieldDefinition = BoardDetailDtoOutput["customFields"][number];

const Filters = ({
  position = "right",
  labels,
  members,
  assignedMemberPublicIds,
  lists,
  customFields = [],
  isLoading,
}: {
  position?: "left" | "right";
  labels: Label[];
  members: Member[];
  assignedMemberPublicIds?: ReadonlySet<string>;
  lists: List[];
  customFields?: CustomFieldDefinition[];
  isLoading: boolean;
}) => {
  const router = useRouter();
  const { i18n } = useLingui();
  const [activeScalarFieldPublicId, setActiveScalarFieldPublicId] = useState<
    string | null
  >(null);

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
          customFields: [],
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

  const filterCounts = {
    members: formatToArray(router.query.members).length,
    labels: formatToArray(router.query.labels).length,
    lists: formatToArray(router.query.lists).length,
    dueDate: formatToArray(router.query.dueDate).length,
  };

  const selectedCustomFieldFilters = formatToArray(router.query.customFields);
  const summarizeScalarFilter = (filter: ScalarCustomFieldFilter | null) => {
    if (!filter) return t`Set filter`;
    if (filter.type === "text") {
      const value =
        filter.contains.length > 24
          ? `${filter.contains.slice(0, 24)}…`
          : filter.contains;
      return `${t`Contains`}: ${value}`;
    }
    if (filter.type === "number")
      return filter.operator === "equals"
        ? `${t`Equals`}: ${filter.value}`
        : `${filter.min ?? "…"} – ${filter.max ?? "…"}`;
    const formatDate = (value?: string) =>
      value ? new Date(value).toLocaleDateString() : "…";
    return filter.operator === "range"
      ? `${formatDate(filter.from)} – ${formatDate(filter.to)}`
      : `${filter.operator === "before" ? t`Before` : t`After`}: ${formatDate(
          filter.value,
        )}`;
  };
  const customFieldGroups = customFields.flatMap((field) => {
    if (field.type === "select") {
      const items = field.options.map((option) => {
        const key = encodeSelectFilter(field.publicId, option.publicId);
        return {
          key,
          value: option.isArchived
            ? `${option.name} (${t`Archived`})`
            : option.name,
          selected: selectedCustomFieldFilters.includes(key),
          leftIcon: (
            <span
              className={`h-2.5 w-2.5 rounded-full border border-black/10 ${
                option.isArchived ? "opacity-50" : ""
              }`}
              style={{ backgroundColor: option.colourCode ?? "transparent" }}
            />
          ),
        };
      });

      return items.length > 0
        ? [
            {
              key: `customField:${field.publicId}`,
              label: field.name,
              icon: <HiOutlineTableCells size={16} />,
              items,
              selectedCount: items.filter((item) => item.selected).length,
            },
          ]
        : [];
    }

    if (field.type === "checkbox") {
      const items = [
        { key: "checked" as const, value: t`Checked` },
        { key: "unchecked" as const, value: t`Unchecked or not set` },
      ].map((item) => {
        const key = encodeCheckboxFilter(field.publicId, item.key);
        return {
          key,
          value: item.value,
          selected: selectedCustomFieldFilters.includes(key),
        };
      });

      return [
        {
          key: `customField:${field.publicId}`,
          label: field.name,
          icon: <HiOutlineTableCells size={16} />,
          items,
          selectedCount: items.filter((item) => item.selected).length,
        },
      ];
    }

    const filter = decodeScalarFilter(
      field.publicId,
      selectedCustomFieldFilters,
    );
    return [
      {
        key: `customFieldScalar:${field.publicId}`,
        label: field.name,
        icon: <HiOutlineTableCells size={16} />,
        items: [
          {
            key: `editCustomFieldScalar:${field.publicId}`,
            value: summarizeScalarFilter(filter),
          },
        ],
        selectedCount: filter ? 1 : 0,
      },
    ];
  });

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
    ...(customFieldGroups.length > 0
      ? [
          {
            key: "customFields",
            label: t`Custom fields`,
            icon: <HiOutlineTableCells size={16} />,
            groups: customFieldGroups,
            selectedCount: countCustomFieldFilters(selectedCustomFieldFilters),
          },
        ]
      : []),
  ];

  const handleSelect = async (
    groupKey: string | null,
    item: { key: string },
  ) => {
    if (groupKey === null) return;
    if (groupKey.startsWith("customFieldScalar:")) {
      setActiveScalarFieldPublicId(groupKey.split(":")[1] ?? null);
      return;
    }
    const queryKey = groupKey.startsWith("customField:")
      ? "customFields"
      : groupKey;
    const currentQuery = router.query[queryKey] ?? [];
    const formattedCurrentQuery = Array.isArray(currentQuery)
      ? currentQuery
      : [currentQuery];

    const updatedQuery = formattedCurrentQuery.includes(item.key)
      ? formattedCurrentQuery.filter((key) => key !== item.key)
      : [...formattedCurrentQuery, item.key];

    try {
      await router.push({
        pathname: router.pathname,
        query: { ...router.query, [queryKey]: updatedQuery },
      });
    } catch (error) {
      console.error(error);
    }
  };

  const updateScalarFilter = async (
    fieldPublicId: string,
    replacement: string[],
  ) => {
    await router.push({
      pathname: router.pathname,
      query: {
        ...router.query,
        customFields: replaceCustomFieldFilter(
          selectedCustomFieldFilters,
          fieldPublicId,
          replacement,
        ),
      },
    });
  };

  const numOfFilters =
    Object.values(filterCounts).reduce((total, count) => total + count, 0) +
    countCustomFieldFilters(selectedCustomFieldFilters);

  const activeScalarField = customFields.find(
    (field) =>
      field.publicId === activeScalarFieldPublicId &&
      (field.type === "text" ||
        field.type === "number" ||
        field.type === "date"),
  ) as
    | {
        publicId: string;
        name: string;
        type: "text" | "number" | "date";
      }
    | undefined;

  return (
    <div className="relative">
      <CheckboxDropdown
        groups={groups}
        handleSelect={handleSelect}
        position={position}
        onClear={numOfFilters > 0 ? clearFilters : undefined}
        disabled={isLoading}
        ariaLabel={t`Filter`}
        trigger={
          <Button variant="secondary" size="sm">
            <span className="flex items-center gap-2">
              <IoFilterOutline />
              <span className="hidden sm:inline">{t`Filter`}</span>
            </span>
          </Button>
        }
      />
      {numOfFilters > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2.5 -right-2.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-light-100 bg-light-1000 text-[8px] leading-none font-bold text-light-600 dark:border-dark-50 dark:bg-dark-1000 dark:text-dark-600"
        >
          {numOfFilters}
        </span>
      )}
      {activeScalarField && (
        <CustomFieldFilterPanel
          key={`${activeScalarField.publicId}:${selectedCustomFieldFilters.join(
            ",",
          )}`}
          field={activeScalarField}
          initialFilter={decodeScalarFilter(
            activeScalarField.publicId,
            selectedCustomFieldFilters,
          )}
          onApply={(filter) =>
            updateScalarFilter(
              activeScalarField.publicId,
              encodeScalarFilter(activeScalarField.publicId, filter),
            )
          }
          onClear={() => updateScalarFilter(activeScalarField.publicId, [])}
          onClose={() => setActiveScalarFieldPublicId(null)}
        />
      )}
    </div>
  );
};

export default Filters;
