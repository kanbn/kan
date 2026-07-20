import { PutObjectCommand } from "@aws-sdk/client-s3";
import { ChatOrPushProviderEnum } from "@novu/api/models/components";
import { createAuthMiddleware } from "better-auth/api";
import { env } from "next-runtime-env";

import type { dbClient } from "@kan/db/client";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as boardMemberRepo from "@kan/db/repository/boardMember.repo";
import * as memberRepo from "@kan/db/repository/member.repo";
import * as pendingBoardMemberRepo from "@kan/db/repository/pendingBoardMember.repo";
import * as pendingTeamsConversationRepo from "@kan/db/repository/pendingTeamsConversation.repo";
import * as teamsConversationRepo from "@kan/db/repository/teamsConversation.repo";
import * as userRepo from "@kan/db/repository/user.repo";
import { notificationClient } from "@kan/email";
import { createLogger } from "@kan/logger";
import { createEmailUnsubscribeLink, createS3Client } from "@kan/shared";

const log = createLogger("auth");

import { downloadImage } from "./utils";

type BetterAuthUser = {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  email: string;
  emailVerified: boolean;
  name: string;
  image?: string | null | undefined;
  stripeCustomerId?: string | null | undefined;
} & Record<string, unknown>;

export function createDatabaseHooks(db: dbClient) {
  return {
    user: {
      create: {
        async before(user: BetterAuthUser, _context: unknown) {
          if (env("NEXT_PUBLIC_DISABLE_SIGN_UP")?.toLowerCase() === "true") {
            const pendingInvitation = await memberRepo.getByEmailAndStatus(
              db,
              user.email,
              "invited",
            );

            if (!pendingInvitation) {
              return Promise.resolve(false);
            }

            // Fall through to any additional checks below
          }
          // Enforce allowed domains (OIDC/social) if configured
          const allowed = process.env.BETTER_AUTH_ALLOWED_DOMAINS?.split(",")
            .map((d) => d.trim().toLowerCase())
            .filter(Boolean);
          if (allowed && allowed.length > 0) {
            const domain = user.email.split("@")[1]?.toLowerCase();
            if (!domain || !allowed.includes(domain)) {
              return Promise.resolve(false);
            }
          }
          return Promise.resolve(true);
        },
        async after(user: BetterAuthUser, _context: unknown) {
          // Bootstrap instance superadmins: any user whose email is listed in
          // KAN_SUPERADMIN_EMAILS is promoted to the "admin" role on creation.
          const superAdminEmails = (process.env.KAN_SUPERADMIN_EMAILS ?? "")
            .split(",")
            .map((email) => email.trim().toLowerCase())
            .filter(Boolean);
          if (superAdminEmails.includes(user.email.toLowerCase())) {
            try {
              await userRepo.updateRole(db, user.id, "admin");
              log.info({ userId: user.id }, "Promoted user to instance admin");
            } catch (error) {
              log.error(
                { err: error, userId: user.id },
                "Failed to set superadmin role",
              );
            }
          }

          // If a Teams conversation reference was parked before this user
          // existed (app provisioned via policy ahead of first sign-in), link
          // it now that their Entra object id is known.
          await linkPendingTeamsConversation(
            db,
            user.id,
            typeof user.entraObjectId === "string" ? user.entraObjectId : null,
          );

          let avatarKey = user.image;
          const storageDomain = process.env.NEXT_PUBLIC_STORAGE_DOMAIN;
          if (
            user.image &&
            storageDomain &&
            !user.image.includes(storageDomain)
          ) {
            try {
              const client = createS3Client();

              const allowedFileExtensions = ["jpg", "jpeg", "png", "webp"];

              const fileExtension =
                user.image.split(".").pop()?.split("?")[0] ?? "jpg";
              const key = `${user.id}/avatar.${!allowedFileExtensions.includes(fileExtension) ? "jpg" : fileExtension}`;

              const imageBuffer = await downloadImage(user.image);

              await client.send(
                new PutObjectCommand({
                  Bucket: env("NEXT_PUBLIC_AVATAR_BUCKET_NAME") ?? "",
                  Key: key,
                  Body: imageBuffer,
                  ContentType: `image/${!allowedFileExtensions.includes(fileExtension) ? "jpeg" : fileExtension}`,
                  ACL: "public-read",
                }),
              );

              avatarKey = key;

              await userRepo.update(db, user.id, {
                image: key,
              });
            } catch (error) {
              console.error(error);
            }
          }

          if (notificationClient) {
            try {
              const [firstName, ...rest] = (user.name || "")
                .split(" ")
                .filter(Boolean);
              const lastName = rest.length ? rest.join(" ") : undefined;
              const avatarUrl = avatarKey
                ? `${env("NEXT_PUBLIC_STORAGE_URL")}/${env("NEXT_PUBLIC_AVATAR_BUCKET_NAME")}/${avatarKey}`
                : undefined;

              const unsubscribeUrl = await createEmailUnsubscribeLink(user.id);

              log.info({ workflowId: "user-signup", userId: user.id, email: user.email }, "Triggering Novu workflow");
              await notificationClient.trigger({
                to: {
                  subscriberId: user.id,
                  firstName: firstName,
                  lastName: lastName,
                  email: user.email,
                  avatar: avatarUrl,
                  data: {
                    emailVerified: user.emailVerified,
                    stripeCustomerId: user.stripeCustomerId,
                    createdAt: user.createdAt,
                    updatedAt: user.updatedAt,
                  },
                },
                payload: {
                  emailUnsubscribeUrl: unsubscribeUrl,
                },
                workflowId: "user-signup",
              });
              log.info({ workflowId: "user-signup", userId: user.id }, "Novu workflow triggered");

              await notificationClient.subscribers.credentials.update(
                {
                  providerId: ChatOrPushProviderEnum.Discord,
                  credentials: {
                    webhookUrl: env("DISCORD_WEBHOOK_URL"),
                  },
                  integrationIdentifier: "discord",
                },
                user.id,
              );
            } catch (error) {
              log.error({ err: error }, "Error adding user to notification client");
            }
          }
        },
      },
    },
  };
}

