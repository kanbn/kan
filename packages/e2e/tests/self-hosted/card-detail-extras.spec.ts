import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { apiBaseURL } from "../support/api-base-url";
import { AuthPage } from "../support/pages/auth-page";
import { BoardPage } from "../support/pages/board-page";
import { CardPage } from "../support/pages/card-page";
import { DashboardPage } from "../support/pages/dashboard-page";
import { SelfHostedOnboardingPage } from "../support/pages/self-hosted-onboarding-page";
import { createTestUser } from "../support/test-user";
import { waitForApi } from "../support/wait-for-api";

test(
  "comments, checklists, member assignment, and due dates can be managed on a card",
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

    await board.createBoard("E2E Test Board");
    const boardPublicId = page.url().split("/boards/")[1];
    if (!boardPublicId) throw new Error("Could not resolve boardPublicId");
    await board.createList("To do");
    await board.createCard("Card detail test card");
    await board.openCard("Card detail test card");

    await card.addComment("First comment");
    await expect(page.getByText("First comment")).toBeVisible();

    await card.editComment("Edited comment");
    await expect(page.getByText("Edited comment")).toBeVisible();
    await expect(page.getByText("(edited)")).toBeVisible();

    await card.deleteComment();
    await expect(page.getByText("Edited comment")).toHaveCount(0);

    await card.createChecklist("My checklist");
    await expect(page.getByText("My checklist")).toBeVisible();

    await card.addChecklistItem("Buy milk");
    await expect(page.getByText("Buy milk")).toBeVisible();

    await card.toggleChecklistItem("Buy milk");
    await page.reload();
    await expect(page.getByText("1/1")).toBeVisible();

    await card.assignMember(user.name);
    await card.setDueDateToday();

    const cardPublicId = page.url().split("/cards/")[1];
    if (!cardPublicId) throw new Error("Could not resolve cardPublicId");

    const cardResponse = await page.request.get(
      `${apiBaseURL}/cards/${cardPublicId}`,
    );
    const cardBody = (await cardResponse.json()) as {
      members: {
        email: string;
        user: { name: string | null } | null;
      }[];
      dueDate: string | null;
    };
    const cardJson = cardBody;
    expect(
      cardJson.members.some(
        (m) => m.user?.name === user.name || m.email === user.email,
      ),
    ).toBe(true);
    expect(cardJson.dueDate).not.toBeNull();

    const boardResponse = await page.request.get(
      `${apiBaseURL}/boards/${boardPublicId}?cardView=summary`,
    );
    expect(boardResponse.ok()).toBe(true);
    const boardBody = (await boardResponse.json()) as {
      lists: {
        cards: {
          publicId: string;
          description: string | null;
          attachments: { publicId: string }[];
          comments: { publicId: string }[];
          checklists: { publicId: string }[];
          summary?: {
            hasDescription: boolean;
            attachmentCount: number;
            hasComments: boolean;
            checklistItemCount: number;
            completedChecklistItemCount: number;
          };
        }[];
      }[];
    };
    const boardCard = boardBody.lists
      .flatMap((list) => list.cards)
      .find((item) => item.publicId === cardPublicId);

    expect(boardCard).toMatchObject({
      description: null,
      attachments: [],
      comments: [],
      checklists: [],
      summary: {
        hasDescription: false,
        attachmentCount: 0,
        hasComments: false,
        checklistItemCount: 1,
        completedChecklistItemCount: 1,
      },
    });

    await card.deleteChecklist();
    await expect(
      page.getByRole("textbox", { name: "My checklist" }),
    ).toHaveCount(0);
  },
);

// A card's priority: set from the detail and the right-click menu, shown on
// the card and used to filter the board. Text that is new isn't translated
// until it's merged, so the priority menus are found by position (the options
// always come in this order) and its icons by their data-priority attribute.
const OPTIONS = ["urgent", "high", "medium", "low", "none"];

const cardOnBoard = (page: Page, title: string) =>
  page.locator("[data-card-id]").filter({ hasText: title });

const flag = (card: Locator, priority?: string) =>
  card.locator(priority ? `[data-priority="${priority}"]` : "[data-priority]");

const patchCard = (page: Page) => waitForApi(page, "PATCH", /^\/cards\/[^/]+$/);

const boardRequest = (page: Page) =>
  waitForApi(page, "GET", /^\/boards\/[^/]+$/);

const option = (
  page: Page,
  role: Parameters<Page["getByRole"]>[0],
  priority: string,
) =>
  page.getByRole(role).filter({ visible: true }).nth(OPTIONS.indexOf(priority));

