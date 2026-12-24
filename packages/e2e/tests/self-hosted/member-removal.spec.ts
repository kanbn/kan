import type { Browser, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { apiBaseURL } from "../support/api-base-url";
import { AuthPage } from "../support/pages/auth-page";
import { DashboardPage } from "../support/pages/dashboard-page";
import { MembersPage } from "../support/pages/members-page";
import { SelfHostedOnboardingPage } from "../support/pages/self-hosted-onboarding-page";
import { createTestUser } from "../support/test-user";

async function inviteSecondMember(ownerPage: Page, browser: Browser) {
  const members = new MembersPage(ownerPage);
  await members.open();
  const inviteLink = await members.createInviteLink();

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  const memberUser = createTestUser();
  await new AuthPage(memberPage).signUp(memberUser);
  await new SelfHostedOnboardingPage(memberPage).createFirstWorkspace(
    "Member's Own Workspace",
  );
  await memberPage.goto(inviteLink);
  await memberPage.waitForURL(/\/boards\?workspacePublicId=/, {
    timeout: 20_000,
  });

  return { memberUser, memberContext, memberPage };
}

test(
  "an admin can remove a member from the workspace",
  { tag: "@self-hosted" },
  async ({ page, browser }) => {
    const owner = createTestUser();
    const auth = new AuthPage(page);
    const onboarding = new SelfHostedOnboardingPage(page);
    const dashboard = new DashboardPage(page);
    const members = new MembersPage(page);

    await auth.signUp(owner);
    await onboarding.createFirstWorkspace("E2E Test Workspace");
    await dashboard.expectSignedInAs(owner);

    const workspacePublicId = await page.evaluate(() =>
      localStorage.getItem("workspacePublicId"),
    );
    const boardsUrl = `${apiBaseURL}/v1/workspaces/${workspacePublicId}/boards`;

    const { memberUser, memberContext, memberPage } = await inviteSecondMember(
      page,
      browser,
    );
    expect((await memberPage.request.get(boardsUrl)).status()).toBe(200);

    await page.reload();
    await members.open();
    await members.removeMember(memberUser.email);

    await expect(
      page.getByRole("row", { name: new RegExp(memberUser.email) }),
    ).toHaveCount(0);

    expect((await memberPage.request.get(boardsUrl)).status()).toBe(403);
    await memberContext.close();
  },
);