/**
 * Applies any board-access grants parked for an invited member once they have
 * a real account. Grants are skipped if the board is gone, is no longer
 * restricted, or the user is already a board member. Pending rows are cleared
 * afterwards. Best-effort: never throws into the auth flow.
 */
export async function applyPendingBoardMembers(
  db: dbClient,
  args: { workspaceMemberId: number; userId: string; createdBy: string | null },
) {
  try {
    const pending = await pendingBoardMemberRepo.listByWorkspaceMemberId(
      db,
      args.workspaceMemberId,
    );

    for (const grant of pending) {
      const board = await boardRepo.getAccessById(db, grant.boardId);
      if (!board || board.accessLevel !== "restricted") continue;

      const existing = await boardMemberRepo.getByBoardAndUser(
        db,
        grant.boardId,
        args.userId,
      );
      if (existing) continue;

      await boardMemberRepo.create(db, {
        boardId: grant.boardId,
        userId: args.userId,
        role: grant.role,
        createdBy: args.createdBy ?? args.userId,
      });
    }

    await pendingBoardMemberRepo.deleteByWorkspaceMemberId(
      db,
      args.workspaceMemberId,
    );
  } catch (error) {
    log.error(
      { err: error, workspaceMemberId: args.workspaceMemberId },
      "Failed to apply pending board memberships",
    );
  }
}

/**
 * Reads the Entra directory object id (`oid`) out of a stored OIDC id token.
 * The token was obtained and validated by better-auth's own OAuth exchange and
 * is read straight from our database, so only the payload is decoded here.
 */
