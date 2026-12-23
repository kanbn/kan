import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  check,
  customType,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { boards } from "./boards";
import { checklists } from "./checklists";
import { imports } from "./imports";
import { labels } from "./labels";
import { lists } from "./lists";
import { positionKey } from "./position";
import { users } from "./users";
import { workspaceMembers } from "./workspaces";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

export const activityTypes = [
  "card.created",
  "card.updated.title",
  "card.updated.description",
  "card.updated.index",
  "card.updated.list",
  "card.updated.label.added",
  "card.updated.label.removed",
  "card.updated.member.added",
  "card.updated.member.removed",
  "card.updated.comment.added",
  "card.updated.comment.updated",
  "card.updated.comment.deleted",
  "card.updated.checklist.added",
  "card.updated.checklist.renamed",
  "card.updated.checklist.deleted",
  "card.updated.checklist.item.added",
  "card.updated.checklist.item.updated",
  "card.updated.checklist.item.completed",
  "card.updated.checklist.item.uncompleted",
  "card.updated.checklist.item.deleted",
  "card.updated.attachment.added",
  "card.updated.attachment.removed",
  "card.updated.dueDate.added",
  "card.updated.dueDate.updated",
  "card.updated.dueDate.removed",
  "card.updated.cover",
  "card.archived",
  "card.unarchived",
  "card.deleted",
] as const;

export type ActivityType = (typeof activityTypes)[number];

export const activityTypeEnum = pgEnum("card_activity_type", activityTypes);

export const cardCoverSizeEnum = pgEnum("card_cover_size", ["normal", "full"]);

