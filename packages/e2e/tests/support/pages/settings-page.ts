import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

import { waitForResponsePath } from "../wait-for-api";

export class SettingsPage {
  constructor(private readonly page: Page) {}

  async open() {
    await this.page
      .getByRole("link", { name: "Settings", exact: true })
      .click();
    await this.page.waitForURL(/\/settings/);
  }

  async goToTab(tabName: string) {
    await this.page.getByRole("link", { name: tabName, exact: true }).click();
    await this.page.waitForURL(new RegExp(`/settings/`));
  }

  async updateWorkspaceName(name: string) {
    await this.page.getByRole("textbox", { name: "Workspace name" }).fill(name);
    const updated = waitForResponsePath(this.page, "/workspaces/", "PATCH");
    await this.page.getByRole("button", { name: "Update" }).click();
    await updated;
  }

  async updateDisplayName(name: string) {
    await this.page.getByRole("textbox", { name: "Display name" }).fill(name);
    const updated = waitForResponsePath(this.page, "/users/me", "PATCH");
    await this.page.getByRole("button", { name: "Update" }).click();
    await updated;
  }

  private async fillAvailableWorkspaceSlug(slug: string) {
    await this.page.getByRole("textbox", { name: "Workspace URL" }).fill(slug);
    await expect(
      this.page.getByRole("button", { name: "Update" }),
    ).toBeEnabled();
  }

  async updateWorkspaceSlug(slug: string) {
    await this.fillAvailableWorkspaceSlug(slug);
    const updated = waitForResponsePath(this.page, "/workspaces/", "PATCH");
    await this.page.getByRole("button", { name: "Update" }).click();
    await updated;
  }

  async attemptWorkspaceSlugUpdate(slug: string) {
    await this.fillAvailableWorkspaceSlug(slug);
    await this.page.getByRole("button", { name: "Update" }).click();
    await this.page.waitForURL(/\/upgrade\/select-plan/);
  }

  getWorkspaceSlugValue() {
    return this.page
      .getByRole("textbox", { name: "Workspace URL" })
      .inputValue();
  }

  async createApiKey(name: string) {
    await this.page.getByRole("button", { name: "Create new key" }).click();
    await this.page.getByPlaceholder("API key name").fill(name);
    await this.page.getByRole("button", { name: "Create API key" }).click();
    const dialog = this.page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "API key created" }).waitFor();
    const key = await dialog.locator("input[readonly]").first().inputValue();
    await dialog.getByRole("button", { name: "Close" }).click();
    return key;
  }

  async revokeApiKey() {
    await this.page
      .getByRole("button", { name: "API key options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Revoke" }).click();
    await this.page.getByRole("checkbox").check();
    await this.page.getByRole("button", { name: "Revoke API key" }).click();
  }

  async createWebhook(name: string, url: string) {
    await this.page.getByRole("button", { name: "Add webhook" }).click();

    const dialog = this.page.getByRole("dialog");
    await dialog.getByPlaceholder("My webhook").fill(name);
    await dialog.getByPlaceholder("https://example.com/webhook").fill(url);

    const created = waitForResponsePath(this.page, "/webhooks", "POST");
    await dialog.getByRole("button", { name: "Create webhook" }).click();
    await created;

    await expect(dialog).toHaveCount(0);
  }

  async deleteWebhook() {
    await this.page
      .getByRole("button", { name: "Webhook options", exact: true })
      .click();
    await this.page.getByRole("menuitem", { name: "Delete" }).click();

    const deleted = waitForResponsePath(this.page, "/webhooks/", "DELETE");
    await this.page
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await deleted;
  }

  private rolePermissionCheckbox(
    permissionLabel: string,
    role: "member" | "guest",
  ) {
    return this.page
      .getByRole("row", { name: permissionLabel })
      .getByRole("checkbox")
      .nth(role === "member" ? 1 : 2);
  }

  async setRolePermission(
    permissionLabel: string,
    role: "member" | "guest",
    enabled: boolean,
  ) {
    const updated = waitForResponsePath(
      this.page,
      enabled ? "/permissions/grant" : "/permissions/revoke",
      "POST",
    );
    await this.rolePermissionCheckbox(permissionLabel, role).click();
    await updated;
  }

  isRolePermissionChecked(permissionLabel: string, role: "member" | "guest") {
    return this.rolePermissionCheckbox(permissionLabel, role).isChecked();
  }

  async deleteWorkspace() {
    await this.page
      .getByRole("button", { name: "Delete workspace", exact: true })
      .click();

    const dialog = this.page.getByRole("dialog");
    await dialog.getByRole("checkbox").check();

    const deleted = waitForResponsePath(this.page, "/workspaces/", "DELETE");
    await dialog
      .getByRole("button", { name: "Delete workspace", exact: true })
      .click();
    await deleted;
  }
}
