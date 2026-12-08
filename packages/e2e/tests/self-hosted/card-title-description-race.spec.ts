import { expect, test } from "@playwright/test";

import { apiBaseURL } from "../support/api-base-url";
import { AuthPage } from "../support/pages/auth-page";
import { BoardPage } from "../support/pages/board-page";
import { DashboardPage } from "../support/pages/dashboard-page";
import { SelfHostedOnboardingPage } from "../support/pages/self-hosted-onboarding-page";
import { createTestUser } from "../support/test-user";
import { waitForApi } from "../support/wait-for-api";

test(
  "editing the description right after the title save keeps both edits",
  { tag: "@self-hosted" },
  async ({ page }) => {
    const user = createTestUser();
    const auth = new AuthPage(page);
    const onboarding = new SelfHostedOnboardingPage(page);
    const dashboard = new DashboardPage(page);
    const board = new BoardPage(page);

    await auth.signUp(user);
    await onboarding.createFirstWorkspace("E2E Test Workspace");
    await dashboard.expectSignedInAs(user);

    await board.createBoard("Card race test board");
    await board.createList("To do");
    await board.createCard("Card race test card");
    await board.openCard("Card race test card");

    const cardPublicId = page.url().split("/cards/")[1];
    if (!cardPublicId) throw new Error("Could not resolve cardPublicId");

    // Hold the title save so the description can be edited while it's still pending.
    let releaseTitleSave: () => void = () => undefined;
    const titleSaveGate = new Promise<void>((resolve) => {
      releaseTitleSave = resolve;
    });
    await page.route(/\/cards\/[^/?]+$/, async (route) => {
      if (route.request().method() === "PATCH") await titleSaveGate;
      await route.continue();
    });

    const titleInput = page.locator("#title");
    await titleInput.fill("Card race test card v2");

    const titleSaved = waitForApi(page, "PATCH", /^\/cards\/[^/]+$/);

    // Clicking into the description blurs and saves the (now gated) title.
    const description = page.locator('.tiptap[contenteditable="true"]').first();
    await description.click();
    await description.pressSequentially("new description text");

    releaseTitleSave();
    await titleSaved;

    // Give the card.byId refetch the save just triggered a moment to resolve.
    await page.waitForTimeout(500);

    const descriptionSaved = waitForApi(page, "PATCH", /^\/cards\/[^/]+$/);
    await titleInput.click();
    await descriptionSaved;

    const cardResponse = await page.request.get(
      `${apiBaseURL}/v1/cards/${cardPublicId}`,
    );
    const cardBody = (await cardResponse.json()) as {
      title: string;
      description: string;
    };
    const cardJson = cardBody;

    expect(cardJson.title).toBe("Card race test card v2");
    expect(cardJson.description).toContain("new description text");
  },
);
