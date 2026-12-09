import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

export class StripeBillingPortalPage {
  constructor(private readonly page: Page) {}

  async scheduleCancellation() {
    const cancelLink = this.page.getByRole("link", {
      name: /^(Cancel subscription|Cancel plan)$/,
    });
    const cancelButton = this.page.getByRole("button", {
      name: /^(Cancel subscription|Cancel plan)$/,
    });
    const cancel = cancelLink.or(cancelButton).first();
    // Stripe's newer portal starts on an overview with a card for each plan.
    const plan = this.page.getByText("Team Plan", { exact: true }).first();
    await expect(cancel.or(plan).first()).toBeVisible({ timeout: 30_000 });
    if (!(await cancel.isVisible())) await plan.click();
    await cancel.click({ timeout: 30_000 });

    const reason = this.page.getByRole("button", { name: "Reason" });
    await expect(reason.or(cancelButton).first()).toBeVisible({
      timeout: 30_000,
    });
    if (await reason.isVisible()) {
      await reason.click();
      await this.page
        .getByRole("option", { name: "I no longer need it" })
        .click();
      await this.page
        .getByRole("button", { name: "Continue to cancellation" })
        .click();
    }
    await cancelButton.last().click({ timeout: 30_000 });
  }

  async returnToApp() {
    await this.page.getByRole("link", { name: /^Return to/ }).click();
  }
  async switchPlan() {
    await this.page.getByRole("link", { name: "Update subscription" }).click();
    await this.page.getByRole("button", { name: "Select" }).click();
    await this.page.getByRole("button", { name: "Continue" }).click();
    await this.page
      .getByRole("button", { name: /^(Confirm|Subscribe and pay)$/ })
      .click();
  }
}
