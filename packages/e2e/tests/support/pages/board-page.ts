import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { waitForApi, waitForResponsePath } from "../wait-for-api";

export class BoardPage {
  constructor(private readonly page: Page) {}

  async createBoard(name: string) {
    await this.page.getByRole("button", { name: "New", exact: true }).click();
    await this.page.getByRole("heading", { name: "New board" }).waitFor();
    await this.page.getByPlaceholder("Name", { exact: true }).fill(name);
    await this.page.getByRole("button", { name: "Create board" }).click();
    await this.page.waitForURL(/\/boards\/[^/]+$/);
  }

  async createBoardFromTemplate(name: string, templateName: string) {
    await this.page.getByRole("button", { name: "New", exact: true }).click();
    await this.page.getByRole("heading", { name: "New board" }).waitFor();
    await this.page.getByPlaceholder("Name", { exact: true }).fill(name);
    await this.page.getByRole("switch", { name: "Use template" }).click();
    const template = this.page
      .getByRole("dialog")
      .locator("label[data-template-id]")
      .filter({
        has: this.page.getByRole("heading", {
          name: templateName,
          exact: true,
        }),
      });
    await expect(template).toBeVisible();
    // The form already selects the first workspace template when enabled.
    if (!(await template.locator("svg").count())) await template.click();
    const created = waitForResponsePath(this.page, "/boards", "POST");
    await this.page.getByRole("button", { name: "Create board" }).click();
    await created;
    await this.page.waitForURL(/\/boards\/[^/]+$/);
  }

  async createList(name: string) {
    await this.page
      .getByRole("button", { name: "New list", exact: true })
      .click();
    await this.page.getByPlaceholder("List name").fill(name);
    const created = waitForResponsePath(this.page, "/lists");
    await this.page.getByRole("button", { name: "Create list" }).click();
    await this.page
      .getByRole("heading", { name: "New list" })
      .waitFor({ state: "hidden" });
    await created;
    await this.page.waitForLoadState("networkidle");
  }

  async createCard(title: string, listName?: string) {
    const scope = listName
      ? // Anchored: "To do" is also in "Add card to Done".
        this.page.getByRole("button", { name: new RegExp(`^${listName} `) })
      : this.page;
    await scope.getByRole("button", { name: "Add card", exact: true }).click();
    await this.page.getByPlaceholder("Card title").fill(title);
    const created = waitForApi(this.page, "POST", /^\/cards$/);
    await this.page.getByRole("button", { name: "Create card" }).click();
    await this.page
      .getByRole("heading", { name: "New card" })
      .waitFor({ state: "hidden" });
    await created;
    await this.page.waitForLoadState("networkidle");
  }

  async openCard(title: string) {
    await this.page.getByText(title, { exact: true }).click();
    await this.page.waitForURL(/\/cards\/[^/]+$/);
    await this.page
      .getByRole("button", { name: "Card options", exact: true })
      .waitFor();
  }

  async renameList(newName: string) {
    const input = this.page.getByRole("textbox", { name: "List name" });
    await input.fill(newName);
    await input.blur();
  }

  async deleteList() {
    await this.page
      .getByRole("button", { name: "List options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Delete list" }).click();
    await this.page
      .getByRole("button", { name: "Delete", exact: true })
      .click();
  }

  async renameBoard(newName: string) {
    const input = this.page.getByRole("textbox", { name: "Board name" });
    await input.fill(newName);
    await input.blur();
  }

  async goToBoardMembers() {
    await this.page
      .getByRole("button", { name: "Board options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Board members" }).click();
    await this.page.waitForURL(/\/boards\/[^/]+\/members$/);
  }

  async archiveBoard() {
    await this.page
      .getByRole("button", { name: "Board options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Archive board" }).click();
  }

  async deleteBoard() {
    await this.page
      .getByRole("button", { name: "Board options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Delete board" }).click();
    await this.page
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await this.page.waitForURL(/\/boards$/);
  }

  async makeTemplate() {
    await this.page
      .getByRole("button", { name: "Board options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Make template" }).click();

    const dialog = this.page.getByRole("dialog");
    const created = waitForResponsePath(this.page, "/boards", "POST");
    await dialog
      .getByRole("button", { name: "Create template", exact: true })
      .click();
    await created;
    await this.page.waitForURL(/\/templates\/[^/]+$/);
  }

  async updateBoardSlug(newSlug: string) {
    await this.page
      .getByRole("button", { name: "Board options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Edit board URL" }).click();

    const dialog = this.page.getByRole("dialog");
    await dialog.locator("#board-slug").fill(newSlug);
    await expect(
      dialog.getByRole("button", { name: "Update", exact: true }),
    ).toBeEnabled();

    const updated = waitForResponsePath(this.page, "/boards/", "PATCH");
    await dialog.getByRole("button", { name: "Update", exact: true }).click();
    await updated;
  }

  async moveToWorkspace(workspaceName: string) {
    await this.page
      .getByRole("button", { name: "Board options", exact: true })
      .click();
    await this.page
      .getByRole("menuitem", { name: "Move to workspace" })
      .click();

    const dialog = this.page.getByRole("dialog");
    await dialog.getByRole("combobox").selectOption({ label: workspaceName });

    const moved = waitForResponsePath(this.page, "/move", "POST");
    await dialog
      .getByRole("button", { name: "Move board", exact: true })
      .click();
    await moved;
  }

  async openCardMenu(cardTitle: string) {
    await this.page
      .locator("[data-card-id]")
      .filter({ hasText: cardTitle })
      .filter({ visible: true })
      .first()
      // Cards that can't be dragged are marked disabled.
      .click({ button: "right", force: true });
    await this.page.getByRole("menu").waitFor();
  }

  // Text isn't translated until it's merged, so it's found by position.
  async openCardMoveMenu() {
    await this.page
      .locator('[role="menuitem"][aria-haspopup="menu"]')
      .last()
      .click();
  }

  async duplicateCard(cardTitle: string) {
    await this.openCardMenu(cardTitle);
    const duplicated = waitForApi(
      this.page,
      "POST",
      /^\/cards\/[^/]+\/duplicate$/,
    );
    await this.page.getByRole("menuitem", { name: "Duplicate card" }).click();
    await duplicated;
  }

  async filterByLabel(labelName: string) {
    await this.page
      .getByRole("button", { name: "Filter", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Labels" }).click();

    const updated = waitForApi(this.page, "GET", /^\/boards\/[^/]+$/);
    await this.page
      .getByRole("menuitemcheckbox", { name: labelName })
      .filter({ visible: true })
      .click();
    await updated;
    await this.page.keyboard.press("Escape");
  }
}
