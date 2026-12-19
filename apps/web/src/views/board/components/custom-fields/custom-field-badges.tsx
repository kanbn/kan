import type { Locale } from "date-fns";
import { t } from "@lingui/core/macro";
import { format } from "date-fns";
import { HiCheck } from "react-icons/hi2";

import type { BoardDetailDtoOutput } from "@kan/api-client/hooks";

import { useLocalisation } from "~/hooks/useLocalisation";

type Board = BoardDetailDtoOutput;
type Definition = Board["customFields"][number];
type Value =
  Board["lists"][number]["cards"][number]["customFieldValues"][number];

const getDisplayValue = (
  definition: Definition,
  value: Value,
  dateLocale: Locale,
) => {
  switch (definition.type) {
    case "text":
      return value.textValue;
    case "number":
      return value.numberValue;
    case "date":
      return value.dateValue
        ? format(new Date(value.dateValue), "PP", { locale: dateLocale })
        : null;
    case "checkbox":
      return null;
    case "select":
      return value.optionName;
  }
};

export function CustomFieldBadges({
  definitions,
  values,
}: {
  definitions: Definition[];
  values: Value[];
}) {
  const { dateLocale } = useLocalisation();
  const valuesByFieldId = new Map(
    values.map((value) => [value.fieldPublicId, value]),
  );
  const visibleValues = definitions.flatMap((definition) => {
    const value = valuesByFieldId.get(definition.publicId);
    if (!definition.showOnCard) return [];
    if (definition.type === "checkbox" && value?.checkboxValue !== true)
      return definition.showEmptyOnCard
        ? [{ definition, value: undefined }]
        : [];
    return value || definition.showEmptyOnCard ? [{ definition, value }] : [];
  });

  if (visibleValues.length === 0) return null;

  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {visibleValues.map(({ definition, value }) => (
        <div
          key={definition.publicId}
          className="flex max-w-full min-w-0 items-center gap-1.5 rounded bg-light-200 px-2 py-1 text-[11px] dark:bg-dark-400"
        >
          {definition.type === "checkbox" && value?.checkboxValue === true ? (
            <>
              <HiCheck
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-blue-600"
              />
              <span className="truncate text-light-1000 dark:text-dark-1000">
                {definition.name}
              </span>
              <span className="sr-only">{t`Checked`}</span>
            </>
          ) : (
            <>
              <span className="shrink-0 text-light-800 dark:text-dark-800">
                {definition.name}:
              </span>
              {definition.type === "select" && value && (
                <span
                  className="h-2 w-2 shrink-0 rounded-full border border-black/10"
                  style={{
                    backgroundColor: value.optionColourCode ?? "transparent",
                  }}
                />
              )}
              <span className="truncate text-light-1000 dark:text-dark-1000">
                {value ? getDisplayValue(definition, value, dateLocale) : "–"}
                {value?.optionArchivedAt ? ` (${t`Archived`})` : null}
              </span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