// The detail's selector, then one of its options.
async function setPriorityInDetail(page: Page, priority: string) {
  await page
    .locator("[data-priority-trigger]")
    .filter({ visible: true })
    .click();
  const updated = patchCard(page);
  await option(page, "menuitemcheckbox", priority).click();
  const response = await updated;
  await page.keyboard.press("Escape");
  return response;
}

// "Priority" comes just before "Move to", the last submenu.
async function openPriorityMenu(page: Page, board: BoardPage, title: string) {
  await board.openCardMenu(title);
  await page.locator('[role="menuitem"][aria-haspopup="menu"]').nth(-2).click();
}

async function setPriorityFromMenu(
  page: Page,
  board: BoardPage,
  title: string,
  priority: string,
) {
  await openPriorityMenu(page, board, title);
  const updated = patchCard(page);
  await option(page, "menuitemradio", priority).click();
  return updated;
}

// "Priority" is the last filter, just before "Clear filters" when it's there.
async function openPriorityFilter(page: Page) {
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  const clearable = await page
    .getByRole("menuitem", { name: "Clear filters", exact: true })
    .count();
  await page
    .getByRole("menuitem")
    .filter({ visible: true })
    .nth(clearable ? -2 : -1)
    .click();
}

test(
  "a card's priority can be set, shown, filtered on and cleared",
  { tag: "@self-hosted" },
  async ({ page }) => {
    const user = createTestUser();
    const board = new BoardPage(page);

    await new AuthPage(page).signUp(user);
    await new SelfHostedOnboardingPage(page).createFirstWorkspace(
      "E2E Test Workspace",
    );
    await new DashboardPage(page).expectSignedInAs(user);
    await board.createBoard("E2E Test Board");
    await board.createList("To do");
    await board.createCard("Detail card");
    await board.createCard("Menu card");
    await board.createCard("Plain card");
    const boardUrl = page.url();

    // From the detail.
    await board.openCard("Detail card");
    const trigger = page
      .locator("[data-priority-trigger]")
      .filter({ visible: true });
    await expect(flag(trigger)).toHaveCount(0);
    const set = await setPriorityInDetail(page, "high");
    expect(await set.json()).toMatchObject({ priority: "high" });
    await page.reload();
    await expect(flag(trigger, "high")).toBeVisible();

    // Changing it again, then reading it back with its history.
    await setPriorityInDetail(page, "low");
    await expect(flag(trigger, "low")).toBeVisible();
    const cardUrl = `${apiBaseURL}/cards/${page.url().split("/cards/")[1]}`;
    const detail = (await (await page.request.get(cardUrl)).json()) as {
      priority: string | null;
    };
    expect(detail.priority).toBe("low");
    const history = (await (
      await page.request.get(`${cardUrl}/activities?limit=100&order=oldest`)
    ).json()) as {
      activities: {
        type: string;
        fromPriority: string | null;
        toPriority: string | null;
      }[];
    };
    expect(
      history.activities
        .filter((activity) => activity.type === "card.updated.priority")
        .map(({ fromPriority, toPriority }) => [fromPriority, toPriority]),
    ).toEqual([
      [null, "high"],
      ["high", "low"],
    ]);

    await page.getByRole("link", { name: "Close" }).click();
    await page.waitForURL(/\/boards\/[^/]+$/);
    await expect(flag(cardOnBoard(page, "Detail card"), "low")).toBeVisible();
    await expect(flag(cardOnBoard(page, "Plain card"))).toHaveCount(0);

    // From the right-click menu.
    await setPriorityFromMenu(page, board, "Menu card", "urgent");
    await expect(flag(cardOnBoard(page, "Menu card"), "urgent")).toBeVisible();
    await page.reload();
    await expect(flag(cardOnBoard(page, "Menu card"), "urgent")).toBeVisible();

    // Filtering by one priority, then adding "none".
    await openPriorityFilter(page);
    const filtered = boardRequest(page);
    await option(page, "menuitemcheckbox", "urgent").click();
    expect(
      new URL((await filtered).url()).searchParams.getAll("priorities"),
    ).toEqual(["urgent"]);
    await expect(cardOnBoard(page, "Menu card")).toHaveCount(1);
    await expect(cardOnBoard(page, "Detail card")).toHaveCount(0);
    await expect(cardOnBoard(page, "Plain card")).toHaveCount(0);

    const withNone = boardRequest(page);
    await option(page, "menuitemcheckbox", "none").click();
    expect(
      new URL((await withNone).url()).searchParams.getAll("priorities"),
    ).toEqual(["urgent", "none"]);
    await expect(cardOnBoard(page, "Menu card")).toHaveCount(1);
    await expect(cardOnBoard(page, "Plain card")).toHaveCount(1);
    await expect(cardOnBoard(page, "Detail card")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // The filter counts what is chosen, and clears it.
    await expect(
      page.getByRole("button", { name: "Filter", exact: true }).locator(".."),
    ).toContainText("2");
    await page.getByRole("button", { name: "Filter", exact: true }).click();
    const cleared = boardRequest(page);
    await page
      .getByRole("menuitem", { name: "Clear filters", exact: true })
      .click();
    await cleared;
    await expect(cardOnBoard(page, "Detail card")).toHaveCount(1);
    await expect(page).toHaveURL(boardUrl);

    // A card that stops matching the filter leaves the board without a reload.
    await page.goto(`${boardUrl}?priority=urgent`);
    await expect(cardOnBoard(page, "Menu card")).toHaveCount(1);
    await expect(cardOnBoard(page, "Detail card")).toHaveCount(0);
    await setPriorityFromMenu(page, board, "Menu card", "medium");
    await expect(cardOnBoard(page, "Menu card")).toHaveCount(0);

    // Clearing it from the menu removes the badge.
    await page.goto(boardUrl);
    await expect(flag(cardOnBoard(page, "Menu card"), "medium")).toBeVisible();
    const removed = await setPriorityFromMenu(page, board, "Menu card", "none");
    expect(await removed.json()).toMatchObject({ priority: null });
    await expect(flag(cardOnBoard(page, "Menu card"))).toHaveCount(0);

    // Chosen in the new card form, it's saved with the card.
    await page.getByRole("button", { name: "Add card", exact: true }).click();
    await page.getByPlaceholder("Card title").fill("Form card");
    const form = page.locator("form").filter({
      has: page.getByRole("heading", { name: "New card" }),
    });
    await form.locator("[data-priority-trigger]").click();
    await option(page, "menuitemcheckbox", "urgent").click();
    await page.keyboard.press("Escape");
    await expect(
      flag(form.locator("[data-priority-trigger]"), "urgent"),
    ).toBeVisible();
    const created = waitForApi(page, "POST", /^\/cards$/);
    await form.getByRole("button", { name: "Create card" }).click();
    expect((await created).request().postDataJSON()).toMatchObject({
      priority: "urgent",
    });
    await page.reload();
    await expect(flag(cardOnBoard(page, "Form card"), "urgent")).toBeVisible();
  },
);

test(
  "a priority is shown and filtered on a public board, and the API refuses an unknown one",
  { tag: "@self-hosted" },
  async ({ page, browser }) => {
    const user = createTestUser();
    const board = new BoardPage(page);

    await new AuthPage(page).signUp(user);
    await new SelfHostedOnboardingPage(page).createFirstWorkspace(
      "E2E Test Workspace",
    );
    await new DashboardPage(page).expectSignedInAs(user);
    const workspacePublicId = await page.evaluate(() =>
      localStorage.getItem("workspacePublicId"),
    );
    if (!workspacePublicId) throw new Error("workspacePublicId not found");

    await board.createBoard("Priorities");
    await board.createList("To do");
    await board.createCard("Important card");
    await board.createCard("Plain card");
    await setPriorityFromMenu(page, board, "Important card", "high");

    await page.getByRole("button", { name: "Visibility" }).click();
    await page
      .getByRole("menuitemcheckbox", { name: "Public" })
      .filter({ visible: true })
      .click();

    // The API takes a priority, and rejects one it doesn't know.
    await board.openCard("Plain card");
    const cardUrl = `${apiBaseURL}/cards/${page.url().split("/cards/")[1]}`;
    const refused = await page.request.patch(cardUrl, {
      data: { priority: "critical" },
    });
    expect(refused.status()).toBe(400);
    const accepted = await page.request.patch(cardUrl, {
      data: { priority: null },
    });
    expect(accepted.ok()).toBe(true);
    expect(await accepted.json()).toMatchObject({ priority: null });

    const anonContext = await browser.newContext();
    const anon = await anonContext.newPage();
    await anon.goto(`/${workspacePublicId}/priorities`);
    const publicCard = (title: string) =>
      anon.getByRole("link").filter({ hasText: title });
    await expect(publicCard("Plain card")).toBeVisible();
    await expect(flag(publicCard("Important card"), "high")).toBeVisible();
    await expect(flag(publicCard("Plain card"))).toHaveCount(0);

    await openPriorityFilter(anon);
    await option(anon, "menuitemcheckbox", "high").click();
    await expect(anon).toHaveURL(/priority=high/);
    await expect(publicCard("Plain card")).toHaveCount(0);
    await expect(publicCard("Important card")).toBeVisible();

    await anonContext.close();
  },
);
