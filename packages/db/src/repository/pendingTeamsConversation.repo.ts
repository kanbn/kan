import { eq } from "drizzle-orm";

import type { dbClient } from "@kan/db/client";
import { pendingTeamsConversations } from "@kan/db/schema";

export const getByAadObjectId = (db: dbClient, aadObjectId: string) => {
  return db.query.pendingTeamsConversations.findFirst({
    where: eq(pendingTeamsConversations.aadObjectId, aadObjectId),
  });
};

/**
 * Parks (or refreshes) a conversation reference for an Entra object id that has
 * no matching Kan user yet. One row per aadObjectId.
 */
export const upsertByAadObjectId = async (
  db: dbClient,
  data: {
    aadObjectId: string;
    tenantId?: string | null;
    serviceUrl?: string | null;
    conversationReference: string;
  },
) => {
  const [result] = await db
    .insert(pendingTeamsConversations)
    .values({
      aadObjectId: data.aadObjectId,
      tenantId: data.tenantId,
      serviceUrl: data.serviceUrl,
      conversationReference: data.conversationReference,
    })
    .onConflictDoUpdate({
      target: pendingTeamsConversations.aadObjectId,
      set: {
        tenantId: data.tenantId,
        serviceUrl: data.serviceUrl,
        conversationReference: data.conversationReference,
        updatedAt: new Date(),
      },
    })
    .returning();

  return result;
};

export const deleteByAadObjectId = async (
  db: dbClient,
  aadObjectId: string,
) => {
  await db
    .delete(pendingTeamsConversations)
    .where(eq(pendingTeamsConversations.aadObjectId, aadObjectId));
};