export const cards = pgTable(
  "card",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    title: text("title").notNull(),
    description: text("description"),
    index: integer("index").notNull().default(0),
    position: positionKey("position"),
    cardNumber: integer("cardNumber"),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt"),
    deletedAt: timestamp("deletedAt"),
    deletedBy: uuid("deletedBy").references(() => users.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archivedAt"),
    archivedBy: uuid("archivedBy").references(() => users.id, {
      onDelete: "set null",
    }),
    listId: bigint("listId", { mode: "number" })
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    importId: bigint("importId", { mode: "number" }).references(
      () => imports.id,
    ),
    dueDate: timestamp("dueDate"),
    coverColourCode: varchar("coverColourCode", { length: 7 }),
    coverAttachmentId: bigint("coverAttachmentId", {
      mode: "number",
    }).references((): AnyPgColumn => cardAttachments.id, {
      onDelete: "set null",
    }),
    coverSize: cardCoverSizeEnum("coverSize").notNull().default("normal"),
    // Title words rank above description words; tags are stripped from the HTML description.
    searchVector: tsvector("searchVector").generatedAlwaysAs(
      sql`setweight(to_tsvector('simple', coalesce("title", '')), 'A') || setweight(to_tsvector('simple', regexp_replace(coalesce("description", ''), '<[^>]+>', ' ', 'g')), 'B')`,
    ),
  },
  (table) => [
    index("card_list_number_idx").on(table.listId, table.cardNumber),
    index("card_cover_attachment_idx").on(table.coverAttachmentId),
    check(
      "card_cover_colour_code_check",
      sql`${table.coverColourCode} IS NULL OR ${table.coverColourCode} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
    check(
      "card_cover_source_check",
      sql`${table.coverColourCode} IS NULL OR ${table.coverAttachmentId} IS NULL`,
    ),
    index("card_search_vector_idx").using("gin", table.searchVector),
    index("card_list_position_idx")
      .on(table.listId, table.position)
      .where(sql`${table.deletedAt} is null and ${table.archivedAt} is null`),
    index("card_archived_at_idx")
      .on(table.archivedAt)
      .where(sql`${table.archivedAt} is not null`),
  ],
).enableRLS();

export const cardsRelations = relations(cards, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [cards.createdBy],
    references: [users.id],
    relationName: "cardsCreatedByUser",
  }),
  list: one(lists, {
    fields: [cards.listId],
    references: [lists.id],
    relationName: "cardsList",
  }),
  deletedBy: one(users, {
    fields: [cards.deletedBy],
    references: [users.id],
    relationName: "cardsDeletedByUser",
  }),
  archivedBy: one(users, {
    fields: [cards.archivedBy],
    references: [users.id],
    relationName: "cardsArchivedByUser",
  }),
  labels: many(cardsToLabels),
  members: many(cardToWorkspaceMembers),
  import: one(imports, {
    fields: [cards.importId],
    references: [imports.id],
    relationName: "cardsImport",
  }),
  comments: many(comments),
  activities: many(cardActivities),
  checklists: many(checklists),
  attachments: many(cardAttachments),
  coverAttachment: one(cardAttachments, {
    fields: [cards.coverAttachmentId],
    references: [cardAttachments.id],
    relationName: "cardCoverAttachment",
  }),
}));

export const cardActivities = pgTable(
  "card_activity",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    type: activityTypeEnum("type").notNull(),
    cardId: bigint("cardId", { mode: "number" })
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    fromIndex: integer("fromIndex"),
    toIndex: integer("toIndex"),
    fromListId: bigint("fromListId", { mode: "number" }).references(
      () => lists.id,
      { onDelete: "cascade" },
    ),
    toListId: bigint("toListId", { mode: "number" }).references(
      () => lists.id,
      {
        onDelete: "cascade",
      },
    ),
    labelId: bigint("labelId", { mode: "number" }).references(() => labels.id, {
      onDelete: "cascade",
    }),
    workspaceMemberId: bigint("workspaceMemberId", {
      mode: "number",
    }).references(() => workspaceMembers.id, { onDelete: "set null" }),
    fromTitle: text("fromTitle"),
    toTitle: text("toTitle"),
    fromDescription: text("fromDescription"),
    toDescription: text("toDescription"),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    commentId: bigint("commentId", { mode: "number" }).references(
      () => comments.id,
      { onDelete: "cascade" },
    ),
    fromComment: text("fromComment"),
    toComment: text("toComment"),
    fromDueDate: timestamp("fromDueDate"),
    toDueDate: timestamp("toDueDate"),
    sourceBoardId: bigint("sourceBoardId", { mode: "number" }).references(
      () => boards.id,
      { onDelete: "set null" },
    ),
    attachmentId: bigint("attachmentId", { mode: "number" }).references(
      () => cardAttachments.id,
      { onDelete: "cascade" },
    ),
  },
  (table) => [
    index("card_activity_card_created_at_idx").on(
      table.cardId,
      table.createdAt,
    ),
  ],
).enableRLS();

export const cardActivitiesRelations = relations(cardActivities, ({ one }) => ({
  card: one(cards, {
    fields: [cardActivities.cardId],
    references: [cards.id],
    relationName: "cardActivitiesCard",
  }),
  fromList: one(lists, {
    fields: [cardActivities.fromListId],
    references: [lists.id],
    relationName: "cardActivitiesFromList",
  }),
  toList: one(lists, {
    fields: [cardActivities.toListId],
    references: [lists.id],
    relationName: "cardActivitiesToList",
  }),
  label: one(labels, {
    fields: [cardActivities.labelId],
    references: [labels.id],
    relationName: "cardActivitiesLabel",
  }),
  workspaceMember: one(workspaceMembers, {
    fields: [cardActivities.workspaceMemberId],
    references: [workspaceMembers.id],
    relationName: "cardActivitiesWorkspaceMember",
  }),
  user: one(users, {
    fields: [cardActivities.createdBy],
    references: [users.id],
    relationName: "cardActivitiesUser",
  }),
  member: one(workspaceMembers, {
    fields: [cardActivities.workspaceMemberId],
    references: [workspaceMembers.id],
    relationName: "cardActivitiesMember",
  }),
  comment: one(comments, {
    fields: [cardActivities.commentId],
    references: [comments.id],
    relationName: "cardActivitiesComment",
  }),
  attachment: one(cardAttachments, {
    fields: [cardActivities.attachmentId],
    references: [cardAttachments.id],
    relationName: "cardActivitiesAttachment",
  }),
}));

export const cardsToLabels = pgTable(
  "_card_labels",
  {
    cardId: bigint("cardId", { mode: "number" })
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    labelId: bigint("labelId", { mode: "number" })
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.labelId] })],
).enableRLS();

export const cardToLabelsRelations = relations(cardsToLabels, ({ one }) => ({
  card: one(cards, {
    fields: [cardsToLabels.cardId],
    references: [cards.id],
    relationName: "cardToLabelsCard",
  }),
  label: one(labels, {
    fields: [cardsToLabels.labelId],
    references: [labels.id],
    relationName: "cardToLabelsLabel",
  }),
}));

export const cardToWorkspaceMembers = pgTable(
  "_card_workspace_members",
  {
    cardId: bigint("cardId", { mode: "number" })
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    workspaceMemberId: bigint("workspaceMemberId", { mode: "number" })
      .notNull()
      .references(() => workspaceMembers.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.cardId, t.workspaceMemberId] })],
).enableRLS();

export const cardToWorkspaceMembersRelations = relations(
  cardToWorkspaceMembers,
  ({ one }) => ({
    card: one(cards, {
      fields: [cardToWorkspaceMembers.cardId],
      references: [cards.id],
      relationName: "cardToWorkspaceMembersCard",
    }),
    member: one(workspaceMembers, {
      fields: [cardToWorkspaceMembers.workspaceMemberId],
      references: [workspaceMembers.id],
      relationName: "cardToWorkspaceMembersMember",
    }),
  }),
);

export const comments = pgTable(
  "card_comments",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    comment: text("comment").notNull(),
    cardId: bigint("cardId", { mode: "number" })
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt"),
    deletedAt: timestamp("deletedAt"),
    deletedBy: uuid("deletedBy").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("card_comments_card_id_idx").on(table.cardId)],
).enableRLS();

export const commentsRelations = relations(comments, ({ one }) => ({
  card: one(cards, {
    fields: [comments.cardId],
    references: [cards.id],
    relationName: "commentsCard",
  }),
  createdBy: one(users, {
    fields: [comments.createdBy],
    references: [users.id],
    relationName: "commentsCreatedByUser",
  }),
  deletedBy: one(users, {
    fields: [comments.deletedBy],
    references: [users.id],
    relationName: "commentsDeletedByUser",
  }),
}));

export const cardAttachments = pgTable(
  "card_attachment",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    publicId: varchar("publicId", { length: 12 }).notNull().unique(),
    cardId: bigint("cardId", { mode: "number" })
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    filename: varchar("filename", { length: 255 }).notNull(),
    originalFilename: varchar("originalFilename", { length: 255 }).notNull(),
    contentType: varchar("contentType", { length: 100 }).notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    s3Key: varchar("s3Key", { length: 500 }).notNull(),
    createdBy: uuid("createdBy").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deletedAt: timestamp("deletedAt"),
  },
  (table) => [
    index("card_attachment_card_created_at_idx").on(
      table.cardId,
      table.createdAt,
    ),
  ],
).enableRLS();

export const cardAttachmentsRelations = relations(
  cardAttachments,
  ({ one }) => ({
    card: one(cards, {
      fields: [cardAttachments.cardId],
      references: [cards.id],
      relationName: "cardAttachmentsCard",
    }),
    createdBy: one(users, {
      fields: [cardAttachments.createdBy],
      references: [users.id],
      relationName: "cardAttachmentsCreatedByUser",
    }),
  }),
);
