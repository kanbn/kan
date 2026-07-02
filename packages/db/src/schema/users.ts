import { relations, sql } from "drizzle-orm";
import {
  boolean,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { apikey } from "./auth";
import { boards, userBoardFavorites } from "./boards";
import { cards } from "./cards";
import { imports } from "./imports";
import { lists } from "./lists";
import { workspaceMembers, workspaces } from "./workspaces";
import { integrations } from "./integrations";

export const users = pgTable("user", {
  id: uuid("id")
    .notNull()
    .primaryKey()
    .default(sql`uuid_generate_v4()`),
  name: varchar("name", { length: 255 }),
  email: varchar("email", { length: 255 }).notNull().unique(),
  emailVerified: boolean("emailVerified").notNull(),
  image: varchar("image", { length: 255 }),
  // Optional org-profile fields, editable by instance admins.
  department: varchar("department", { length: 255 }),
  title: varchar("title", { length: 255 }),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
  stripeCustomerId: varchar("stripeCustomerId", { length: 255 }),
  // Instance-level role for the Better Auth admin plugin ("user" | "admin").
  // "admin" designates an instance superadmin with access to the admin area.
  role: varchar("role", { length: 32 }).notNull().default("user"),
  // Whether this user may create new workspaces. Off by default; grantable by
  // instance admins. Super-admins can always create workspaces regardless.
  canCreateWorkspace: boolean("canCreateWorkspace").notNull().default(false),
  banned: boolean("banned").notNull().default(false),
  banReason: text("banReason"),
  banExpires: timestamp("banExpires"),
  // Set when the user opts out of all notification emails (DB-backed
  // unsubscribe, honoured on self-hosted where Novu is not configured).
  emailUnsubscribedAt: timestamp("emailUnsubscribedAt"),
  // Entra ID directory object id (the `oid` claim) captured at Microsoft/OIDC
  // sign-in. Used to auto-link a Teams identity to this user.
  entraObjectId: varchar("entraObjectId", { length: 255 }),
}).enableRLS();

export const usersRelations = relations(users, ({ many }) => ({
  deletedBoards: many(boards, {
    relationName: "boardDeletedByUser",
  }),
  boards: many(boards, {
    relationName: "boardCreatedByUser",
  }),
  deletedCards: many(cards, {
    relationName: "cardsDeletedByUser",
  }),
  cards: many(cards, {
    relationName: "cardsCreatedByUser",
  }),
  imports: many(imports),
  deletedLists: many(lists, {
    relationName: "listsDeletedByUser",
  }),
  lists: many(lists, {
    relationName: "listsCreatedByUser",
  }),
  deletedWorkspaces: many(workspaces, {
    relationName: "workspaceDeletedByUser",
  }),
  workspaces: many(workspaces, {
    relationName: "workspaceCreatedByUser",
  }),
  apiKeys: many(apikey),
  integrations: many(integrations),
}));

export const usersToWorkspacesRelations = relations(
  workspaceMembers,
  ({ one }) => ({
    addedBy: one(users, {
      fields: [workspaceMembers.createdBy],
      references: [users.id],
      relationName: "usersToWorkspacesAddedByUser",
    }),
    deletedBy: one(users, {
      fields: [workspaceMembers.deletedBy],
      references: [users.id],
      relationName: "usersToWorkspacesDeletedByUser",
    }),
    user: one(users, {
      fields: [workspaceMembers.userId],
      references: [users.id],
      relationName: "usersToWorkspacesUser",
    }),
    workspace: one(workspaces, {
      fields: [workspaceMembers.workspaceId],
      references: [workspaces.id],
      relationName: "usersToWorkspacesWorkspace",
    }),
  }),
);

export const userBoardFavoritesRelations = relations(userBoardFavorites, ({ one }) => ({
  user: one(users, {
    fields: [userBoardFavorites.userId],
    references: [users.id],
  }),
  board: one(boards, {
    fields: [userBoardFavorites.boardId],
    references: [boards.id],
  }),
}));