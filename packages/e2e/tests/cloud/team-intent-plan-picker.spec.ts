import { expect, test } from "@playwright/test";

import { AuthPage } from "../support/pages/auth-page";
import { createTestUser } from "../support/test-user";

test(
  "a user with no workspace who opens billing (e.g. from a Try Team email) gets Team preselected",
  { tag: "@cloud" },
  async ({ page }) => {
    const user = createTestUser();
    const auth = new AuthPage(page);

    await auth.signUp(user);
    await page.waitForURL(/\/onboarding\/select-plan/);
    await expect(page.getByRole("button", { name: /^Solo/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await page.goto("/settings/billing");

    await page.waitForURL(
      /\/onboarding\/select-plan\?returnUrl=%2Fsettings%2Fbilling/,
    );
    await expect(page.getByRole("button", { name: /^Team/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("button", { name: /^Solo/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  },
);
