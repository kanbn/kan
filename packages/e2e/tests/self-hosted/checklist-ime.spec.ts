import type { Locator } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { AuthPage } from "../support/pages/auth-page";
import { BoardPage } from "../support/pages/board-page";
import { DashboardPage } from "../support/pages/dashboard-page";
import { SelfHostedOnboardingPage } from "../support/pages/self-hosted-onboarding-page";
import { createTestUser } from "../support/test-user";
import { waitForResponsePath } from "../support/wait-for-api";

async function confirmCandidate(input: Locator) {
  // A browser can report the final key after compositionend with keyCode 229.
  for (const isComposing of [true, false]) {
    const allowed = await input.evaluate((element, composing) => {
      return element.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
          isComposing: composing,
          keyCode: composing ? 13 : 229,
        }),
      );
    }, isComposing);
    expect(allowed).toBe(true);
    await expect(input).toBeFocused();
  }
}

test(
  "checklist forms let the IME consume Enter and Escape before handling shortcuts",
  { tag: "@self-hosted" },
  async ({ page }) => {
    const user = createTestUser();
    const board = new BoardPage(page);
    await new AuthPage(page).signUp(user);
    await new SelfHostedOnboardingPage(page).createFirstWorkspace(
      "IME workspace",
    );
    await new DashboardPage(page).expectSignedInAs(user);
    await board.createBoard("IME board");
    await board.createList("To do");
    await board.createCard("IME test");
    await board.openCard("IME test");

    await page
      .getByRole("button", { name: "Add checklist", exact: true })
      .click();
    const name = page.getByPlaceholder("Checklist name");
    await name.fill("清单");
    await confirmCandidate(name);
    const created = waitForResponsePath(page, "/checklists", "POST");
    await name.press("Enter");
    await created;
    await page.reload();

    const title = page.locator('input[title="清单"]');
    let renames = 0;
    page.on("request", (request) => {
      if (
        request.method() === "PATCH" &&
        request.url().includes("/checklists/")
      ) {
        renames++;
      }
    });
    await title.fill("取消");
    const draft = page.locator('input[title="取消"]');
    await draft.dispatchEvent("keydown", { key: "Escape", isComposing: true });
    await expect(draft).toBeFocused();
    await draft.press("Escape");
    await expect(title).toBeVisible();

    await title.fill("新清单");
    const edited = page.locator('input[title="新清单"]');
    await confirmCandidate(edited);
    const renamed = waitForResponsePath(page, "/checklists/", "PATCH");
    await edited.press("Enter");
    await renamed;

    await page.getByRole("button", { name: "Add checklist item" }).click();
    const input = page.locator('[id^="checklist-item-input-"]');
    await input.fill("测试");
    await input.dispatchEvent("keydown", { key: "Escape", isComposing: true });
    await expect(input).toBeFocused();
    await confirmCandidate(input);
    const added = waitForResponsePath(page, "/items", "POST");
    await input.press("Enter");
    await added;
    await expect(input).toBeEmpty();
    await input.press("Escape");
    await expect(input).toBeHidden();

    const item = page.locator('.plain-text-editor [contenteditable="true"]');
    await item.fill("编辑中");
    await confirmCandidate(item);
    await item.dispatchEvent("keydown", { key: "Escape", isComposing: true });
    await expect(item).toBeFocused();
    await expect(item).toHaveText("编辑中");
    const updated = waitForResponsePath(page, "/checklist-items/", "PATCH");
    await page.locator("#title").click();
    await updated;
    await page.reload();
    await expect(item).toHaveText("编辑中");
    await expect(edited).toBeVisible();
    expect(renames).toBe(1);
  },
);
