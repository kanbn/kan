import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import * as boardRepo from "@kan/db/repository/board.repo";
import * as cardRepo from "@kan/db/repository/card.repo";
import * as customFieldImportRepo from "@kan/db/repository/custom-field-import.repo";
import * as customFieldRepo from "@kan/db/repository/custom-field.repo";
import {
  boards,
  cardCustomFieldValues,
  cards,
  customFieldDefaultValues,
  customFieldMappings,
  customFieldOptionMappings,
  customFieldOptions,
  customFields,
  lists,
} from "@kan/db/schema";

import type { TestDbClient } from "./test-db";
import { createTestDb, seedTestData } from "./test-db";

describe("custom field repository integration tests", () => {
  let db: TestDbClient;
  let actorUserId: string;
  let boardId: number;
  let boardPublicId: string;
  let cardId: number;
  let cardPublicId: string;

  beforeEach(async () => {
    db = await createTestDb();
    const { user, workspace } = await seedTestData(db);
    actorUserId = user.id;

    const [board] = await db
      .insert(boards)
      .values({
        publicId: "board0000001",
        name: "Test board",
        slug: "test-board",
        workspaceId: workspace.id,
        createdBy: actorUserId,
      })
      .returning();
    boardId = board!.id;
    boardPublicId = board!.publicId;

    const [list] = await db
      .insert(lists)
      .values({
        publicId: "list00000001",
        name: "Test list",
        position: "a0",
        boardId: board!.id,
        createdBy: actorUserId,
      })
      .returning();

    const [card] = await db
      .insert(cards)
      .values({
        publicId: "card00000001",
        title: "Test card",
        position: "a0",
        listId: list!.id,
        createdBy: actorUserId,
      })
      .returning();
    cardId = card!.id;
    cardPublicId = card!.publicId;
  });

  const createField = (
    type: "text" | "number" | "date" | "checkbox" | "select",
    name: string = type,
  ) =>
    customFieldRepo.createDefinition(db, {
      boardPublicId,
      name,
      type,
      showOnCard: true,
      actorUserId,
      ...(type === "select"
        ? {
            options: [
              { name: "Low", colourCode: "#00ff00" },
              { name: "High", colourCode: "#ff0000" },
            ],
          }
        : {}),
    });

  it("creates ordered definitions and select options", async () => {
    await createField("text", "Customer");
    await createField("select", "Priority");

    const definitions = await customFieldRepo.listDefinitionsByBoardPublicId(
      db,
      boardPublicId,
    );

    expect(definitions).toMatchObject([
      {
        name: "Customer",
        type: "text",
        position: 0,
        sectionLabel: null,
        placement: "sidebar",
        options: [],
      },
      {
        name: "Priority",
        type: "select",
        position: 1,
        options: [
          { name: "Low", position: 0, colourCode: "#00ff00" },
          { name: "High", position: 1, colourCode: "#ff0000" },
        ],
      },
    ]);
  });

  it("stores field metadata and typed defaults", async () => {
    const text = await createField("text", "Customer");
    const select = await createField("select", "Priority");

    await customFieldRepo.updateDefinition(db, {
      fieldPublicId: text.publicId,
      description: "Used by the triage team",
      placeholder: "Customer name",
      sectionLabel: "Commercial",
      placement: "main",
      showEmptyOnCard: true,
      defaultValue: { type: "text", value: "Acme" },
      actorUserId,
    });
    await customFieldRepo.updateDefinition(db, {
      fieldPublicId: select.publicId,
      defaultValue: {
        type: "select",
        optionPublicId: select.options[1]!.publicId,
      },
      actorUserId,
    });

    await expect(
      customFieldRepo.listDefinitionsByBoardPublicId(db, boardPublicId),
    ).resolves.toMatchObject([
      {
        description: "Used by the triage team",
        placeholder: "Customer name",
        sectionLabel: "Commercial",
        placement: "main",
        showEmptyOnCard: true,
        defaultValue: { type: "text", value: "Acme" },
      },
      {
        defaultValue: {
          type: "select",
          optionPublicId: select.options[1]!.publicId,
        },
      },
    ]);

    await expect(
      customFieldRepo.updateDefinition(db, {
        fieldPublicId: select.publicId,
        defaultValue: { type: "text", value: "invalid" },
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "FIELD_TYPE_MISMATCH" });
    await expect(
      customFieldRepo.updateDefinition(db, {
        fieldPublicId: select.publicId,
        placeholder: "Select placeholders are unsupported",
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "FIELD_METADATA_INVALID" });

    await customFieldRepo.archiveOption(db, {
      optionPublicId: select.options[1]!.publicId,
      actorUserId,
    });
    expect(
      (
        await customFieldRepo.listDefinitionsByBoardPublicId(db, boardPublicId)
      )[1]?.defaultValue,
    ).toBeNull();
    await expect(
      db.select().from(customFieldDefaultValues),
    ).resolves.toHaveLength(1);
  });

  it("atomically saves definition drafts and preserves archived option values", async () => {
    const select = await createField("select", "Priority");
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: select.publicId,
      value: {
        type: "select",
        optionPublicId: select.options[1]!.publicId,
      },
      actorUserId,
    });

    await customFieldRepo.saveDefinition(db, {
      fieldPublicId: select.publicId,
      name: "Delivery priority",
      description: "Used by delivery",
      placeholder: null,
      sectionLabel: "Planning",
      placement: "main",
      showOnCard: false,
      showEmptyOnCard: true,
      defaultValue: { type: "select", optionKey: "new:urgent" },
      options: [
        {
          key: select.options[0]!.publicId,
          publicId: select.options[0]!.publicId,
          name: "Low priority",
          colourCode: null,
        },
        {
          key: "new:urgent",
          name: "Urgent",
          colourCode: "#dc2626",
        },
      ],
      actorUserId,
    });

    const [definition] = await customFieldRepo.listDefinitionsByBoardPublicId(
      db,
      boardPublicId,
    );
    const urgent = definition!.options.find(({ name }) => name === "Urgent");
    expect(definition).toMatchObject({
      name: "Delivery priority",
      description: "Used by delivery",
      sectionLabel: "Planning",
      placement: "main",
      showOnCard: false,
      showEmptyOnCard: true,
      defaultValue: {
        type: "select",
        optionPublicId: urgent!.publicId,
      },
    });
    expect(definition!.options).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Low priority",
          colourCode: null,
          position: 0,
          deletedAt: null,
        }),
        expect.objectContaining({
          name: "High",
          deletedAt: expect.any(Date),
        }),
        expect.objectContaining({
          name: "Urgent",
          colourCode: "#dc2626",
          position: 1,
          deletedAt: null,
        }),
      ]),
    );
    await expect(
      customFieldRepo.listValuesByCardPublicId(db, cardPublicId),
    ).resolves.toEqual([
      expect.objectContaining({
        optionPublicId: select.options[1]!.publicId,
        optionArchivedAt: expect.any(Date),
      }),
    ]);
  });

  it("applies defaults and explicit custom field values when creating cards", async () => {
    const text = await createField("text", "Customer");
    const checkbox = await createField("checkbox", "Approved");
    const select = await createField("select", "Priority");
    await customFieldRepo.updateDefinition(db, {
      fieldPublicId: text.publicId,
      defaultValue: { type: "text", value: "Acme" },
      actorUserId,
    });
    await customFieldRepo.updateDefinition(db, {
      fieldPublicId: checkbox.publicId,
      defaultValue: { type: "checkbox", value: true },
      actorUserId,
    });
    await customFieldRepo.updateDefinition(db, {
      fieldPublicId: select.publicId,
      defaultValue: {
        type: "select",
        optionPublicId: select.options[0]!.publicId,
      },
      actorUserId,
    });
    const [list] = await db
      .select({ id: lists.id, workspaceId: boards.workspaceId })
      .from(lists)
      .innerJoin(boards, eq(lists.boardId, boards.id))
      .where(eq(lists.boardId, boardId));

    const created = await cardRepo.create(db, {
      title: "Created with fields",
      description: null,
      createdBy: actorUserId,
      listId: list!.id,
      workspaceId: list!.workspaceId,
      position: "end",
      customFieldValues: [
        {
          fieldPublicId: text.publicId,
          value: { type: "text", value: "Globex" },
        },
        { fieldPublicId: checkbox.publicId, value: null },
      ],
    });

    await expect(
      customFieldRepo.listValuesByCardPublicId(db, created.publicId),
    ).resolves.toMatchObject([
      { fieldPublicId: text.publicId, textValue: "Globex" },
      {
        fieldPublicId: select.publicId,
        optionPublicId: select.options[0]!.publicId,
      },
    ]);
  });

  it("rolls back card creation when an initial value is invalid", async () => {
    const text = await createField("text", "Customer");
    const [list] = await db
      .select({ id: lists.id, workspaceId: boards.workspaceId })
      .from(lists)
      .innerJoin(boards, eq(lists.boardId, boards.id))
      .where(eq(lists.boardId, boardId));

    await expect(
      cardRepo.create(db, {
        title: "Invalid card",
        description: null,
        createdBy: actorUserId,
        listId: list!.id,
        workspaceId: list!.workspaceId,
        position: "end",
        customFieldValues: [
          {
            fieldPublicId: text.publicId,
            value: { type: "checkbox", value: true },
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "FIELD_TYPE_MISMATCH" });
    await expect(db.select().from(cards)).resolves.toHaveLength(1);
  });

  it("bulk imports definitions, options and typed card values", async () => {
    const selectedDate = new Date("2026-09-05T12:30:00.000Z");
    const result = await customFieldImportRepo.importBoardCustomFields(db, {
      boardId,
      actorUserId,
      definitions: [
        {
          sourceId: "field-text",
          name: "Customer",
          type: "text",
          showOnCard: true,
          options: [],
        },
        {
          sourceId: "field-number",
          name: "Amount",
          type: "number",
          showOnCard: true,
          options: [],
        },
        {
          sourceId: "field-date",
          name: "Due date",
          type: "date",
          showOnCard: false,
          options: [],
        },
        {
          sourceId: "field-checkbox",
          name: "Approved",
          type: "checkbox",
          showOnCard: true,
          options: [],
        },
        {
          sourceId: "field-select",
          name: "Priority",
          type: "select",
          showOnCard: true,
          options: [
            {
              sourceId: "option-low",
              name: "Low",
              colourCode: "#00ff00",
            },
            {
              sourceId: "option-high",
              name: "High",
              colourCode: "#ff0000",
            },
          ],
        },
      ],
      values: [
        {
          cardId,
          fieldSourceId: "field-text",
          value: { type: "text", value: "Acme" },
        },
        {
          cardId,
          fieldSourceId: "field-number",
          value: { type: "number", value: "13.50" },
        },
        {
          cardId,
          fieldSourceId: "field-date",
          value: { type: "date", value: selectedDate },
        },
        {
          cardId,
          fieldSourceId: "field-checkbox",
          value: { type: "checkbox", value: false },
        },
        {
          cardId,
          fieldSourceId: "field-select",
          value: { type: "select", optionSourceId: "option-high" },
        },
      ],
    });

    expect(result).toEqual({
      definitionsCreated: 5,
      optionsCreated: 2,
      valuesCreated: 5,
    });
    expect(
      await customFieldRepo.listDefinitionsByBoardPublicId(db, boardPublicId),
    ).toMatchObject([
      { name: "Customer", type: "text", position: 0 },
      { name: "Amount", type: "number", position: 1 },
      { name: "Due date", type: "date", position: 2, showOnCard: false },
      { name: "Approved", type: "checkbox", position: 3 },
      {
        name: "Priority",
        type: "select",
        position: 4,
        options: [
          { name: "Low", position: 0 },
          { name: "High", position: 1 },
        ],
      },
    ]);
    expect(
      await customFieldRepo.listValuesByCardPublicId(db, cardPublicId),
    ).toMatchObject([
      { fieldType: "text", textValue: "Acme" },
      { fieldType: "number", numberValue: "13.50" },
      { fieldType: "date", dateValue: selectedDate },
      { fieldType: "checkbox", checkboxValue: false },
      { fieldType: "select", optionName: "High" },
    ]);
  });

  it("rolls back a bulk import with a mismatched select option", async () => {
    await expect(
      customFieldImportRepo.importBoardCustomFields(db, {
        boardId,
        actorUserId,
        definitions: [
          {
            sourceId: "field-first",
            name: "First",
            type: "select",
            showOnCard: true,
            options: [
              {
                sourceId: "option-first",
                name: "First",
                colourCode: null,
              },
            ],
          },
          {
            sourceId: "field-second",
            name: "Second",
            type: "select",
            showOnCard: true,
            options: [],
          },
        ],
        values: [
          {
            cardId,
            fieldSourceId: "field-second",
            value: { type: "select", optionSourceId: "option-first" },
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "OPTION_NOT_FOUND" });

    expect(
      await customFieldRepo.listDefinitionsByBoardPublicId(db, boardPublicId),
    ).toEqual([]);
  });

  it("reorders complete field and option sets atomically", async () => {
    const text = await createField("text", "Customer");
    const select = await createField("select", "Priority");

    await customFieldRepo.reorderDefinitions(db, {
      boardPublicId,
      fieldPublicIds: [select.publicId, text.publicId],
      actorUserId,
    });
    await customFieldRepo.reorderOptions(db, {
      fieldPublicId: select.publicId,
      optionPublicIds: [
        select.options[1]!.publicId,
        select.options[0]!.publicId,
      ],
      actorUserId,
    });

    const definitions = await customFieldRepo.listDefinitionsByBoardPublicId(
      db,
      boardPublicId,
    );
    expect(definitions.map((field) => field.publicId)).toEqual([
      select.publicId,
      text.publicId,
    ]);
    expect(definitions[0]!.options.map((option) => option.name)).toEqual([
      "High",
      "Low",
    ]);

    await expect(
      customFieldRepo.reorderDefinitions(db, {
        boardPublicId,
        fieldPublicIds: [text.publicId],
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "ORDER_INVALID" });
    expect(
      (
        await customFieldRepo.listDefinitionsByBoardPublicId(db, boardPublicId)
      ).map((field) => field.publicId),
    ).toEqual([select.publicId, text.publicId]);

    await expect(
      customFieldRepo.reorderOptions(db, {
        fieldPublicId: select.publicId,
        optionPublicIds: [select.options[0]!.publicId],
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "ORDER_INVALID" });
    expect(
      (
        await customFieldRepo.listDefinitionsByBoardPublicId(db, boardPublicId)
      )[0]!.options.map((option) => option.name),
    ).toEqual(["High", "Low"]);
  });

  it("stores, updates, lists, and clears every supported value type", async () => {
    const text = await createField("text");
    const number = await createField("number");
    const date = await createField("date");
    const checkbox = await createField("checkbox");
    const select = await createField("select");
    const selectedOption = select.options[1]!;
    const selectedDate = new Date("2026-09-04T12:30:00.000Z");

    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: text.publicId,
      value: { type: "text", value: "Acme" },
      actorUserId,
    });
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: number.publicId,
      value: { type: "number", value: "13.5" },
      actorUserId,
    });
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: date.publicId,
      value: { type: "date", value: selectedDate },
      actorUserId,
    });
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: checkbox.publicId,
      value: { type: "checkbox", value: false },
      actorUserId,
    });
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: select.publicId,
      value: { type: "select", optionPublicId: selectedOption.publicId },
      actorUserId,
    });

    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: text.publicId,
      value: { type: "text", value: "Globex" },
      actorUserId,
    });

    const values = await customFieldRepo.listValuesByCardPublicId(
      db,
      cardPublicId,
    );
    expect(values).toHaveLength(5);
    expect(values).toMatchObject([
      { fieldType: "text", textValue: "Globex" },
      { fieldType: "number", numberValue: "13.5" },
      { fieldType: "date", dateValue: selectedDate },
      { fieldType: "checkbox", checkboxValue: false },
      {
        fieldType: "select",
        optionPublicId: selectedOption.publicId,
        optionName: "High",
      },
    ]);

    expect(
      await customFieldRepo.clearCardValue(db, {
        cardPublicId,
        fieldPublicId: text.publicId,
      }),
    ).toEqual({ cleared: true });
    expect(
      await customFieldRepo.clearCardValue(db, {
        cardPublicId,
        fieldPublicId: text.publicId,
      }),
    ).toEqual({ cleared: false });
  });

  it("copies active custom field values when duplicating a card", async () => {
    const text = await createField("text", "Customer");
    const select = await createField("select", "Priority");
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: text.publicId,
      value: { type: "text", value: "Acme" },
      actorUserId,
    });
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: select.publicId,
      value: { type: "select", optionPublicId: select.options[1]!.publicId },
      actorUserId,
    });
    await customFieldRepo.deleteDefinition(db, {
      fieldPublicId: text.publicId,
      actorUserId,
    });

    const [source] = await db
      .select({ listId: cards.listId, workspaceId: boards.workspaceId })
      .from(cards)
      .innerJoin(lists, eq(cards.listId, lists.id))
      .innerJoin(boards, eq(lists.boardId, boards.id))
      .where(eq(cards.publicId, cardPublicId));
    const targetCard = await cardRepo.create(db, {
      title: "Duplicated card",
      description: null,
      listId: source!.listId,
      workspaceId: source!.workspaceId,
      position: "end",
      createdBy: actorUserId,
      copyCustomFieldsFrom: { cardPublicId, boardId },
    });
    await expect(
      customFieldRepo.listValuesByCardPublicId(db, targetCard.publicId),
    ).resolves.toMatchObject([
      {
        fieldPublicId: select.publicId,
        optionPublicId: select.options[1]!.publicId,
      },
    ]);
  });

  it("rolls back a cross-board duplicate with values and uses destination defaults when copying is disabled", async () => {
    const sourceField = await createField("text");
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: sourceField.publicId,
      value: { type: "text", value: "Source value" },
      actorUserId,
    });
    const [scope] = await db
      .select({ workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.id, boardId));
    const [targetBoard] = await db
      .insert(boards)
      .values({
        publicId: "board0000002",
        name: "Destination",
        slug: "destination",
        workspaceId: scope!.workspaceId,
        createdBy: actorUserId,
      })
      .returning();
    const [targetList] = await db
      .insert(lists)
      .values({
        publicId: "list00000002",
        name: "Destination list",
        position: "a0",
        boardId: targetBoard!.id,
        createdBy: actorUserId,
      })
      .returning();
    const destinationField = await customFieldRepo.createDefinition(db, {
      boardPublicId: targetBoard!.publicId,
      name: "Reference",
      type: "text",
      showOnCard: true,
      actorUserId,
    });
    await customFieldRepo.updateDefinition(db, {
      fieldPublicId: destinationField.publicId,
      defaultValue: { type: "text", value: "Destination default" },
      actorUserId,
    });
    const duplicate = {
      title: "Duplicated card",
      description: null,
      listId: targetList!.id,
      workspaceId: scope!.workspaceId,
      position: "end" as const,
      createdBy: actorUserId,
    };
    await expect(
      cardRepo.create(db, {
        ...duplicate,
        copyCustomFieldsFrom: { cardPublicId, boardId },
      }),
    ).rejects.toMatchObject({ code: "CROSS_BOARD_COPY_UNSUPPORTED" });
    await expect(
      db.select().from(cards).where(eq(cards.listId, targetList!.id)),
    ).resolves.toEqual([]);

    const created = await cardRepo.create(db, duplicate);
    expect(created.cardNumber).toBe(1);
    await expect(
      customFieldRepo.listValuesByCardPublicId(db, created.publicId),
    ).resolves.toMatchObject([
      {
        fieldPublicId: destinationField.publicId,
        textValue: "Destination default",
      },
    ]);
  });

  it("maps values transactionally when cards move between boards", async () => {
    const text = await createField("text", "Customer");
    const select = await createField("select", "Priority");
    await customFieldRepo.updateDefinition(db, {
      fieldPublicId: text.publicId,
      description: "Billing customer",
      placeholder: "Customer name",
      sectionLabel: "Billing",
      placement: "main",
      defaultValue: { type: "text", value: "Unknown" },
      actorUserId,
    });
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: text.publicId,
      value: { type: "text", value: "Acme" },
      actorUserId,
    });
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: select.publicId,
      value: { type: "select", optionPublicId: select.options[1]!.publicId },
      actorUserId,
    });

    const [sourceBoard] = await db
      .select({ id: boards.id, workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.publicId, boardPublicId));
    const [sourceList] = await db
      .select({ id: lists.id })
      .from(lists)
      .where(eq(lists.boardId, sourceBoard!.id));
    const [secondCard] = await db
      .insert(cards)
      .values({
        publicId: "card00000008",
        title: "Second source card",
        position: "a1",
        listId: sourceList!.id,
        createdBy: actorUserId,
      })
      .returning();
    await customFieldRepo.setCardValue(db, {
      cardPublicId: secondCard!.publicId,
      fieldPublicId: select.publicId,
      value: { type: "select", optionPublicId: select.options[1]!.publicId },
      actorUserId,
    });

    const [targetBoard] = await db
      .insert(boards)
      .values({
        publicId: "board0000008",
        name: "Target board",
        slug: "target-board",
        workspaceId: sourceBoard!.workspaceId,
        createdBy: actorUserId,
      })
      .returning();
    const [targetList] = await db
      .insert(lists)
      .values({
        publicId: "list00000008",
        name: "Target list",
        position: "a0",
        boardId: targetBoard!.id,
        createdBy: actorUserId,
      })
      .returning();
    const targetSelect = await customFieldRepo.createDefinition(db, {
      boardPublicId: targetBoard!.publicId,
      name: "Priority",
      type: "select",
      showOnCard: true,
      actorUserId,
      options: [{ name: "High", colourCode: "#0000ff" }],
    });

    const move = (cardId: number) =>
      cardRepo.reorder(db, {
        cardId,
        newListId: targetList!.id,
        slot: {},
        actorUserId,
      });

    const [firstCard] = await db
      .select({ id: cards.id })
      .from(cards)
      .where(eq(cards.publicId, cardPublicId));
    await expect(move(firstCard!.id)).resolves.toMatchObject({
      id: firstCard!.id,
    });

    const firstMappings = await db.select().from(customFieldMappings);
    const firstOptionMappings = await db
      .select()
      .from(customFieldOptionMappings);
    expect(firstMappings).toHaveLength(2);
    expect(firstOptionMappings).toHaveLength(1);

    await db
      .update(customFields)
      .set({ name: "Renamed priority" })
      .where(eq(customFields.publicId, targetSelect.publicId));
    await db
      .update(customFieldOptions)
      .set({ name: "Renamed high" })
      .where(
        eq(customFieldOptions.publicId, targetSelect.options[0]!.publicId),
      );

    await expect(move(secondCard!.id)).resolves.toMatchObject({
      id: secondCard!.id,
    });
    expect(
      await db
        .select({ id: customFields.id })
        .from(customFields)
        .where(eq(customFields.boardId, targetBoard!.id)),
    ).toHaveLength(2);
    const targetDefinitions =
      await customFieldRepo.listDefinitionsByBoardPublicId(
        db,
        targetBoard!.publicId,
      );
    expect(
      targetDefinitions.find((field) => field.type === "text"),
    ).toMatchObject({
      description: "Billing customer",
      placeholder: "Customer name",
      sectionLabel: "Billing",
      placement: "main",
      defaultValue: { type: "text", value: "Unknown" },
    });

    const movedSelectValues = await db
      .select({
        cardId: cardCustomFieldValues.cardId,
        fieldId: cardCustomFieldValues.customFieldId,
        optionId: cardCustomFieldValues.optionId,
      })
      .from(cardCustomFieldValues)
      .where(eq(cardCustomFieldValues.fieldType, "select"));
    expect(new Set(movedSelectValues.map((value) => value.fieldId)).size).toBe(
      1,
    );
    expect(new Set(movedSelectValues.map((value) => value.optionId)).size).toBe(
      1,
    );
  });

  it("rolls back an ambiguous cross-board field mapping", async () => {
    const field = await createField("text", "Customer");
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: field.publicId,
      value: { type: "text", value: "Acme" },
      actorUserId,
    });
    const [sourceCard] = await db
      .select({ id: cards.id, listId: cards.listId, title: cards.title })
      .from(cards)
      .where(eq(cards.publicId, cardPublicId));
    const [sourceBoard] = await db
      .select({ workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.publicId, boardPublicId));
    const [targetBoard] = await db
      .insert(boards)
      .values({
        publicId: "board0000007",
        name: "Ambiguous target",
        slug: "ambiguous-target",
        workspaceId: sourceBoard!.workspaceId,
        createdBy: actorUserId,
      })
      .returning();
    const [targetList] = await db
      .insert(lists)
      .values({
        publicId: "list00000007",
        name: "Target list",
        position: "a0",
        boardId: targetBoard!.id,
        createdBy: actorUserId,
      })
      .returning();
    await customFieldRepo.createDefinition(db, {
      boardPublicId: targetBoard!.publicId,
      name: "Customer",
      type: "text",
      showOnCard: true,
      actorUserId,
    });
    await customFieldRepo.createDefinition(db, {
      boardPublicId: targetBoard!.publicId,
      name: "Customer",
      type: "text",
      showOnCard: true,
      actorUserId,
    });

    await expect(
      cardRepo.reorder(db, {
        cardId: sourceCard!.id,
        newListId: targetList!.id,
        slot: {},
        actorUserId,
        updates: { title: "Rejected move" },
      }),
    ).rejects.toMatchObject({ code: "FIELD_MAPPING_AMBIGUOUS" });

    const [storedCard] = await db
      .select({ listId: cards.listId, title: cards.title })
      .from(cards)
      .where(eq(cards.id, sourceCard!.id));
    expect(storedCard).toEqual({
      listId: sourceCard!.listId,
      title: sourceCard!.title,
    });
    expect(await db.select().from(customFieldMappings)).toEqual([]);
  });

  it("rejects mismatched field types and options from another field", async () => {
    const text = await createField("text");
    const firstSelect = await createField("select", "First select");
    const secondSelect = await createField("select", "Second select");

    await expect(
      customFieldRepo.setCardValue(db, {
        cardPublicId,
        fieldPublicId: text.publicId,
        value: { type: "number", value: "1" },
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "FIELD_TYPE_MISMATCH" });

    await expect(
      customFieldRepo.setCardValue(db, {
        cardPublicId,
        fieldPublicId: firstSelect.publicId,
        value: {
          type: "select",
          optionPublicId: secondSelect.options[0]!.publicId,
        },
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "OPTION_NOT_FOUND" });
  });

  it("rejects a field from another board", async () => {
    const field = await createField("text");
    const [currentBoard] = await db
      .select({ id: boards.id, workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.publicId, boardPublicId));
    const [otherBoard] = await db
      .insert(boards)
      .values({
        publicId: "board0000002",
        name: "Other board",
        slug: "other-board",
        workspaceId: currentBoard!.workspaceId,
        createdBy: actorUserId,
      })
      .returning();
    const [otherList] = await db
      .insert(lists)
      .values({
        publicId: "list00000002",
        name: "Other list",
        position: "a0",
        boardId: otherBoard!.id,
        createdBy: actorUserId,
      })
      .returning();
    const [otherCard] = await db
      .insert(cards)
      .values({
        publicId: "card00000002",
        title: "Other card",
        position: "a0",
        listId: otherList!.id,
        createdBy: actorUserId,
      })
      .returning();

    await expect(
      customFieldRepo.setCardValue(db, {
        cardPublicId: otherCard!.publicId,
        fieldPublicId: field.publicId,
        value: { type: "text", value: "Cross-board value" },
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "FIELD_NOT_FOUND" });
  });

  it("keeps archived option values readable but prevents selecting them", async () => {
    const select = await createField("select");
    const option = select.options[0]!;
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: select.publicId,
      value: { type: "select", optionPublicId: option.publicId },
      actorUserId,
    });

    await customFieldRepo.archiveOption(db, {
      optionPublicId: option.publicId,
      actorUserId,
    });

    const values = await customFieldRepo.listValuesByCardPublicId(
      db,
      cardPublicId,
    );
    expect(values[0]).toMatchObject({
      optionName: "Low",
      optionPublicId: option.publicId,
    });
    expect(values[0]!.optionArchivedAt).toBeInstanceOf(Date);

    await expect(
      customFieldRepo.setCardValue(db, {
        cardPublicId,
        fieldPublicId: select.publicId,
        value: { type: "select", optionPublicId: option.publicId },
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "OPTION_NOT_FOUND" });

    await expect(
      customFieldRepo.clearCardValue(db, {
        cardPublicId,
        fieldPublicId: select.publicId,
      }),
    ).resolves.toEqual({ cleared: true });
  });

  it("clones definitions, defaults and archived option values from a board snapshot", async () => {
    const field = await createField("select", "Priority");
    const [archived, defaultOption] = field.options;
    await customFieldRepo.updateDefinition(db, {
      fieldPublicId: field.publicId,
      defaultValue: { type: "select", optionPublicId: defaultOption!.publicId },
      actorUserId,
    });
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: field.publicId,
      value: { type: "select", optionPublicId: archived!.publicId },
      actorUserId,
    });
    await customFieldRepo.archiveOption(db, {
      optionPublicId: archived!.publicId,
      actorUserId,
    });
    const [scope] = await db
      .select({ workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.id, boardId));
    const projection = await customFieldRepo.getBoardProjection(
      db,
      boardPublicId,
      [cardPublicId],
    );
    const template = await boardRepo.createFromSnapshot(db, {
      source: {
        name: "Template",
        labels: [],
        customFields: projection.definitions,
        lists: [
          {
            name: "Template list",
            index: 0,
            cards: [
              {
                title: "Template card",
                description: null,
                index: 0,
                labelPublicIds: [],
                customFieldValues:
                  projection.valuesByCardPublicId[cardPublicId],
              },
            ],
          },
        ],
      },
      workspaceId: scope!.workspaceId,
      createdBy: actorUserId,
      slug: "template",
      type: "template",
      sourceBoardId: boardId,
    });
    const [copiedDefinition] =
      await customFieldRepo.listDefinitionsByBoardPublicId(
        db,
        template.publicId,
      );
    expect(copiedDefinition!.publicId).not.toBe(field.publicId);
    expect(copiedDefinition!.defaultValue).toEqual({
      type: "select",
      optionPublicId: copiedDefinition!.options[1]!.publicId,
    });
    expect(copiedDefinition!.options[0]!.deletedAt).toBeInstanceOf(Date);
    const [copiedCard] = await db
      .select({ publicId: cards.publicId })
      .from(cards)
      .innerJoin(lists, eq(cards.listId, lists.id))
      .where(eq(lists.boardId, template.id));
    await expect(
      customFieldRepo.listValuesByCardPublicId(db, copiedCard!.publicId),
    ).resolves.toMatchObject([
      {
        fieldPublicId: copiedDefinition!.publicId,
        optionPublicId: copiedDefinition!.options[0]!.publicId,
      },
    ]);
    expect(await db.select().from(customFieldMappings)).toHaveLength(1);
    expect(await db.select().from(customFieldOptionMappings)).toHaveLength(2);
  });

  it("soft-deletes definitions without deleting existing card values", async () => {
    const field = await createField("text");
    await customFieldRepo.setCardValue(db, {
      cardPublicId,
      fieldPublicId: field.publicId,
      value: { type: "text", value: "Preserve me" },
      actorUserId,
    });

    await customFieldRepo.deleteDefinition(db, {
      fieldPublicId: field.publicId,
      actorUserId,
    });

    expect(
      await customFieldRepo.listDefinitionsByBoardPublicId(db, boardPublicId),
    ).toEqual([]);
    expect(
      await customFieldRepo.listValuesByCardPublicId(db, cardPublicId),
    ).toEqual([]);

    const [storedField] = await db
      .select({ id: customFields.id })
      .from(customFields)
      .where(eq(customFields.publicId, field.publicId));
    const storedValues = await db
      .select()
      .from(cardCustomFieldValues)
      .where(eq(cardCustomFieldValues.customFieldId, storedField!.id));
    expect(storedValues).toHaveLength(1);
  });

  it("rejects writes when the board is archived", async () => {
    const field = await createField("select");
    await db
      .update(boards)
      .set({ isArchived: true })
      .where(eq(boards.publicId, boardPublicId));

    await expect(createField("text")).rejects.toMatchObject({
      code: "BOARD_ARCHIVED",
    });
    await expect(
      customFieldRepo.updateDefinition(db, {
        fieldPublicId: field.publicId,
        name: "Renamed",
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "BOARD_ARCHIVED" });
    await expect(
      customFieldRepo.createOption(db, {
        fieldPublicId: field.publicId,
        name: "Blocked",
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "BOARD_ARCHIVED" });
    await expect(
      customFieldRepo.setCardValue(db, {
        cardPublicId,
        fieldPublicId: field.publicId,
        value: { type: "select", optionPublicId: field.options[0]!.publicId },
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "BOARD_ARCHIVED" });
  });

  it("enforces board field and select option limits", async () => {
    const select = await customFieldRepo.createDefinition(db, {
      boardPublicId,
      name: "Full select",
      type: "select",
      showOnCard: true,
      actorUserId,
      options: Array.from(
        { length: customFieldRepo.MAX_CUSTOM_FIELD_OPTIONS },
        (_, index) => ({ name: `Option ${index}` }),
      ),
    });
    const [board] = await db
      .select({ id: boards.id })
      .from(boards)
      .where(eq(boards.publicId, boardPublicId));
    await db.insert(customFields).values(
      Array.from(
        { length: customFieldRepo.MAX_CUSTOM_FIELDS_PER_BOARD - 1 },
        (_, index) => ({
          publicId: `field${index.toString().padStart(7, "0")}`,
          boardId: board!.id,
          name: `Field ${index}`,
          type: "text" as const,
          position: index + 1,
          createdBy: actorUserId,
        }),
      ),
    );

    await expect(createField("text", "One too many")).rejects.toMatchObject({
      code: "FIELD_LIMIT_REACHED",
    });

    await expect(
      customFieldRepo.createOption(db, {
        fieldPublicId: select.publicId,
        name: "One too many",
        actorUserId,
      }),
    ).rejects.toMatchObject({ code: "OPTION_LIMIT_REACHED" });

    await expect(
      customFieldRepo.createDefinition(db, {
        boardPublicId,
        name: "Select",
        type: "select",
        showOnCard: true,
        actorUserId,
        options: Array.from(
          { length: customFieldRepo.MAX_CUSTOM_FIELD_OPTIONS + 1 },
          (_, index) => ({ name: `Option ${index}` }),
        ),
      }),
    ).rejects.toMatchObject({ code: "OPTION_LIMIT_REACHED" });
  });

  it("enforces the typed value shape in the database", async () => {
    const field = await createField("text");
    const [storedField] = await db
      .select({ id: customFields.id })
      .from(customFields)
      .where(eq(customFields.publicId, field.publicId));
    const [card] = await db
      .select({ id: cards.id })
      .from(cards)
      .where(eq(cards.publicId, cardPublicId));

    await expect(
      db.insert(cardCustomFieldValues).values({
        publicId: "badvalue0001",
        cardId: card!.id,
        customFieldId: storedField!.id,
        fieldType: "text",
        textValue: "both are set",
        checkboxValue: true,
        createdBy: actorUserId,
      }),
    ).rejects.toThrow();
  });
});
