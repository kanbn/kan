import { InternalServerErrorException } from "@nestjs/common";

import type { dbClient } from "@kan/db/client";
import type * as subscriptionRepo from "@kan/db/repository/subscription.repo";
import * as memberRepo from "@kan/db/repository/member.repo";
import { createLogger } from "@kan/logger";
import { getSubscriptionByPlan, hasUnlimitedSeats } from "@kan/shared/utils";
import { setSubscriptionSeats } from "@kan/stripe";

const log = createLogger("billing");

export async function syncWorkspaceSeats(
  connection: dbClient,
  workspaceId: number,
  subscriptions: Awaited<ReturnType<typeof subscriptionRepo.getByReferenceId>>,
  expectedSubscriptionId?: string,
) {
  const team = getSubscriptionByPlan(subscriptions, "team");
  if (
    !team?.stripeSubscriptionId ||
    (expectedSubscriptionId &&
      team.stripeSubscriptionId !== expectedSubscriptionId) ||
    team.partnerTier != null ||
    hasUnlimitedSeats(subscriptions)
  )
    return;
  const quantity = Math.max(
    1,
    await memberRepo.getCountByWorkspaceId(connection, workspaceId),
  );
  try {
    await setSubscriptionSeats(team.stripeSubscriptionId, quantity);
  } catch (error) {
    log.error(
      { err: error, workspaceId },
      "Failed to synchronise workspace seats",
    );
    throw new InternalServerErrorException(
      "Failed to synchronise workspace seats",
    );
  }
}
