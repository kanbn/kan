import { expect, test } from "@playwright/test";

import { apiBaseURL } from "../support/api-base-url";
import { AuthPage } from "../support/pages/auth-page";
import { BoardPage } from "../support/pages/board-page";
import { CardPage } from "../support/pages/card-page";
import { DashboardPage } from "../support/pages/dashboard-page";
import { SelfHostedOnboardingPage } from "../support/pages/self-hosted-onboarding-page";
import { createTestUser } from "../support/test-user";
import { waitForResponsePath } from "../support/wait-for-api";

test(
  "a Trello board can be imported with its lists, cards, labels, checklists, and colour covers",
  { tag: "@self-hosted" },
  async ({ page }) => {
    const user = createTestUser();
    const auth = new AuthPage(page);
    const onboarding = new SelfHostedOnboardingPage(page);
    const dashboard = new DashboardPage(page);
    const board = new BoardPage(page);
    const card = new CardPage(page);

    await auth.signUp(user);
    await onboarding.createFirstWorkspace("E2E Test Workspace");
    await dashboard.expectSignedInAs(user);

    const authResponse = await page.request.post(
      "/api/v1/integration/trello/token",
      {
        data: { token: "mock-trello-token" },
      },
    );
    expect(authResponse.ok()).toBe(true);

    await page.getByRole("button", { name: "Import" }).click();
    await page.getByRole("button", { name: "Select source" }).click();

    await page.getByText("Mock Trello Board", { exact: true }).click();
    const imported = waitForResponsePath(
      page,
      "/imports/trello/boards",
      "POST",
    );
    await page.getByRole("button", { name: /^Import board/ }).click();
    expect((await imported).ok()).toBe(true);

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByText("Mock Trello Board", { exact: true }).click();
    await page.waitForURL(/\/boards\/[^/]+$/);

    const listNameTextboxes = page.getByRole("textbox", {
      name: "List name",
    });
    await expect(listNameTextboxes).toHaveCount(2);
    const listNames = await listNameTextboxes.all();
    const values = await Promise.all(listNames.map((l) => l.inputValue()));
    expect(values).toEqual(["To Do", "Done"]);

    const coveredCardTitle = page.getByText("Fix login bug", { exact: true });
    await expect(coveredCardTitle).toBeVisible();
    await expect(coveredCardTitle.locator("..")).toHaveCSS(
      "background-color",
      "rgb(108, 195, 224)",
    );
    await expect(page.getByText("Add dark mode")).toBeVisible();

    await board.openCard("Fix login bug");
    const cardPath = new URL(page.url()).pathname;
    const detail = await page.request.get(`/api/v1${cardPath}`);
    expect(detail.ok()).toBe(true);
    expect(await detail.json()).toMatchObject({
      cover: { kind: "colour", colourCode: "#6cc3e0", size: "full" },
    });

    const bugLabel = card.assignedLabelBadge("Bug");
    await expect(bugLabel).toBeVisible();
    await expect(bugLabel.locator("..").locator("svg")).toHaveAttribute(
      "fill",
      "#c9372c",
    );
    await expect(page.getByText("Reproduce issue")).toBeVisible();
    await expect(page.getByText("Write fix")).toBeVisible();

    await page.getByRole("button", { name: "Card cover", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Normal", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(
      page.getByRole("button", { name: "Full", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  },
);

test(
  "a batch import succeeds partially when one of the requested boards fails",
  { tag: "@self-hosted" },
  async ({ page }) => {
    const user = createTestUser();
    const auth = new AuthPage(page);
    const onboarding = new SelfHostedOnboardingPage(page);
    const dashboard = new DashboardPage(page);

    await auth.signUp(user);
    await onboarding.createFirstWorkspace("E2E Test Workspace");
    await dashboard.expectSignedInAs(user);

    const authResponse = await page.request.post(
      "/api/v1/integration/trello/token",
      {
        data: { token: "mock-trello-token" },
      },
    );
    expect(authResponse.ok()).toBe(true);

    const workspacePublicId = await page.evaluate(() =>
      localStorage.getItem("workspacePublicId"),
    );
    if (!workspacePublicId) {
      throw new Error("workspacePublicId not found in localStorage");
    }

    const response = await page.request.post(
      `${apiBaseURL}/v1/imports/trello/boards`,
      {
        data: {
          boardIds: ["mock-board-1", "does-not-exist"],
          workspacePublicId,
        },
      },
    );
    expect(response.ok()).toBe(true);

    const body = (await response.json()) as { boardsCreated: number };
    expect(body.boardsCreated).toBe(1);

    await page.goto("/boards");
    await expect(
      page.getByText("Mock Trello Board", { exact: true }),
    ).toBeVisible();
  },
);
