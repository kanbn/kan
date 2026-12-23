import { t } from "@lingui/core/macro";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useEffect, useRef, useState } from "react";
import {
  HiChevronLeft,
  HiChevronRight,
  HiEllipsisHorizontal,
  HiMiniPlus,
  HiMiniXMark,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import Checkbox from "~/components/Checkbox";
import {
  menuContentClass,
  menuIconClass,
  menuIconSlotClass,
  menuItemClass,
  menuSeparatorClass,
} from "~/components/menuStyles";

interface Item {
  key: string;
  value: string;
  selected?: boolean;
  leftIcon?: React.ReactNode;
}

interface Group {
  key: string;
  label: string;
  icon: React.ReactNode;
  items?: Item[];
  groups?: Group[];
  selectedCount?: number;
}

interface CheckboxDropdownProps {
  children?: React.ReactNode;
  trigger?: React.ReactElement;
  items?: Item[];
  groups?: Group[];
  createNewItemLabel?: string;
  position?: "left" | "right";
  handleSelect: (
    groupKey: string | null,
    item: { key: string; value: string },
  ) => void;
  handleEdit?: (key: string) => void;
  handleCreate?: () => void;
  asChild?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  onClear?: () => void;
}

const contentClass = twMerge(
  menuContentClass,
  "max-h-[min(350px,var(--radix-popper-available-height))]",
);

export default function CheckboxDropdown({
  children,
  trigger,
  items,
  groups,
  createNewItemLabel,
  position = "left",
  handleSelect,
  handleEdit,
  handleCreate,
  asChild = true,
  disabled = false,
  ariaLabel,
  onClear,
}: CheckboxDropdownProps) {
  const [open, setOpen] = useState(false);
  const [groupPath, setGroupPath] = useState<string[]>([]);
  const contentRef = useRef<HTMLDivElement>(null);

  // Switching panels unmounts the focused item, so hand focus back to the menu.
  useEffect(() => contentRef.current?.focus(), [groupPath]);

  const renderItems = (items: Item[], groupKey: string | null) => (
    <>
      {items.map((item) =>
        item.selected === undefined ? (
          <DropdownMenu.Item
            key={item.key}
            className={menuItemClass}
            onSelect={() => handleSelect(groupKey, item)}
          >
            {item.leftIcon}
            <span className="truncate">{item.value}</span>
          </DropdownMenu.Item>
        ) : (
          <div key={item.key} className="group/item relative">
            <DropdownMenu.CheckboxItem
              checked={item.selected}
              // Stays open, to tick several.
              onSelect={(e) => {
                e.preventDefault();
                handleSelect(groupKey, { key: item.key, value: item.value });
              }}
              className={twMerge(menuItemClass, handleEdit && "pr-8")}
            >
              <span className="pointer-events-none flex">
                <Checkbox
                  checked={item.selected}
                  readOnly
                  tabIndex={-1}
                  aria-hidden
                />
              </span>
              {item.leftIcon}
              <span className="truncate">{item.value}</span>
            </DropdownMenu.CheckboxItem>
            {handleEdit && (
              <button
                type="button"
                aria-label={t`Edit ${item.value}`}
                className="absolute top-1/2 right-1.5 -translate-y-1/2 opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                  handleEdit(item.key);
                }}
              >
                <HiEllipsisHorizontal className="h-4 w-4 text-light-900 dark:text-dark-900" />
              </button>
            )}
          </div>
        ),
      )}
      {!items.length && !handleCreate && (
        <div className="px-2.5 py-1.5 text-xs text-light-900 dark:text-dark-900">
          {t`No items`}
        </div>
      )}
      {handleCreate && (
        <DropdownMenu.Item className={menuItemClass} onSelect={handleCreate}>
          <HiMiniPlus className={menuIconClass} />
          {createNewItemLabel ?? t`Create new`}
        </DropdownMenu.Item>
      )}
    </>
  );

  const selectedCount = (count?: number) =>
    count ? (
      <span className="min-w-5 rounded-full bg-light-300 px-1.5 py-0.5 text-center text-[10px] leading-4 font-semibold dark:bg-dark-400">
        {count}
      </span>
    ) : null;

  const activeGroup = groupPath.reduce<Group | undefined>(
    (parent, key, index) =>
      (index === 0 ? groups : parent?.groups)?.find(
        (group) => group.key === key,
      ),
    undefined,
  );
  const renderGroups = (groups?: Group[]) =>
    groups?.map((group) => (
      <DropdownMenu.Item
        key={group.key}
        className={menuItemClass}
        onSelect={(event) => {
          event.preventDefault();
          setGroupPath((path) =>
            activeGroup ? [...path, group.key] : [group.key],
          );
        }}
      >
        <span className={menuIconSlotClass}>{group.icon}</span>
        <span>{group.label}</span>
        <span className="ml-auto flex items-center gap-2">
          {selectedCount(group.selectedCount)}
          <HiChevronRight className="h-3 w-3 text-light-900 dark:text-dark-900" />
        </span>
      </DropdownMenu.Item>
    ));

  return (
    // The menu renders in place, so this wrapper keeps it out of the parent's layout.
    <div className="flex w-full flex-wrap items-center">
      <DropdownMenu.Root
        modal={false}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setGroupPath([]);
        }}
      >
        <DropdownMenu.Trigger
          asChild={trigger ? true : asChild}
          disabled={disabled}
          aria-label={ariaLabel}
          className={
            trigger
              ? undefined
              : "h-full w-full cursor-pointer text-left focus-visible:outline-hidden data-disabled:cursor-not-allowed"
          }
        >
          {trigger ??
            (asChild ? (
              <div tabIndex={disabled ? -1 : 0}>{children}</div>
            ) : (
              children
            ))}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          ref={contentRef}
          align={position === "left" ? "start" : "end"}
          sideOffset={4}
          collisionPadding={8}
          className={contentClass}
          // Rendered in place, so a click must not follow a link it sits in.
          onClick={(e) => e.preventDefault()}
          onKeyDown={(e) => e.stopPropagation()}
          onEscapeKeyDown={(e) => e.stopPropagation()}
        >
          {activeGroup ? (
            <>
              <DropdownMenu.Item
                aria-label={t`Back`}
                className={twMerge(menuItemClass, "font-semibold")}
                onSelect={(e) => {
                  e.preventDefault();
                  setGroupPath((path) => path.slice(0, -1));
                }}
              >
                <HiChevronLeft className={menuIconClass} />
                <span>{activeGroup.label}</span>
                <span className="ml-auto">
                  {selectedCount(activeGroup.selectedCount)}
                </span>
              </DropdownMenu.Item>
              <DropdownMenu.Separator className={menuSeparatorClass} />
              {activeGroup.items &&
                renderItems(activeGroup.items, activeGroup.key)}
              {renderGroups(activeGroup.groups)}
            </>
          ) : (
            <>
              {items && renderItems(items, null)}
              {renderGroups(groups)}
            </>
          )}
          {onClear && (
            <>
              <DropdownMenu.Separator className={menuSeparatorClass} />
              <DropdownMenu.Item className={menuItemClass} onSelect={onClear}>
                <HiMiniXMark className={menuIconClass} />
                {t`Clear filters`}
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  );
}