function readOidFromIdToken(idToken: string): string | null {
  try {
    const payload = idToken.split(".")[1];
    if (!payload) return null;

    const claims = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { oid?: unknown };

    return typeof claims.oid === "string" ? claims.oid : null;
  } catch {
    return null;
  }
}

/**
 * Captures a user's Entra object id at sign-in when it's missing.
 *
 * better-auth maps provider profile fields only when it *creates* the user, so
 * anyone whose Kan account predates their Microsoft sign-in (invited via magic
 * link, password signup, or created before the Teams integration shipped) never
 * gets an `entraObjectId` — and can therefore never be matched to their Teams
 * identity, no matter how many times they sign in. Recover it from the id token
 * their linked provider already gave us. Best-effort: never throws into the
 * auth flow.
 */
export async function captureEntraObjectId(
  db: dbClient,
  userId: string,
): Promise<string | null> {
  try {
    const idTokens = await userRepo.getLinkedIdTokens(db, userId);

    for (const idToken of idTokens) {
      const oid = readOidFromIdToken(idToken);
      if (!oid) continue;

      await userRepo.setEntraObjectId(db, userId, oid);
      log.info({ userId }, "Captured Entra object id at sign-in");
      return oid;
    }

    return null;
  } catch (error) {
    log.error(
      { err: error, userId },
      "Failed to capture Entra object id at sign-in",
    );
    return null;
  }
}

/**
 * Promotes a parked Teams conversation reference to a real link once the user's
 * Entra object id is known (typically their first Kan sign-in). No-op when the
 * user has no Entra id or nothing is parked for it. Best-effort: never throws
 * into the auth flow.
 */
export async function linkPendingTeamsConversation(
  db: dbClient,
  userId: string,
  entraObjectId: string | null | undefined,
) {
  if (!entraObjectId) return;

  try {
    const pending = await pendingTeamsConversationRepo.getByAadObjectId(
      db,
      entraObjectId,
    );
    if (!pending) return;

    await teamsConversationRepo.upsertByUserId(db, {
      userId,
      aadObjectId: entraObjectId,
      tenantId: pending.tenantId,
      serviceUrl: pending.serviceUrl,
      conversationReference: pending.conversationReference,
    });

    await pendingTeamsConversationRepo.deleteByAadObjectId(db, entraObjectId);

    log.info({ userId }, "Linked pending Teams conversation on sign-in");
  } catch (error) {
    log.error(
      { err: error, userId },
      "Failed to link pending Teams conversation",
    );
  }
}

export function createMiddlewareHooks(db: dbClient) {
  return {
    after: createAuthMiddleware(async (ctx) => {
      // On any sign-in that mints a fresh session: make sure we know the user's
      // Entra object id (capturing it from their id token if better-auth didn't
      // record it at creation), then promote any parked Teams conversation
      // reference. Covers returning users; new-user creation is handled in the
      // database hook.
      const newSessionUserId = ctx.context.newSession?.session.userId;
      if (newSessionUserId) {
        const entraObjectId =
          (await userRepo.getEntraObjectIdById(db, newSessionUserId)) ??
          (await captureEntraObjectId(db, newSessionUserId));

        await linkPendingTeamsConversation(db, newSessionUserId, entraObjectId);
      }

      if (
        ctx.path === "/magic-link/verify" &&
        (ctx.query?.callbackURL as string | undefined)?.includes("type=invite")
      ) {
        const userId = ctx.context.newSession?.session.userId;
        const callbackURL = ctx.query?.callbackURL as string | undefined;
        const memberPublicId = callbackURL?.split("memberPublicId=")[1];

        if (userId && memberPublicId) {
          const member = await memberRepo.getByPublicId(db, memberPublicId);

          if (member?.id) {
            await memberRepo.acceptInvite(db, {
              memberId: member.id,
              userId,
            });

            await applyPendingBoardMembers(db, {
              workspaceMemberId: member.id,
              userId,
              createdBy: member.createdBy,
            });
          }
        }
      }
    }),
  };
}
