import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, Transition } from "@headlessui/react";
import { t } from "@lingui/core/macro";
import { useTheme } from "next-themes";
import posthog from "posthog-js";
import { Fragment } from "react";
import { HiCheck } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { authClient } from "@kan/auth/client";

import {
  menuContentClass,
  menuItemClass,
  menuSeparatorClass,
} from "~/components/menuStyles";
import { env } from "~/env";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { useKeyboardShortcuts } from "~/providers/keyboard-shortcuts";
import { useModal } from "~/providers/modal";
import { getAvatarUrl, isHttpUrl } from "~/utils/helpers";

interface UserMenuProps {
  imageUrl: string | undefined;
  displayName: string | undefined;
  email: string;
  isLoading: boolean;
  isCollapsed?: boolean;
  onCloseSideNav?: () => void;
}

export default function UserMenu({
  imageUrl,
  email,
  displayName,
  isLoading,
  isCollapsed = false,
  onCloseSideNav,
}: UserMenuProps) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { openModal } = useModal();
  const { openLegend } = useKeyboardShortcuts();
  const isMobile = useIsMobile();

  const handleLogout = async () => {
    if (onCloseSideNav && isMobile) {
      onCloseSideNav();
    }
    await authClient.signOut();
    if (posthog.__loaded) posthog.reset();
    router.push("/login");
  };

  const handleLinkClick = () => {
    if (onCloseSideNav && isMobile) {
      onCloseSideNav();
    }
  };

  const handleModalOpen = (modalType: string) => {
    if (onCloseSideNav && isMobile) {
      onCloseSideNav();
    }
    openModal(modalType);
  };

  const avatarUrl = imageUrl ? getAvatarUrl(imageUrl) : null;

  const themes = [
    { value: "system", label: t`System` },
    { value: "dark", label: t`Dark` },
    { value: "light", label: t`Light` },
  ];

  return (
    <Menu as="div" className="relative inline-block w-full text-left">
      <div>
        {isLoading ? (
          <div className="flex items-center p-1.5">
            <div className="h-6 w-6 shrink-0 animate-pulse rounded-full bg-light-300 dark:bg-dark-300" />
            <div
              className={twMerge(
                "mx-2 h-3 w-24 animate-pulse rounded bg-light-300 dark:bg-dark-300",
                isCollapsed && "md:hidden",
              )}
            />
          </div>
        ) : (
          <Menu.Button
            className="flex w-full items-center rounded-md p-1.5 text-neutral-900 hover:bg-light-200 dark:text-dark-900 dark:hover:bg-dark-200 dark:hover:text-dark-1000"
            title={isCollapsed ? displayName || email : undefined}
          >
            {avatarUrl ? (
              <Image
                src={avatarUrl}
                className="rounded-full bg-gray-50"
                width={24}
                height={24}
                alt=""
                unoptimized={isHttpUrl(avatarUrl)}
              />
            ) : (
              <span className="inline-block h-6 w-6 overflow-hidden rounded-full bg-light-400 dark:bg-dark-400">
                <svg
                  className="h-full w-full text-dark-700"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M24 20.993V24H0v-2.996A14.977 14.977 0 0112.004 15c4.904 0 9.26 2.354 11.996 5.993zM16.002 8.999a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </span>
            )}
            <span
              className={twMerge(
                "mx-2 truncate text-sm",
                isCollapsed && "md:hidden",
              )}
            >
              {displayName || email}
            </span>
          </Menu.Button>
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
            "absolute bottom-[40px] left-0 mt-2 origin-top-left",
            isCollapsed ? "w-48" : "w-full",
          )}
        >
          <div className="px-2.5 py-1.5 text-xs text-light-900 dark:text-dark-900">
            {t`Theme`}
          </div>
          {themes.map(({ value, label }) => (
            <Menu.Item key={value}>
              <button onClick={() => setTheme(value)} className={menuItemClass}>
                {label}
                {theme === value && (
                  <HiCheck className="ml-auto h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </Menu.Item>
          ))}
          <div className={menuSeparatorClass} />
          <Menu.Item>
            <button
              onClick={() => {
                if (onCloseSideNav && isMobile) {
                  onCloseSideNav();
                }
                openLegend();
              }}
              className={menuItemClass}
            >
              {t`Shortcuts`}
            </button>
          </Menu.Item>
          <Menu.Item>
            <Link
              href="mailto:support@kan.bn"
              target="_blank"
              rel="noreferrer"
              onClick={handleLinkClick}
              className={menuItemClass}
            >
              {t`Support`}
            </Link>
          </Menu.Item>
          <Menu.Item>
            <button
              onClick={() => handleModalOpen("WHATS_NEW")}
              className={menuItemClass}
            >
              {t`Changelog`}
            </button>
          </Menu.Item>
          <Menu.Item>
            <Link
              href="https://docs.kan.bn"
              target="_blank"
              rel="noreferrer"
              onClick={handleLinkClick}
              className={menuItemClass}
            >
              {t`Documentation`}
            </Link>
          </Menu.Item>
          <Menu.Item>
            <button
              onClick={() => handleModalOpen("NEW_FEEDBACK")}
              className={menuItemClass}
            >
              {t`Feedback`}
            </button>
          </Menu.Item>
          <div className={menuSeparatorClass} />
          <Menu.Item>
            <button onClick={handleLogout} className={menuItemClass}>
              {t`Logout`}
            </button>
          </Menu.Item>
          {env.NEXT_PUBLIC_APP_VERSION && (
            <>
              <div className={menuSeparatorClass} />
              <Menu.Item>
                <Link
                  href={
                    env.NEXT_PUBLIC_APP_VERSION.includes("+")
                      ? `https://github.com/kanbn/kan/commit/${env.NEXT_PUBLIC_APP_VERSION.split("+")[1]}`
                      : `https://github.com/kanbn/kan/releases/tag/v${env.NEXT_PUBLIC_APP_VERSION}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  onClick={handleLinkClick}
                  className={twMerge(
                    menuItemClass,
                    "justify-center text-light-900 dark:text-dark-900",
                  )}
                >
                  Version: {env.NEXT_PUBLIC_APP_VERSION}
                </Link>
              </Menu.Item>
            </>
          )}
        </Menu.Items>
      </Transition>
    </Menu>
  );
}
