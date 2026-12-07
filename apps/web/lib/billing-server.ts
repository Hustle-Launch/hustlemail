/**
 * Server-only Clerk Billing entitlement and subscription metadata helpers.
 * Never import this file from Client Components.
 */

import { auth, clerkClient } from "@clerk/nextjs/server";
import {
  BillingEntitlement,
  PRO_FEATURES,
  PRO_PLAN_SLUG,
  ProFeature,
  SubscriptionDisplayMeta,
} from "./billing";

function emptyFeatures(): Record<ProFeature, boolean> {
  return {
    managed_infrastructure: false,
    managed_outbound: false,
    managed_spam_ai: false,
    email_support: false,
  };
}

interface RawClerkSubscriptionItem {
  status?: string;
  periodEnd?: number | null;
  canceledAt?: number | null;
  plan?: { slug?: string | null } | null;
}

export interface RawClerkSubscription {
  status?: string;
  subscriptionItems?: RawClerkSubscriptionItem[];
}

export interface ServerBillingDeps {
  getAuth?: () => Promise<{
    userId: string | null;
    has: (params: { feature?: string; plan?: string }) => boolean;
  }>;
  getSubscription?: (userId: string) => Promise<RawClerkSubscription | null>;
  getEnv?: () => Record<string, string | undefined>;
  nowMs?: number;
}

const NON_ENTITLED_SUBSCRIPTION_STATUSES = new Set([
  "past_due",
  "ended",
  "expired",
  "abandoned",
  "incomplete",
]);

/**
 * Extracts display-only subscription status & live-Pro state from Clerk Backend API.
 * Strictly separates display metadata from JWT auth().has(...) authorization.
 */
export function extractSubscriptionDisplayMeta(
  rawSubscription: RawClerkSubscription | null,
  nowMs: number = Date.now()
): SubscriptionDisplayMeta | null {
  if (!rawSubscription) return null;

  const items = Array.isArray(rawSubscription.subscriptionItems)
    ? rawSubscription.subscriptionItems
    : [];

  const topLevelStatus =
    typeof rawSubscription.status === "string" ? rawSubscription.status : null;
  const topLevelNonEntitled =
    topLevelStatus !== null &&
    NON_ENTITLED_SUBSCRIPTION_STATUSES.has(topLevelStatus);

  const activeOrCanceledPro = topLevelNonEntitled
    ? undefined
    : items.find(
        (item) =>
          item.plan?.slug === PRO_PLAN_SLUG &&
          (item.status === "active" ||
            (item.status === "canceled" &&
              typeof item.periodEnd === "number" &&
              item.periodEnd > nowMs))
      );

  const anyPro =
    activeOrCanceledPro ??
    items.find((item) => item.plan?.slug === PRO_PLAN_SLUG) ??
    items[0] ??
    null;

  return {
    status: topLevelNonEntitled
      ? topLevelStatus
      : (anyPro?.status ?? topLevelStatus ?? "free"),
    planSlug: anyPro?.plan?.slug ?? null,
    periodEnd: typeof anyPro?.periodEnd === "number" ? anyPro.periodEnd : null,
    canceledAt: typeof anyPro?.canceledAt === "number" ? anyPro.canceledAt : null,
    isLivePro: !topLevelNonEntitled && Boolean(activeOrCanceledPro),
  };
}

/**
 * Computes authoritative server billing entitlement strictly from Clerk session JWT claims
 * (`auth().has(...)`), with optional Backend API display metadata (`subscription`).
 * Never lets Backend API override JWT-based `isPro` or `features`.
 */
export async function getServerBillingEntitlement(
  options?: {
    includeSubscription?: boolean;
  },
  deps: ServerBillingDeps = {}
): Promise<BillingEntitlement> {
  const env = deps.getEnv ? deps.getEnv() : process.env;
  if (
    !deps.getAuth &&
    (!env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !env.CLERK_SECRET_KEY)
  ) {
    return {
      isAuthenticated: false,
      userId: null,
      plan: "free",
      isPro: false,
      features: emptyFeatures(),
      subscription: null,
      jwtSynced: true,
    };
  }

  const getAuthFn =
    deps.getAuth ??
    (async () => {
      const a = await auth();
      return { userId: a.userId, has: a.has };
    });

  const { userId, has } = await getAuthFn();
  if (!userId) {
    return {
      isAuthenticated: false,
      userId: null,
      plan: "free",
      isPro: false,
      features: emptyFeatures(),
      subscription: null,
      jwtSynced: true,
    };
  }

  const features = emptyFeatures();
  for (const feature of PRO_FEATURES) {
    features[feature] = has({ feature });
  }
  const isPro = has({ plan: PRO_PLAN_SLUG });

  let subscription: SubscriptionDisplayMeta | null = null;
  let subscriptionNotFound = false;
  let subscriptionLookupFailed = false;

  if (options?.includeSubscription) {
    try {
      const raw = deps.getSubscription
        ? await deps.getSubscription(userId)
        : ((await (await clerkClient()).billing.getUserBillingSubscription(
            userId
          )) as unknown as RawClerkSubscription);
      subscription = extractSubscriptionDisplayMeta(raw, deps.nowMs);
      if (!subscription) {
        subscriptionNotFound = true;
      }
    } catch (err: unknown) {
      subscription = null;
      const status = (err as { status?: number } | null)?.status;
      if (status === 404) {
        subscriptionNotFound = true;
      } else {
        subscriptionLookupFailed = true;
      }
    }
  }

  let jwtSynced: boolean;
  if (subscriptionLookupFailed) {
    // Transient Backend API failure: do not falsely claim JWT is synced.
    jwtSynced = false;
  } else {
    const expectedLivePro = subscription
      ? subscription.isLivePro
      : subscriptionNotFound
        ? false
        : isPro;
    jwtSynced =
      isPro === expectedLivePro && (!isPro || features.managed_outbound);
  }

  return {
    isAuthenticated: true,
    userId,
    plan: isPro ? "pro" : "free",
    isPro,
    features,
    subscription,
    jwtSynced,
  };
}
