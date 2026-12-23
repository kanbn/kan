import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { AuthPage } from "../support/pages/auth-page";
import { BoardPage } from "../support/pages/board-page";
import { DashboardPage } from "../support/pages/dashboard-page";
import { SelfHostedOnboardingPage } from "../support/pages/self-hosted-onboarding-page";
import { createTestUser } from "../support/test-user";
import { waitForApi } from "../support/wait-for-api";

const imageFixture = fileURLToPath(
  new URL("../support/fixtures/portrait-avatar.png", import.meta.url),
);
const backgroundPath = /^\/boards\/[^/]+\/background$/;
const backgroundImage = '[data-board-background="image"] img';

async function openBackgroundDialog(page: Page) {
  await page
    .getByRole("button", { name: "Board options", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Change background" }).click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Change background" }),
  ).toBeVisible();
  return dialog;
}

async function expectBackgroundImage(page: Page) {
  const image = page.locator(backgroundImage);
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
}

async function getBoard(page: Page, apiPath: string) {
  const response = await page.request.get(apiPath);
  expect(response.ok()).toBe(true);
  return (await response.json()) as {
    slug: string;
    background: { kind: string; version?: string } | null;
  };
}

test(
  "board backgrounds persist on boards, dashboard tiles, public views, and templates",
  { tag: "@self-hosted" },
  async ({ page, browser }) => {
    test.setTimeout(90_000);

    const user = createTestUser();
    const auth = new AuthPage(page);
    const onboarding = new SelfHostedOnboardingPage(page);
    const dashboard = new DashboardPage(page);
    const board = new BoardPage(page);
    const boardName = "E2E Background Board";

    await auth.signUp(user);
    await onboarding.createFirstWorkspace("E2E Background Workspace");
    await dashboard.expectSignedInAs(user);
    await board.createBoard(boardName);
    const boardUrl = page.url();
    const boardApiPath = `/api/v1${new URL(boardUrl).pathname}`;

    const colourDialog = await openBackgroundDialog(page);
    const colourUpdated = waitForApi(page, "PUT", backgroundPath);
    await colourDialog
      .getByRole("button", { name: "Blue", exact: true })
      .click();
    expect((await colourUpdated).status()).toBe(200);
    await expect(page.locator('[data-board-background="colour"]')).toHaveCSS(
      "background-color",
      "rgb(2, 132, 199)",
    );

    await page.goto("/boards");
    const boardTile = page.getByRole("link", { name: boardName });
    await expect(
      boardTile.locator('[data-board-background="colour"]'),
    ).toHaveCSS("background-color", "rgb(2, 132, 199)");

    await boardTile.click();
    const imageDialog = await openBackgroundDialog(page);
    const imageUploaded = waitForApi(
      page,
      "POST",
      /^\/boards\/[^/]+\/background\/image$/,
    );
    await imageDialog.locator('input[type="file"]').setInputFiles(imageFixture);
    expect((await imageUploaded).status()).toBe(201);
    await expectBackgroundImage(page);
    await page.reload();
    await expectBackgroundImage(page);
    const source = await getBoard(page, boardApiPath);
    expect(source.background).toMatchObject({
      kind: "image",
      version: expect.any(String),
    });

    await page.getByRole("button", { name: "Visibility" }).click();
    const shared = waitForApi(page, "PATCH", /^\/boards\/[^/]+$/);
    await page
      .getByRole("menuitemcheckbox", { name: "Public", exact: true })
      .filter({ visible: true })
      .click();
    expect((await shared).ok()).toBe(true);
    await page.keyboard.press("Escape");

    const workspacePublicId = await page.evaluate(() =>
      localStorage.getItem("workspacePublicId"),
    );
    if (!workspacePublicId)
      throw new Error("workspacePublicId not found in localStorage");

    const anonymousContext = await browser.newContext();
    try {
      const anonymousPage = await anonymousContext.newPage();
      await anonymousPage.goto(
        new URL(`/${workspacePublicId}/${source.slug}`, boardUrl).href,
      );
      await expectBackgroundImage(anonymousPage);
    } finally {
      await anonymousContext.close();
    }

    await board.makeTemplate();
    const templateUrl = page.url();
    const templatePublicId = new URL(templateUrl).pathname.split("/").at(-1);
    if (!templatePublicId)
      throw new Error("Could not parse template public ID");
    const template = await getBoard(
      page,
      `/api/v1/boards/${templatePublicId}?type=template`,
    );
    expect(template.background).toMatchObject({
      kind: "image",
      version: expect.any(String),
    });
    expect(template.background?.version).not.toBe(source.background?.version);

    await page.goto(boardUrl);
    const removeDialog = await openBackgroundDialog(page);
    const removed = waitForApi(page, "PUT", backgroundPath);
    await removeDialog
      .getByRole("button", { name: "Remove background" })
      .click();
    expect((await removed).status()).toBe(200);
    await expect(page.locator("[data-board-background]")).toHaveCount(0);
    expect((await getBoard(page, boardApiPath)).background).toBeNull();

    await page.goto(templateUrl);
    await expectBackgroundImage(page);
  },
);
