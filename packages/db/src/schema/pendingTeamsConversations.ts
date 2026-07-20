import {
  bigserial,
  index,
  pgTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

// Staging area for Teams conversation references that arrive before we can
// match them to a Kan user. The bot receives an activity (message / install /
// conversationUpdate) carrying the user's Entra object id and a serialized
// ConversationReference, but if that user hasn't signed into Kan yet their
// `entraObjectId` is unknown, so there's nobody to attach it to. Teams never
// replays the activity, so instead of discarding it we park the reference here
// keyed by aadObjectId and promote it to `teams_conversation` the moment the
// user's Entra object id becomes known (at sign-in).
export const pendingTeamsConversations = pgTable(
  "pending_teams_conversation",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    aadObjectId: varchar("aadObjectId", { length: 255 }).notNull().unique(),
    tenantId: varchar("tenantId", { length: 255 }),
    serviceUrl: varchar("serviceUrl", { length: 2048 }),
    conversationReference: text("conversationReference").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt"),
  },
  (table) => [
    index("pending_teams_conversation_aad_idx").on(table.aadObjectId),
  ],
).enableRLS();
