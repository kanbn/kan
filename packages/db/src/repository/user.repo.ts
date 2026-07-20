import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";

import type { dbClient } from "@kan/db/client";
import { account, apikey, session, users } from "@kan/db/schema";

const PROVIDER_CREDENTIAL = "credential";
const PROVIDER_MAGIC_LINK = "magic-link";

export const getCount = async (db: dbClient) => {
  const result = await db.select({ count: count() }).from(users);

  return result[0]?.count ?? 0;
};

export const getById = async (db: dbClient, userId: string) => {
  const [user, credentialAccount, magicLinkAccount] = await Promise.all([
    db.query.users.findFirst({
      columns: {
        id: true,
        name: true,
        email: true,
        image: true,
        stripeCustomerId: true,
        role: true,
        canCreateWorkspace: true,
      },
      with: {
        apiKeys: {
          columns: {
            id: true,
            prefix: true,
            key: true,
          },
          orderBy: desc(apikey.createdAt),
          limit: 1,
        },
      },
      where: eq(users.id, userId),
    }),
    db
      .select({ id: account.id })
      .from(account)
      .where(
        and(
          eq(account.userId, userId),
          eq(account.providerId, PROVIDER_CREDENTIAL),
          isNotNull(account.password),
        ),
      )
      .limit(1),
    db
      .select({ id: account.id })
      .from(account)
      .where(
        and(
          eq(account.userId, userId),
          eq(account.providerId, PROVIDER_MAGIC_LINK),
        ),
      )
      .limit(1),
  ]);

  if (!user) return undefined;

  return {
    ...user,
    hasPassword: credentialAccount.length > 0,
    hasMagicLinkAccount: magicLinkAccount.length > 0,
  };
};

export const getByStripeCustomerId = async (
  db: dbClient,
  stripeCustomerId: string,
) => {
  return await db.query.users.findFirst({
    where: eq(users.stripeCustomerId, stripeCustomerId),
  });
};

/**
 * Lightweight lookup of the fields needed for instance-level authorization
 * (super-admin detection and workspace-creation gating).
 */
export const getRoleAndEmailById = (db: dbClient, userId: string) => {
  return db.query.users.findFirst({
    columns: {
      email: true,
      role: true,
      canCreateWorkspace: true,
    },
    where: eq(users.id, userId),
  });
};

export const getByEmail = (db: dbClient, email: string) => {
  return db.query.users.findFirst({
    columns: {
      id: true,
      name: true,
      email: true,
    },
    where: eq(users.email, email),
  });
};

/** Looks up a user by their Entra directory object id (Teams bot linking). */
export const getByEntraObjectId = (db: dbClient, entraObjectId: string) => {
  return db.query.users.findFirst({
    columns: {
      id: true,
      name: true,
      email: true,
    },
    where: eq(users.entraObjectId, entraObjectId),
  });
};

/** Returns a user's Entra directory object id, if any (Teams bot linking). */
export const getEntraObjectIdById = async (db: dbClient, userId: string) => {
  const user = await db.query.users.findFirst({
    columns: { entraObjectId: true },
    where: eq(users.id, userId),
  });

  return user?.entraObjectId ?? null;
};

/** Sets a user's Entra directory object id (Teams bot linking). */
export const setEntraObjectId = async (
  db: dbClient,
  userId: string,
  entraObjectId: string,
) => {
  const [result] = await db
    .update(users)
    .set({ entraObjectId })
    .where(eq(users.id, userId))
    .returning({ id: users.id, entraObjectId: users.entraObjectId });

  return result;
};

/**
 * Returns the OIDC id tokens stored against a user's linked providers
 * (Microsoft, generic OIDC, admin-configured SSO). Used to recover the Entra
 * `oid` claim when it wasn't captured at user creation.
 */
export const getLinkedIdTokens = async (db: dbClient, userId: string) => {
  const rows = await db
    .select({ idToken: account.idToken })
    .from(account)
    .where(and(eq(account.userId, userId), isNotNull(account.idToken)));

  return rows
    .map((row) => row.idToken)
    .filter((token): token is string => typeof token === "string");
};

export const create = async (
  db: dbClient,
  user: { id?: string; email: string; stripeCustomerId?: string },
) => {
  const [result] = await db
    .insert(users)
    .values({
      id: user.id ?? uuidv4(),
      email: user.email,
      stripeCustomerId: user.stripeCustomerId,
      emailVerified: false,
    })
    .returning();

  return result;
};

export const updateRole = async (
  db: dbClient,
  userId: string,
  role: "user" | "admin",
) => {
  const [result] = await db
    .update(users)
    .set({ role })
    .where(eq(users.id, userId))
    .returning({ id: users.id, role: users.role });

  return result;
};

export const setCanCreateWorkspace = async (
  db: dbClient,
  userId: string,
  canCreateWorkspace: boolean,
) => {
  const [result] = await db
    .update(users)
    .set({ canCreateWorkspace })
    .where(eq(users.id, userId))
    .returning({
      id: users.id,
      canCreateWorkspace: users.canCreateWorkspace,
    });

  return result;
};

export const setBanned = async (
  db: dbClient,
  userId: string,
  args: { banned: boolean; banReason?: string | null; banExpires?: Date | null },
) => {
  const [result] = await db
    .update(users)
    .set({
      banned: args.banned,
      banReason: args.banned ? (args.banReason ?? null) : null,
      banExpires: args.banned ? (args.banExpires ?? null) : null,
    })
    .where(eq(users.id, userId))
    .returning({ id: users.id, banned: users.banned });

  return result;
};

/** Deletes all of a user's sessions — used to force a ban to take effect. */
export const clearSessions = async (db: dbClient, userId: string) => {
  await db.delete(session).where(eq(session.userId, userId));
};

/** Whether the user has opted out of all notification emails. */
export const isEmailUnsubscribed = async (db: dbClient, userId: string) => {
  const user = await db.query.users.findFirst({
    columns: { emailUnsubscribedAt: true },
    where: eq(users.id, userId),
  });

  return !!user?.emailUnsubscribedAt;
};

/** Sets or clears the user's global email-unsubscribe flag. */
export const setEmailUnsubscribed = async (
  db: dbClient,
  userId: string,
  unsubscribed: boolean,
) => {
  const [result] = await db
    .update(users)
    .set({ emailUnsubscribedAt: unsubscribed ? new Date() : null })
    .where(eq(users.id, userId))
    .returning({ id: users.id, emailUnsubscribedAt: users.emailUnsubscribedAt });

  return result;
};

export const update = async (
  db: dbClient,
  userId: string,
  updates: {
    image?: string;
    name?: string;
    stripeCustomerId?: string;
    department?: string | null;
    title?: string | null;
  },
) => {
  const [result] = await db
    .update(users)
    .set({
      name: updates.name,
      image: updates.image,
      stripeCustomerId: updates.stripeCustomerId,
      department: updates.department,
      title: updates.title,
    })
    .where(eq(users.id, userId))
    .returning({
      name: users.name,
      image: users.image,
      stripeCustomerId: users.stripeCustomerId,
      department: users.department,
      title: users.title,
    });

  return result;
};
