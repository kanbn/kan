import { Tab, TabGroup, TabList } from "@headlessui/react";
import { t } from "@lingui/core/macro";

import type { ActivityFilter } from "../activityFilters";
import { ACTIVITY_FILTERS } from "../activityFilters";

export const ActivityFilterTabs = ({
  filter,
  onChange,
}: {
  filter: ActivityFilter;
  onChange: (filter: ActivityFilter) => void;
}) => {
  const labels: Record<ActivityFilter, string> = {
    comments: t`Comments`,
    activity: t`Activity`,
    all: t`All`,
  };

  return (
    <TabGroup
      selectedIndex={ACTIVITY_FILTERS.indexOf(filter)}
      onChange={(index) => {
        const next = ACTIVITY_FILTERS[index];
        if (next) onChange(next);
      }}
    >
      <TabList
        aria-label={t`Filter activity`}
        className="flex items-center space-x-1"
      >
        {ACTIVITY_FILTERS.map((key) => (
          <Tab
            key={key}
            className="rounded px-2 py-1 text-sm font-medium text-light-900 transition-colors hover:bg-light-200 hover:text-light-1000 focus:outline-hidden data-focus:ring-2 data-focus:ring-light-400 data-selected:bg-light-200 data-selected:text-light-1000 dark:text-dark-800 dark:hover:bg-dark-200 dark:hover:text-dark-1000 dark:data-focus:ring-dark-500 dark:data-selected:bg-dark-200 dark:data-selected:text-dark-1000"
          >
            {labels[key]}
          </Tab>
        ))}
      </TabList>
    </TabGroup>
  );
};
