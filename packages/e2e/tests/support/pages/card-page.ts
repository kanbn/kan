import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { waitForApi, waitForResponsePath } from "../wait-for-api";

export class CardPage {
  constructor(private readonly page: Page) {}

  async editTitle(title: string) {
    const titleInput = this.page.locator("#title");
    await titleInput.fill(title);
    await titleInput.blur();
  }

  async editDescription(text: string) {
    const editor = this.page.locator('.tiptap[contenteditable="true"]').first();
    await editor.click();
    await editor.pressSequentially(text);

    const updated = waitForApi(this.page, "PATCH", /^\/cards\/[^/]+$/);
    await this.page.locator("#title").click();
    await updated;
  }
  private currentListTrigger() {
    return this.page
      .locator('[aria-label="Current list"]')
      .filter({ visible: true });
  }

  async moveToList(targetListName: string) {
    await this.currentListTrigger().click();
    const updated = waitForApi(this.page, "PATCH", /^\/cards\/[^/]+$/);
    await this.page
      .getByRole("menuitemcheckbox", { name: targetListName })
      .filter({ visible: true })
      .click();
    await updated;
  }

  async expectCurrentList(listName: string) {
    await this.page.reload();
    await expect(this.currentListTrigger()).toHaveText(listName);
  }

  async delete() {
    await this.page
      .getByRole("button", { name: "Card options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Delete card" }).click();
    await this.page
      .getByRole("button", { name: "Delete", exact: true })
      .click();
  }

  private labelSelectorTrigger() {
    return this.page.locator('[aria-label="Labels"]').filter({ visible: true });
  }

  assignedLabelBadge(name: string) {
    return this.labelSelectorTrigger().getByText(name, { exact: true }).last();
  }

