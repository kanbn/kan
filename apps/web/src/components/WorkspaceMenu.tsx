import { useRouter } from "next/navigation";
import { Button, Menu, Transition } from "@headlessui/react";
import { t } from "@lingui/core/macro";
import { Fragment, useMemo, useRef, useState } from "react";
import { HiCheck, HiMagnifyingGlass, HiPlus } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { useHasAvailablePartnerSlot } from "@kan/api-client/hooks";
import { env } from "@kan/shared/env";

import {
  menuContentClass,
  menuIconClass,
  menuItemClass,
  menuSeparatorClass,
} from "~/components/menuStyles";
import { useKeyboardShortcut } from "~/providers/keyboard-shortcuts";
import { useModal } from "~/providers/modal";
import { useWorkspace } from "~/providers/workspace";
import CommandPallette from "./CommandPallette";
import { Tooltip } from "./Tooltip";

export default function WorkspaceMenu({
  isCollapsed = false,
}: {
  isCollapsed?: boolean;
}) {
  const { workspace, isLoading, availableWorkspaces, switchWorkspace } =
    useWorkspace();
  const { openModal } = useModal();
  const { data: hasPartnerSlot } = useHasAvailablePartnerSlot({
    query: { staleTime: 5 * 60_000, select: (res) => res.data },
  });
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const workspaceMenuRef = useRef<HTMLButtonElement>(null);

  const commandPaletteShortcut = useMemo(
    () => ({
      type: "PRESS" as const,
      stroke: {
        key: "k",
        modifiers: ["META"] as ("META" | "CONTROL" | "ALT" | "SHIFT")[],
      },
      action: () => setIsOpen(true),
      description: t`Open command menu`,
      group: "GENERAL" as const,
    }),
    [],
  );

  const { tooltipContent: commandPaletteShortcutTooltipContent } =
    useKeyboardShortcut(commandPaletteShortcut);

  const workspaceShortcut = useMemo(
    () => ({
      type: "SEQUENCE" as const,
      strokes: [{ key: "g" }, { key: "w" }],
      action: () => {
        const button = workspaceMenuRef.current;
        if (button && button.getAttribute("aria-expanded") !== "true") {
          button.click();
        }
      },
      description: t`Open workspace menu`,
      group: "NAVIGATION" as const,
    }),
    [],
  );

  useKeyboardShortcut(workspaceShortcut);

  return (
    <>
      <CommandPallette isOpen={isOpen} onClose={() => setIsOpen(false)} />
      <Menu as="div" className="relative inline-block w-full pb-3 text-left">
        <div>
          {isLoading ? (
            <div
              className={twMerge(
                "mb-1 flex h-[34px] items-center p-1.5",
                isCollapsed &&
                  "md:mb-1.5 md:h-9 md:w-9 md:justify-center md:p-0",
              )}
            >
              <div className="h-6 w-6 animate-pulse rounded-md bg-light-300 dark:bg-dark-300" />
              <div
                className={twMerge(
                  "ml-2 h-3 w-24 animate-pulse rounded bg-light-300 dark:bg-dark-300",
                  isCollapsed && "md:hidden",
                )}
              />
            </div>
          ) : (
            <div
              className={twMerge(
                "flex items-center justify-start gap-1",
                isCollapsed && "md:flex-col-reverse md:items-center",
              )}
            >
              <Menu.Button
                ref={workspaceMenuRef}
                className={twMerge(
                  "mb-1 flex h-[34px] min-w-0 flex-1 items-center justify-start rounded-md p-1.5 hover:bg-light-200 dark:hover:bg-dark-200",
                  isCollapsed &&
                    "md:mb-1.5 md:h-9 md:w-9 md:flex-none md:justify-center md:p-0",
                )}
                title={isCollapsed ? workspace.name : undefined}
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-indigo-700">
                  <span className="text-xs leading-none font-bold text-white">
                    {workspace.name.charAt(0).toUpperCase()}
                  </span>
                </span>
                <span
                  className={twMerge(
                    "ml-2 min-w-0 flex-1 truncate text-left text-sm font-bold text-neutral-900 dark:text-dark-1000",
                    isCollapsed && "md:hidden",
                  )}
                >
                  {workspace.name}
                </span>
                {workspace.plan === "pro" && (
                  <span
                    className={twMerge(
                      "ml-2 inline-flex items-center rounded-md bg-indigo-100 px-2 py-1 text-[10px] font-medium text-indigo-700",
                      isCollapsed && "md:hidden",
                    )}
                  >
                    Pro
                  </span>
                )}
              </Menu.Button>
              <Tooltip content={commandPaletteShortcutTooltipContent}>
                <Button
                  aria-label={t`Search`}
                  className={twMerge(
                    "mb-1 h-[34px] w-[34px] shrink-0 rounded-lg bg-light-200 p-2 hover:bg-light-300 focus:outline-hidden dark:bg-dark-200 dark:hover:bg-dark-300",
                    isCollapsed && "md:mb-2 md:h-9 md:w-9",
                  )}
                  onClick={() => setIsOpen(true)}
                >
                  <HiMagnifyingGlass className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Tooltip>
            </div>
          )}
        </div>

        <Transition
          as={Fragment}
          enter="transition ease-out duration-100"
          enterFrom="transform opacity-0 scale-95"
          enterTo="transform opacity-100 scale-100"
          leave="transition ease-in duration-75"
          leaveFrom="transform opacity-100 scale-100"
          leaveTo="transform opacity-0 scale-95"
        >
          <Menu.Items
            className={twMerge(
              menuContentClass,
              "absolute left-0 origin-top-left",
              isCollapsed ? "w-48" : "w-full",
            )}
          >
            {availableWorkspaces.map((availableWorkspace) => (
              <Menu.Item key={availableWorkspace.publicId}>
                <button
                  onClick={() => switchWorkspace(availableWorkspace)}
                  className={menuItemClass}
                >
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] bg-indigo-700 text-[10px] leading-none font-medium text-white">
                    {availableWorkspace.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="truncate">{availableWorkspace.name}</span>
                  {workspace.publicId === availableWorkspace.publicId && (
                    <HiCheck
                      className="ml-auto h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </Menu.Item>
            ))}
            <div className={menuSeparatorClass} />
            <Menu.Item>
              <button
                onClick={() => {
                  if (env("NEXT_PUBLIC_KAN_ENV") !== "cloud") {
                    openModal("NEW_WORKSPACE");
                  } else if (hasPartnerSlot) {
                    router.push(
                      `/onboarding/workspace?partner=1&returnUrl=${encodeURIComponent(window.location.pathname)}`,
                    );
                  } else {
                    router.push(
                      `/onboarding/select-plan?returnUrl=${encodeURIComponent(window.location.pathname)}`,
                    );
                  }
                }}
                className={menuItemClass}
              >
                <HiPlus className={menuIconClass} />
                {t`Create workspace`}
              </button>
            </Menu.Item>
          </Menu.Items>
        </Transition>
      </Menu>
    </>
  );
}
