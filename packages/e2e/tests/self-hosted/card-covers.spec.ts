import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

import { AuthPage } from "../support/pages/auth-page";
import { BoardPage } from "../support/pages/board-page";
import { DashboardPage } from "../support/pages/dashboard-page";
import { SelfHostedOnboardingPage } from "../support/pages/self-hosted-onboarding-page";
import { SettingsPage } from "../support/pages/settings-page";
import { createTestUser } from "../support/test-user";
import { waitForApi } from "../support/wait-for-api";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const coverFixture = path.join(
  __dirname,
  "../../../../apps/web/public/icon-512.png",
);

test(
  "an image cover renders on a card and respects the saved display preference",
  { tag: "@self-hosted" },
  async ({ page, browser }) => {
    const user = createTestUser();
    const auth = new AuthPage(page);
    const onboarding = new SelfHostedOnboardingPage(page);
    const dashboard = new DashboardPage(page);
    const board = new BoardPage(page);
    const settings = new SettingsPage(page);
    const cardTitle = "Image cover test card";

    await auth.signUp(user);
    await onboarding.createFirstWorkspace("E2E Test Workspace");
    await dashboard.expectSignedInAs(user);

    await board.createBoard("Image Cover Test Board");
    await board.createList("To do");
    await board.createCard(cardTitle);
    const boardUrl = page.url();
    await board.openCard(cardTitle);

    const selector = page.getByRole("button", {
      name: "Card cover",
      exact: true,
    });
    const coverPath = /^\/cards\/[^/]+\/cover$/;
    await selector.click();

    const chooser = page.waitForEvent("filechooser");
    const attachmentCreated = waitForApi(
      page,
      "POST",
      /^\/cards\/[^/]+\/attachments$/,
    );
    const coverSet = waitForApi(page, "PUT", coverPath);
    await page
      .getByRole("button", { name: "Upload image", exact: true })
      .click();
    await (await chooser).setFiles(coverFixture);

    const attachment = await attachmentCreated;
    expect(attachment.status()).toBe(201);
    const selected = await coverSet;
    expect(selected.ok()).toBeTruthy();
    const coverUrl = new URL(selected.url());
    const cardUrl = coverUrl.pathname.replace(/\/cover$/, "");
    const detail = await page.request.get(cardUrl);
    expect(detail.ok()).toBeTruthy();
    const { cover, attachments } = (await detail.json()) as {
      cover: { kind: string; attachmentPublicId: string; size: string };
      attachments: { publicId: string }[];
    };
    expect(cover).toEqual({
      kind: "attachment",
      attachmentPublicId: attachments[0]?.publicId,
      size: "normal",
    });

    await expect(page.locator('img[sizes*="800px"]')).toBeVisible();
    if ((await selector.getAttribute("aria-expanded")) !== "true")
      await selector.click();
    const coverResized = waitForApi(page, "PUT", coverPath);
    await page.getByRole("button", { name: "Full", exact: true }).click();
    const resized = await coverResized;
    expect(resized.ok()).toBeTruthy();
    expect(await (await page.request.get(cardUrl)).json()).toMatchObject({
      cover: { size: "full" },
    });
    if ((await selector.getAttribute("aria-expanded")) === "true")
      await selector
        .locator("..")
        .locator("div.fixed.inset-0")
        .click({ position: { x: 1, y: 1 } });
    await page.getByRole("link", { name: "Close" }).click();
    await page.waitForURL(boardUrl);

    const boardCard = page
      .locator('a[href^="/cards/"]')
      .filter({ has: page.getByText(cardTitle, { exact: true }) });
    await boardCard.scrollIntoViewIfNeeded();
    const boardImage = boardCard.locator("img");
    await expect(boardImage).toBeVisible();
    await expect
      .poll(() =>
        boardImage.evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBeGreaterThan(0);
    await expect(boardCard.locator(":scope > div")).toHaveClass(/min-h-40/);

    const workspacePublicId = await page.evaluate(() =>
      localStorage.getItem("workspacePublicId"),
    );
    const boardApiUrl = new URL(
      "/api/v1" + new URL(boardUrl).pathname,
      boardUrl,
    );
    const { slug } = (await (
      await page.request.get(boardApiUrl.href)
    ).json()) as {
      slug: string;
    };
    const coverUrls = new URL(boardApiUrl);
    coverUrls.pathname += "/cover-urls";
    coverUrls.searchParams.set("attachmentPublicIds", cover.attachmentPublicId);
    coverUrls.searchParams.set("widths", "320");
    const anonymous = await browser.newContext();
    try {
      expect((await anonymous.request.get(coverUrls.href)).status()).toBe(401);
      const visibilityChanged = waitForApi(page, "PATCH", /^\/boards\/[^/]+$/);
      await page.getByRole("button", { name: "Visibility" }).click();
      await page.getByRole("menuitemcheckbox", { name: "Public" }).click();
      expect((await visibilityChanged).ok()).toBeTruthy();

      const publicPage = await anonymous.newPage();
      await publicPage.goto(
        new URL(`/${workspacePublicId}/${slug}`, boardUrl).href,
      );
      const publicTile = publicPage
        .getByRole("link")
        .filter({ hasText: cardTitle });
      await expect(publicTile.locator("img")).toBeVisible();
    } finally {
      await anonymous.close();
    }

    await settings.open();
    const display = page.locator("#card-cover-display-select");
    await display.selectOption("hidden");
    await expect
      .poll(() =>
        page.evaluate(() => localStorage.getItem("kan_card-cover-display")),
      )
      .toBe("hidden");
    await page.reload();
    await expect(display).toHaveValue("hidden");

    let coverUrlRequests = 0;
    page.on("request", (request) => {
      if (
        /\/boards\/[^/]+\/cover-urls$/.test(new URL(request.url()).pathname)
      ) {
        coverUrlRequests += 1;
      }
    });

    await page.goto(boardUrl);
    await expect(page.getByText(cardTitle, { exact: true })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(boardCard.locator("img")).toHaveCount(0);
    expect(coverUrlRequests).toBe(0);
  },
);
