import { useRouter } from "next/router";
import { useEffect } from "react";

import type { Permission } from "@kan/shared";

import { usePermissions } from "./usePermissions";

/**
 * Redirects to a fallback route when the current user lacks a required
 * permission in the active workspace. Waits until permissions have loaded so it
 * doesn't redirect during the initial fetch. Returns the loading/allowed state
 * so callers can gate rendering while the redirect settles.
 */
export function useRequirePermission(
  permission: Permission,
  fallback = "/boards",
): { isLoading: boolean; allowed: boolean } {
  const router = useRouter();
  const { isLoading, hasPermission } = usePermissions();
  const allowed = hasPermission(permission);

  useEffect(() => {
    if (!isLoading && !allowed) {
      void router.replace(fallback);
    }
  }, [isLoading, allowed, fallback, router]);

  return { isLoading, allowed };
}
