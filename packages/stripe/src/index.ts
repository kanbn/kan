import { Stripe } from "stripe";

export const name = "stripe";

// Stripe defaults new subscriptions to flexible billing since 2025-09-30.clover, which
// can't be reverted per subscription and changes seat proration, so keep classic for now.
export const subscriptionBillingMode = { type: "classic" } as const;

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;

const createStripeClient = () => {
  if (!stripeSecretKey) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }

  const stripe = new Stripe(stripeSecretKey, {
    apiVersion: "2026-10-28.endive",
  });

  return stripe;
};

export const setSubscriptionSeats = async (
  stripeSubscriptionId: string,
  quantity: number,
): Promise<Stripe.Subscription> => {
  const stripe = createStripeClient();

  const subscription =
    await stripe.subscriptions.retrieve(stripeSubscriptionId);
  const items = subscription.items.data;
  const teamPrices = [
    process.env.STRIPE_TEAM_PLAN_MONTHLY_PRICE_ID,
    process.env.STRIPE_TEAM_PLAN_YEARLY_PRICE_ID,
  ];
  const subscriptionItem =
    items.length === 1
      ? items[0]
      : items.find((item) => teamPrices.includes(item.price.id));
  if (!subscriptionItem)
    throw new Error(
      `Cannot identify seat item for subscription ${stripeSubscriptionId}`,
    );

  if (!Number.isSafeInteger(quantity) || quantity < 1)
    throw new Error("Subscription quantity must be a positive integer");
  if (subscriptionItem.quantity === quantity) return subscription;

  const annualSeatAddition =
    subscriptionItem.price.recurring?.interval === "year" &&
    quantity > (subscriptionItem.quantity ?? 0);

  const updatedSubscription = await stripe.subscriptions.update(
    stripeSubscriptionId,
    {
      items: [
        {
          id: subscriptionItem.id,
          quantity,
        },
      ],
      proration_behavior: annualSeatAddition
        ? "always_invoice"
        : "create_prorations",
    },
  );

  return updatedSubscription;
};

export const getCancellationDetails = async (
  stripeSubscriptionId: string,
): Promise<Stripe.Subscription.CancellationDetails | null> => {
  const stripe = createStripeClient();
  const stripeSubscription =
    await stripe.subscriptions.retrieve(stripeSubscriptionId);
  return stripeSubscription.cancellation_details ?? null;
};

export { createStripeClient };
export type { Stripe };