  async createAndAssignLabel(name: string) {
    await this.labelSelectorTrigger().click();
    await this.page.getByRole("menuitem", { name: "Create new label" }).click();

    const dialog = this.page.getByRole("dialog");
    await dialog.getByPlaceholder("Name").fill(name);
    const created = waitForResponsePath(this.page, "/labels");
    const assigned = waitForApi(this.page, "PUT", /^\/cards\/[^/]+\/labels\//);
    await dialog.getByRole("button", { name: "Create label" }).click();
    const createdResponse = await created;
    await assigned;

    const body = (await createdResponse.json()) as { publicId: string };

    return body.publicId;
  }

  async openLabelEditor(name: string) {
    await this.labelSelectorTrigger().click();

    const row = this.page
      .getByRole("menuitemcheckbox", { name })
      .filter({ visible: true })
      .locator("..");

    await row.hover();
    await row.getByRole("button").click();
  }

  async uploadAttachment(filePath: string) {
    const uploaded = waitForResponsePath(this.page, "/attachments");
    await this.page.setInputFiles("#attachment-upload", filePath);
    await uploaded;
  }

  async deleteAttachment(filename: string) {
    const deleted = waitForResponsePath(this.page, "/attachments/", "DELETE");
    await this.page.getByRole("button", { name: `Delete ${filename}` }).click();
    await deleted;
  }

  private editableCommentEditor() {
    const editor = '.tiptap[contenteditable="true"]';
    return this.page
      .locator("div")
      .filter({
        has: this.page.getByRole("tablist", { name: "Filter activity" }),
      })
      .filter({ has: this.page.locator(editor) })
      .last()
      .locator(editor);
  }

  async addComment(text: string) {
    const editor = this.editableCommentEditor();
    await editor.click();
    await editor.pressSequentially(text);
    const added = waitForApi(this.page, "POST", /^\/cards\/[^/]+\/comments$/);
    await this.page
      .getByRole("button", { name: "Submit comment", exact: true })
      .click();
    await added;
  }

  async editComment(newText: string) {
    await this.page
      .getByRole("button", { name: "Comment options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Edit comment" }).click();

    const editor = this.editableCommentEditor().first();
    await editor.click();
    await this.page.keyboard.press("ControlOrMeta+A");
    await editor.pressSequentially(newText);

    const updated = waitForApi(
      this.page,
      "PATCH",
      /^\/cards\/[^/]+\/comments\//,
    );
    await this.page.getByRole("button", { name: "Save", exact: true }).click();
    await updated;
  }

  async deleteComment() {
    await this.page
      .getByRole("button", { name: "Comment options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Delete comment" }).click();

    const deleted = waitForApi(
      this.page,
      "DELETE",
      /^\/cards\/[^/]+\/comments\//,
    );
    await this.page
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await deleted;
  }

  async createChecklist(name: string) {
    await this.page
      .getByRole("button", { name: "Add checklist", exact: true })
      .click();

    const dialog = this.page.getByRole("dialog");
    const nameInput = dialog.getByPlaceholder("Checklist name");
    await nameInput.fill(name);

    const created = waitForResponsePath(this.page, "/checklists", "POST");
    await dialog
      .getByRole("button", { name: "Create checklist", exact: true })
      .click();
    await created;
    await expect(dialog).toHaveCount(0);
  }

  async addChecklistItem(title: string) {
    await this.page
      .getByRole("button", { name: "Add checklist item", exact: true })
      .click();
    const itemInput = this.page.locator('[id^="checklist-item-input-"]');
    await itemInput.click();
    await itemInput.pressSequentially(title);

    const created = waitForResponsePath(this.page, "/items", "POST");
    await this.page.keyboard.press("Enter");
    await created;
  }

  async toggleChecklistItem(title: string) {
    const row = this.page.locator("div.items-start").filter({ hasText: title });
    const updated = waitForResponsePath(
      this.page,
      "/checklist-items/",
      "PATCH",
    );
    await row.getByRole("checkbox").click();
    await updated;
  }

  private checklistItemRow(title: string) {
    return this.page
      .locator("div.items-start")
      .filter({ has: this.page.getByText(title, { exact: true }) });
  }

  async deleteChecklistItem(title: string) {
    const row = this.checklistItemRow(title);
    await row.hover();
    const deleted = waitForResponsePath(
      this.page,
      "/checklist-items/",
      "DELETE",
    );
    await row.locator("button").click();
    await deleted;
  }

  async getChecklistItemTitles() {
    return this.page
      .locator("div.items-start .plain-text-editor")
      .allTextContents();
  }

  async dragChecklistItemDown(title: string, steps: number) {
    const handle = this.checklistItemRow(title).locator(".cursor-grab");
    await handle.focus();
    await this.page.keyboard.press("Space");
    // dnd-kit measures droppable rects asynchronously after pickup; without
    // a pause here the following ArrowDown can fire before it's ready and
    // silently fail to move the active item.
    await this.page.waitForTimeout(100);
    for (let i = 0; i < steps; i++) {
      await this.page.keyboard.press("ArrowDown");
      await this.page.waitForTimeout(100);
    }
    const reordered = waitForResponsePath(
      this.page,
      "/checklist-items/",
      "PATCH",
    );
    await this.page.keyboard.press("Space");
    await reordered;
  }

  async deleteChecklist() {
    await this.page
      .getByRole("button", { name: "Delete checklist", exact: true })
      .click();
    const deleted = waitForResponsePath(this.page, "/checklists/", "DELETE");
    await this.page
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await deleted;
  }

  private memberSelectorTrigger() {
    return this.page
      .locator('[aria-label="Members"]')
      .filter({ visible: true });
  }

  async assignMember(memberName: string) {
    await this.memberSelectorTrigger().click();
    const updated = waitForApi(this.page, "PUT", /^\/cards\/[^/]+\/members\//);
    await this.page
      .getByRole("menuitemcheckbox", { name: memberName })
      .filter({ visible: true })
      .click();
    await updated;
    await this.page.keyboard.press("Escape");
  }

  async setDueDateToday() {
    await this.page
      .getByRole("button", { name: "Set due date", exact: true })
      .filter({ visible: true })
      .click();

    const today = new Date().toISOString().slice(0, 10);
    await this.page
      .locator(`time[datetime="${today}"]`)
      .filter({ visible: true })
      .click();

    const updated = waitForApi(this.page, "PATCH", /^\/cards\/[^/]+$/);
    await this.page.mouse.click(10, 10);
    await updated;
  }
}
