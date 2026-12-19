import type { Browser, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { AuthPage } from "../support/pages/auth-page";
import { BoardMembersPage } from "../support/pages/board-members-page";
import { BoardPage } from "../support/pages/board-page";
import { DashboardPage } from "../support/pages/dashboard-page";
import { MembersPage } from "../support/pages/members-page";
import { SelfHostedOnboardingPage } from "../support/pages/self-hosted-onboarding-page";
import { createTestUser } from "../support/test-user";
import { waitForApi } from "../support/wait-for-api";

async function inviteGuest(ownerPage: Page, browser: Browser) {
  const members = new MembersPage(ownerPage);
  await members.open();
  const inviteLink = await members.createInviteLink();

  const guestContext = await browser.newContext();
  const guestPage = await guestContext.newPage();
  const guest = createTestUser();
  await new AuthPage(guestPage).signUp(guest);
  await new SelfHostedOnboardingPage(guestPage).createFirstWorkspace(
    "Guest's Own Workspace",
  );
  await guestPage.goto(inviteLink);
  await guestPage.waitForURL(/\/boards\?workspacePublicId=/, {
    timeout: 20_000,
  });

  await ownerPage.reload();
  await members.open();
  await members.changeRole(guest.email, "guest");

  return { guest, guestContext, guestPage };
}

test(
  "a custom field can be created and populated on a card",
  { tag: "@self-hosted" },
  async ({ page, browser }) => {
    test.setTimeout(180_000);
    const user = createTestUser();
    const auth = new AuthPage(page);
    const onboarding = new SelfHostedOnboardingPage(page);
    const dashboard = new DashboardPage(page);
    const board = new BoardPage(page);

    await auth.signUp(user);
    await onboarding.createFirstWorkspace("E2E Test Workspace");
    await dashboard.expectSignedInAs(user);

    await board.createBoard("E2E Custom Fields Board");
    await board.createList("To do");
    await board.createList("Done");
    await board.createCard("Custom fields test card", "To do");
    await board.createCard("Unapproved card", "To do");

    await page
      .getByRole("button", { name: "Board options", exact: true })
      .click();
    await page.getByRole("menuitem", { name: "Custom fields" }).click();

    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Custom fields" }),
    ).toBeVisible();
    const addField = async (
      name: string,
      type: string,
      showOnCard = true,
      options: string[] = [],
      placement: "main" | "sidebar" = "sidebar",
      sectionLabel?: string,
    ) => {
      await dialog.getByRole("button", { name: "Create new field" }).click();
      await dialog.getByRole("textbox", { name: "Field name" }).fill(name);
      await dialog
        .getByRole("combobox", { name: "Field type" })
        .selectOption({ label: type });
      if (type === "Number")
        await expect(dialog.getByText("Enter a single number.")).toBeVisible();
      const showOnCardToggle = dialog.getByRole("switch", {
        name: "Show on card front",
      });
      if ((await showOnCardToggle.isChecked()) !== showOnCard)
        await showOnCardToggle.click();
      await dialog
        .getByRole("combobox", { name: "Placement" })
        .selectOption(placement);
      if (sectionLabel) {
        await dialog.getByRole("button", { name: "Advanced settings" }).click();
        await dialog
          .getByPlaceholder("Section name (optional)")
          .fill(sectionLabel);
      }
      for (const option of options) {
        await dialog.getByPlaceholder("New option").last().fill(option);
        await dialog
          .getByRole("button", { name: "Add", exact: true })
          .last()
          .click();
      }
      const definitionCreated = waitForApi(
        page,
        "POST",
        /^\/boards\/[^\/]+\/custom-fields$/,
      );
      await dialog.getByRole("button", { name: "Create field" }).click();
      await definitionCreated;
      await expect(dialog.getByRole("button", { name: name })).toBeVisible();
    };

    await addField("Effort notes", "Text", false, [], "main", "Delivery");
    await addField("Estimate", "Number", true, [], "sidebar", "Planning");
    await addField("Milestone", "Date");
    await addField("Approved", "Checkbox");
    await addField("Priority", "Choice", true, ["High"]);
    await addField("Empty field", "Text");
    await dialog.getByRole("button", { name: "Close" }).click();

    const boardPath = new URL(page.url()).pathname;
    await board.openCard("Custom fields test card");
    await expect(
      page.getByRole("button", { name: "Manage custom fields" }),
    ).toHaveCount(2);
    const deliverySection = page
      .getByRole("heading", { name: "Delivery" })
      .locator("..");
    const planningSection = page
      .getByRole("heading", { name: "Planning" })
      .locator("..");
    await expect(
      deliverySection.getByRole("textbox", { name: "Effort notes" }),
    ).toBeVisible();
    await expect(
      planningSection.getByRole("textbox", { name: "Estimate" }),
    ).toBeVisible();
    const field = page.getByRole("textbox", { name: "Effort notes" });
    await field.fill("  Preserve\nthese spaces  ");
    const valueStored = waitForApi(
      page,
      "PUT",
      /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
    );
    await field.blur();
    await valueStored;

    const estimate = page.getByRole("textbox", { name: "Estimate" });
    await estimate.fill("13.5");
    const estimateStored = waitForApi(
      page,
      "PUT",
      /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
    );
    await estimate.blur();
    await estimateStored;

    const milestone = page.getByRole("textbox", { name: "Milestone" });
    await milestone.fill("2026-09-05T12:30");
    const milestoneStored = waitForApi(
      page,
      "PUT",
      /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
    );
    await milestone.blur();
    await milestoneStored;

    const priorityStored = waitForApi(
      page,
      "PUT",
      /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
    );
    const priority = page.getByRole("button", { name: "Priority" });
    await priority.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await priorityStored;

    const approved = page.getByRole("checkbox", { name: "Approved" });
    await expect(approved).not.toBeChecked();

    const checkboxStored = waitForApi(
      page,
      "PUT",
      /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
    );
    await approved.focus();
    await page.keyboard.press("Space");
    await checkboxStored;
    await expect(approved).toBeChecked();

    const checkboxCleared = waitForApi(
      page,
      "DELETE",
      /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
    );
    await approved.click();
    await checkboxCleared;
    await expect(approved).not.toBeChecked();

    const checkboxRestored = waitForApi(
      page,
      "PUT",
      /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
    );
    await approved.click();
    await checkboxRestored;

    const cardReloaded = waitForApi(page, "GET", /^\/cards\/[^\/]+$/);
    await page.reload();
    await cardReloaded;
    await expect(
      page.getByRole("textbox", { name: "Effort notes" }),
    ).toHaveValue("  Preserve\nthese spaces  ");
    await expect(page.getByRole("textbox", { name: "Estimate" })).toHaveValue(
      "13.5",
    );
    await expect(page.getByRole("textbox", { name: "Milestone" })).toHaveValue(
      "2026-09-05T12:30",
    );
    await expect(page.getByRole("button", { name: "Priority" })).toHaveText(
      "High",
    );

    await field.fill("Discard this edit");
    await field.press("Escape");
    await expect(field).toHaveValue("  Preserve\nthese spaces  ");

    await milestone.fill("2026-09-06T09:45");
    await milestone.press("Escape");
    await expect(milestone).toHaveValue("2026-09-05T12:30");

    const valuePath = /\/api\/v1\/cards\/[^/]+\/custom-fields\/[^/]+$/;
    await page.route(valuePath, (route) =>
      route.request().method() === "DELETE" ? route.abort() : route.fallback(),
    );
    await field.fill("");
    await field.blur();
    await expect(field).toHaveValue("  Preserve\nthese spaces  ");
    await page.unroute(valuePath);

    await estimate.fill("not-a-number");
    await estimate.blur();
    await expect(estimate).toHaveValue("not-a-number");
    await expect(page.getByText("Enter a valid number.")).toBeVisible();
    await expect(page.getByText("Unable to update custom field")).toHaveCount(
      0,
    );
    await estimate.fill("13.5");

    const cardPath = new URL(page.url()).pathname;
    await page.goto(boardPath);
    const cardLink = page.locator(`a[href="${cardPath}"]`);
    await expect(cardLink.getByText("Effort notes:")).toHaveCount(0);
    await expect(cardLink.getByText("Preserve these spaces")).toHaveCount(0);
    await expect(cardLink.getByText("Estimate:")).toBeVisible();
    await expect(cardLink.getByText("Milestone:")).toBeVisible();
    await expect(cardLink.getByText("Priority:")).toBeVisible();
    const approvedBadge = cardLink
      .getByText("Approved", { exact: true })
      .locator("..");
    await expect(approvedBadge).toBeVisible();
    await expect(approvedBadge.locator("svg")).toBeVisible();

    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await page
      .getByRole("menuitem", { name: "Custom fields", exact: true })
      .click();
    await page.getByRole("menuitem").filter({ hasText: "Approved" }).click();
    const filtered = waitForApi(page, "GET", /^\/boards\/[^\/]+$/);
    await page
      .getByRole("menuitemcheckbox", { name: "Checked", exact: true })
      .filter({ visible: true })
      .click();
    await filtered;
    await expect(page.getByText("Custom fields test card")).toBeVisible();
    await expect(page.getByText("Unapproved card")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu", { name: "Filter" })).toHaveCount(0);

    await page.getByRole("button", { name: "Filter", exact: true }).click();
    const customFieldFilters = page
      .getByRole("menuitem")
      .filter({ hasText: "Custom fields" });
    await expect(
      customFieldFilters.getByText("1", { exact: true }),
    ).toBeVisible();
    await customFieldFilters.click();
    const approvedFilter = page
      .getByRole("menuitem")
      .filter({ hasText: "Approved" });
    await expect(approvedFilter.getByText("1", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await expect(page.getByRole("menu", { name: "Filter" })).toHaveCount(0);

    await board.duplicateCard("Custom fields test card");
    await expect(page.getByText("Custom fields test card")).toHaveCount(2);
    await expect(page.getByText("Approved", { exact: true })).toHaveCount(2);

    await board.makeTemplate();
    await page.goto("/boards");
    await board.createBoardFromTemplate(
      "Custom Fields Template Copy",
      "E2E Custom Fields Board",
    );
    const copiedBoardPath = new URL(page.url()).pathname;
    await expect(
      page.getByText("Custom fields test card", { exact: true }),
    ).toHaveCount(2);

    await page
      .getByText("Custom fields test card", { exact: true })
      .first()
      .click();
    await page.waitForURL(/\/cards\/[^/]+$/);
    await expect(
      page.getByRole("textbox", { name: "Effort notes" }),
    ).toHaveValue("  Preserve\nthese spaces  ");
    await expect(page.getByRole("textbox", { name: "Estimate" })).toHaveValue(
      "13.5",
    );
    await expect(page.getByRole("textbox", { name: "Milestone" })).toHaveValue(
      "2026-09-05T12:30",
    );
    await expect(
      page.getByRole("checkbox", { name: "Approved" }),
    ).toBeChecked();
    await expect(page.getByRole("button", { name: "Priority" })).toHaveText(
      "High",
    );

    const { guest, guestContext, guestPage } = await inviteGuest(page, browser);
    await page.goto(copiedBoardPath);
    await board.goToBoardMembers();
    await new BoardMembersPage(page).addMember(guest.email);
    await guestPage.goto(copiedBoardPath);
    const guestCardHref = await guestPage
      .getByText("Custom fields test card", { exact: true })
      .first()
      .locator("xpath=ancestor::a[1]")
      .getAttribute("href");
    expect(guestCardHref).toMatch(/^\/cards\/[^/]+$/);
    if (!guestCardHref) throw new Error("Could not resolve guest card URL");
    await guestPage.goto(guestCardHref);
    await guestPage.waitForURL(/\/cards\/[^/]+$/);

    await expect(
      guestPage.getByRole("heading", { name: "Custom fields" }),
    ).toHaveCount(2);
    await expect(
      guestPage.getByText("Effort notes").filter({ visible: true }),
    ).toBeVisible();
    await expect(
      guestPage.getByText("Preserve these spaces").filter({ visible: true }),
    ).toBeVisible();
    await expect(
      guestPage.getByText("Estimate").filter({ visible: true }),
    ).toBeVisible();
    await expect(
      guestPage.getByText("13.5", { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      guestPage.getByText("Milestone").filter({ visible: true }),
    ).toBeVisible();
    await expect(
      guestPage.getByText("Approved").filter({ visible: true }),
    ).toBeVisible();
    await expect(
      guestPage.getByRole("checkbox", { name: "Approved" }),
    ).toBeChecked();
    await expect(
      guestPage.getByText("Priority").filter({ visible: true }),
    ).toBeVisible();
    await expect(
      guestPage.getByText("High", { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    await expect(guestPage.getByText("Empty field")).toHaveCount(0);
    await expect(
      guestPage.getByRole("textbox", { name: "Estimate" }),
    ).toHaveCount(0);
    await expect(
      guestPage.getByRole("button", { name: "Manage custom fields" }),
    ).toHaveCount(0);

    await guestContext.close();
  },
);

test(
  "cards can be filtered by scalar custom fields",
  { tag: "@self-hosted" },
  async ({ page }) => {
    test.setTimeout(60_000);
    const user = createTestUser();
    const board = new BoardPage(page);

    await new AuthPage(page).signUp(user);
    await new SelfHostedOnboardingPage(page).createFirstWorkspace(
      "E2E Scalar Filter Workspace",
    );
    await board.createBoard("E2E Scalar Filters");
    await board.createList("To do");
    await board.createCard("Matching card");
    await board.createCard("Unmatched card");

    await page
      .getByRole("button", { name: "Board options", exact: true })
      .click();
    await page.getByRole("menuitem", { name: "Custom fields" }).click();
    const manager = page.getByRole("dialog");
    const fields: [string, string][] = [
      ["Notes", "Text"],
      ["Estimate", "Number"],
      ["Target", "Date"],
    ];
    for (const [name, type] of fields) {
      await manager.getByRole("button", { name: "Create new field" }).click();
      await manager.getByRole("textbox", { name: "Field name" }).fill(name);
      await manager
        .getByRole("combobox", { name: "Field type" })
        .selectOption({ label: type });
      const created = waitForApi(
        page,
        "POST",
        /^\/boards\/[^\/]+\/custom-fields$/,
      );
      await manager.getByRole("button", { name: "Create field" }).click();
      await created;
    }
    await manager.getByRole("button", { name: "Close" }).click();

    await board.openCard("Matching card");
    const setValue = async (name: string, value: string) => {
      const stored = waitForApi(
        page,
        "PUT",
        /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
      );
      const input = page.getByRole("textbox", { name });
      await input.fill(value);
      await input.blur();
      await stored;
    };
    await setValue("Notes", "Release candidate");
    await setValue("Estimate", "13.5");
    await setValue("Target", "2026-09-05T12:30");
    await page.getByRole("link", { name: "Close" }).click();

    const openFilter = async (fieldName: string) => {
      // Board refetches unmount the menu; wait out the preceding URL update.
      await page.waitForTimeout(200);
      await page.getByRole("button", { name: "Filter", exact: true }).click();
      await page
        .getByRole("menuitem")
        .filter({ hasText: "Custom fields" })
        .click();
      await page.getByRole("menuitem").filter({ hasText: fieldName }).click();
      await page
        .getByRole("menuitem", { name: /^(?!(?:Back|Clear filters)$)/ })
        .click();
      return page.getByRole("dialog");
    };
    const clearFilters = async () => {
      const cleared = waitForApi(page, "GET", /^\/boards\/[^\/]+$/);
      await page.getByRole("menuitem", { name: "Clear filters" }).click();
      await cleared;
      await expect(page.getByText("Unmatched card")).toBeVisible();
      await expect(
        page.getByRole("menuitem", { name: "Clear filters" }),
      ).toHaveCount(0);
    };

    let filter = await openFilter("Notes");
    await filter.getByRole("textbox", { name: "Value" }).fill("candidate");
    let filtered = waitForApi(page, "GET", /^\/boards\/[^\/]+$/);
    await filter.getByRole("button", { name: "Apply" }).click();
    await filtered;
    await expect(page.getByText("Matching card")).toBeVisible();
    await expect(page.getByText("Unmatched card")).toHaveCount(0);

    filter = await openFilter("Notes");
    await expect(filter.getByRole("textbox", { name: "Value" })).toHaveValue(
      "candidate",
    );
    filtered = waitForApi(page, "GET", /^\/boards\/[^\/]+$/);
    await filter.getByRole("button", { name: "Clear" }).click();
    await filtered;
    await expect(page.getByText("Unmatched card")).toBeVisible();

    filter = await openFilter("Estimate");
    await filter
      .getByRole("combobox", { name: "Operator" })
      .selectOption({ label: "Range" });
    await filter.getByRole("textbox", { name: "From" }).fill("13");
    await filter.getByRole("textbox", { name: "To" }).fill("14");
    filtered = waitForApi(page, "GET", /^\/boards\/[^\/]+$/);
    await filter.getByRole("button", { name: "Apply" }).click();
    await filtered;
    await expect(page.getByText("Unmatched card")).toHaveCount(0);

    await page.getByRole("button", { name: "Filter", exact: true }).click();
    const customFieldsWithEstimate = page
      .getByRole("menuitem")
      .filter({ hasText: "Custom fields" });
    await expect(
      customFieldsWithEstimate.getByText("1", { exact: true }),
    ).toBeVisible();
    await customFieldsWithEstimate.click();
    const estimateFilter = page
      .getByRole("menuitem")
      .filter({ hasText: "Estimate" });
    await expect(estimateFilter.getByText("1", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await expect(page.getByRole("menu", { name: "Filter" })).toHaveCount(0);

    filter = await openFilter("Target");
    await filter
      .getByRole("combobox", { name: "Operator" })
      .selectOption({ label: "Range" });
    await filter.getByLabel("From", { exact: true }).fill("2026-09-05");
    await filter.getByLabel("To", { exact: true }).fill("2026-09-05");
    filtered = waitForApi(page, "GET", /^\/boards\/[^\/]+$/);
    await filter.getByRole("button", { name: "Apply" }).click();
    await filtered;
    await expect(page.getByText("Matching card")).toBeVisible();
    await expect(page.getByText("Unmatched card")).toHaveCount(0);

    await page.getByRole("button", { name: "Filter", exact: true }).click();
    const customFieldsWithEstimateAndTarget = page
      .getByRole("menuitem")
      .filter({ hasText: "Custom fields" });
    await expect(
      customFieldsWithEstimateAndTarget.getByText("2", { exact: true }),
    ).toBeVisible();
    await customFieldsWithEstimateAndTarget.click();
    await expect(estimateFilter.getByText("1", { exact: true })).toBeVisible();
    const targetFilter = page
      .getByRole("menuitem")
      .filter({ hasText: "Target" });
    await expect(targetFilter.getByText("1", { exact: true })).toBeVisible();
    await clearFilters();
  },
);

test(
  "custom fields and options can be reordered and removed safely",
  { tag: "@self-hosted" },
  async ({ page }) => {
    const user = createTestUser();
    const auth = new AuthPage(page);
    const onboarding = new SelfHostedOnboardingPage(page);
    const dashboard = new DashboardPage(page);
    const board = new BoardPage(page);

    await auth.signUp(user);
    await onboarding.createFirstWorkspace("E2E Lifecycle Workspace");
    await dashboard.expectSignedInAs(user);

    await board.createBoard("E2E Custom Fields Lifecycle");
    await board.createList("To do");
    await board.createCard("Lifecycle card", "To do");

    const openManager = async () => {
      await page
        .getByRole("button", { name: "Board options", exact: true })
        .click();
      await page.getByRole("menuitem", { name: "Custom fields" }).click();
      return page.getByRole("dialog");
    };

    await page.evaluate(() => localStorage.setItem("theme", "light"));
    await page.reload();
    const lightDialog = await openManager();
    const lightBackdrop = lightDialog
      .locator("div.fixed.inset-0.transition-opacity")
      .first();
    await expect(lightBackdrop).toHaveCSS(
      "background-color",
      /^(?:rgba\(0, 0, 0, 0\.4\)|oklab\(0 0 0 \/ 0\.4\))$/,
    );
    await lightDialog.getByRole("button", { name: "Close" }).click();

    await page.evaluate(() => localStorage.setItem("theme", "dark"));
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.setViewportSize({ width: 390, height: 844 });

    const dialog = await openManager();
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox).not.toBeNull();
    expect(dialogBox?.x).toBeGreaterThanOrEqual(0);
    expect(dialogBox ? dialogBox.x + dialogBox.width : 0).toBeLessThanOrEqual(
      390,
    );
    const addField = async (
      name: string,
      type: string,
      options: string[] = [],
    ) => {
      await dialog.getByRole("button", { name: "Create new field" }).click();
      await dialog.getByRole("textbox", { name: "Field name" }).fill(name);
      await dialog
        .getByRole("combobox", { name: "Field type" })
        .selectOption({ label: type });
      for (const option of options) {
        await dialog.getByPlaceholder("New option").fill(option);
        await dialog.getByRole("button", { name: "Add", exact: true }).click();
      }
      const definitionCreated = waitForApi(
        page,
        "POST",
        /^\/boards\/[^\/]+\/custom-fields$/,
      );
      await dialog.getByRole("button", { name: "Create field" }).click();
      await definitionCreated;
    };

    await addField("Notes", "Text");
    await addField("Priority", "Choice", ["Low", "High"]);

    let priorityField = dialog.locator("section").nth(1);
    await priorityField.getByRole("button", { name: "Priority" }).click();
    await priorityField
      .getByRole("textbox", { name: "Field name" })
      .fill("Discarded name");
    await priorityField.getByRole("button", { name: "Cancel" }).click();
    await priorityField.getByRole("button", { name: "Priority" }).click();
    await expect(
      priorityField.getByRole("textbox", { name: "Field name" }),
    ).toHaveValue("Priority");
    await priorityField
      .getByRole("button", { name: "Option colour" })
      .first()
      .click();
    await page.getByRole("option", { name: "Blue" }).click();

    const fieldsReordered = waitForApi(
      page,
      "PUT",
      /^\/boards\/[^\/]+\/custom-fields\/order$/,
    );
    await priorityField.getByRole("button", { name: "Move field up" }).click();
    await fieldsReordered;
    await expect(
      dialog.locator("section").first().getByRole("button", {
        name: "Priority",
      }),
    ).toBeVisible();

    priorityField = dialog.locator("section").first();
    await priorityField
      .getByRole("button", { name: "Move option up" })
      .nth(1)
      .click();
    await expect(
      priorityField.getByRole("textbox", { name: "Option name" }).first(),
    ).toHaveValue("High");
    const definitionSaved = waitForApi(
      page,
      "PUT",
      /^\/custom-fields\/[^\/]+\/configuration$/,
    );
    await priorityField.getByRole("button", { name: "Save" }).click();
    await definitionSaved;

    await dialog.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Filter", exact: true }).click();
    await page
      .getByRole("menuitem", { name: "Custom fields", exact: true })
      .click();
    const notesFilterGroup = page
      .getByRole("menuitem")
      .filter({ hasText: "Notes" });
    await notesFilterGroup.focus();
    await page.keyboard.press("Enter");
    const setFilter = page.getByRole("menuitem", { name: "Set filter" });
    await setFilter.focus();
    await page.keyboard.press("Enter");
    const filterDialog = page.getByRole("dialog");
    const filterDialogBox = await filterDialog.boundingBox();
    expect(filterDialogBox).not.toBeNull();
    expect(filterDialogBox?.x).toBeGreaterThanOrEqual(0);
    expect(
      filterDialogBox ? filterDialogBox.x + filterDialogBox.width : 0,
    ).toBeLessThanOrEqual(390);
    await page.keyboard.press("Escape");
    await expect(filterDialog).toHaveCount(0);

    await page.setViewportSize({ width: 1280, height: 900 });
    const boardPath = new URL(page.url()).pathname;
    await board.openCard("Lifecycle card");
    const valueStored = waitForApi(
      page,
      "PUT",
      /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
    );
    await page.getByRole("button", { name: "Priority" }).click();
    await page.getByRole("option", { name: "Low" }).click();
    await valueStored;

    await page.goto(boardPath);
    const reopenedDialog = await openManager();
    priorityField = reopenedDialog.locator("section").first();
    await priorityField.getByRole("button", { name: "Priority" }).click();
    await priorityField
      .getByRole("button", { name: "Remove option" })
      .nth(1)
      .click();
    const optionArchived = waitForApi(
      page,
      "PUT",
      /^\/custom-fields\/[^\/]+\/configuration$/,
    );
    const definitionsRefetched = waitForApi(
      page,
      "GET",
      /^\/boards\/[^\/]+\/custom-fields$/,
    );
    await priorityField.getByRole("button", { name: "Save" }).click();
    await optionArchived;
    await definitionsRefetched;
    const priorityToggle = priorityField.getByRole("button", {
      name: "Priority",
    });
    await expect(priorityToggle).toHaveAttribute("aria-expanded", "false");
    await priorityToggle.click();
    await expect(priorityToggle).toHaveAttribute("aria-expanded", "true");
    await expect(
      priorityField.getByRole("textbox", { name: "Option name" }),
    ).toHaveCount(1);
    await expect(
      priorityField.getByRole("textbox", { name: "Option name" }),
    ).toHaveValue("High");
    await expect(
      priorityField.getByText("Archived options: Low"),
    ).toBeVisible();

    const notesField = reopenedDialog.locator("section").nth(1);
    await notesField.getByRole("button", { name: "Notes" }).click();
    await notesField.getByRole("button", { name: "Delete field" }).click();
    const fieldArchived = waitForApi(
      page,
      "DELETE",
      /^\/custom-fields\/[^\/]+$/,
    );
    await notesField
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await fieldArchived;
    await expect(reopenedDialog.locator("section")).toHaveCount(2);
    await expect(
      reopenedDialog.getByRole("button", { name: "Priority" }),
    ).toBeVisible();
    await reopenedDialog.getByRole("button", { name: "Close" }).click();

    await board.openCard("Lifecycle card");
    const priority = page.getByRole("button", { name: "Priority" });
    await expect(priority).toHaveText("Low (Archived)");
    const valueCleared = waitForApi(
      page,
      "DELETE",
      /^\/cards\/[^\/]+\/custom-fields\/[^\/]+$/,
    );
    await priority.click();
    await page.getByRole("option", { name: "Not set" }).click();
    const clearResponse = await valueCleared;
    expect(
      clearResponse.ok(),
      `${clearResponse.request().postData()}\n${await clearResponse.text()}`,
    ).toBeTruthy();
    await priority.click();
    await expect(page.getByRole("option", { name: /Low/ })).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Notes" })).toHaveCount(0);
  },
);
