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
 * Detects Clerk's explicit `billing_not_enabled` API response without throwing on
 * malformed error shapes or falsely matching generic 403/500/404 errors.
 */
export function isBillingNotEnabledError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const record = err as {
    status?: unknown;
    code?: unknown;
    errors?: unknown;
  };

  if (record.status !== undefined && record.status !== 403) {
    return false;
  }

  if (record.code === "billing_not_enabled") {
    return true;
  }

  if (Array.isArray(record.errors)) {
    return record.errors.some(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        (item as { code?: unknown }).code === "billing_not_enabled"
    );
  }

  return false;
}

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
    (!env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() ||
      !env.CLERK_SECRET_KEY?.trim())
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
  let billingEnabled: boolean | undefined;

  if (options?.includeSubscription) {
    try {
      const raw = deps.getSubscription
        ? await deps.getSubscription(userId)
        : ((await (await clerkClient()).billing.getUserBillingSubscription(
            userId
          )) as unknown as RawClerkSubscription);
      billingEnabled = true;
      subscription = extractSubscriptionDisplayMeta(raw, deps.nowMs);
      if (!subscription) {
        subscriptionNotFound = true;
      }
    } catch (err: unknown) {
      subscription = null;
      if (isBillingNotEnabledError(err)) {
        billingEnabled = false;
      } else {
        const status = (err as { status?: number } | null)?.status;
        if (status === 404) {
          billingEnabled = true;
          subscriptionNotFound = true;
        } else {
          subscriptionLookupFailed = true;
        }
      }
    }
  }

  let jwtSynced: boolean;
  const hasAnyProFeature = PRO_FEATURES.some((feature) => features[feature]);
  if (billingEnabled === false) {
    // When Billing is disabled on the Clerk instance, normal Free JWTs are synced;
    // any stale Pro plan or Pro feature claim remains fail-closed as unsynced.
    jwtSynced = !isPro && !hasAnyProFeature;
  } else if (subscriptionLookupFailed) {
    // Transient Backend API failure: do not falsely claim JWT is synced.
    jwtSynced = false;
  } else {
    const expectedLivePro = subscription
      ? subscription.isLivePro
      : subscriptionNotFound
        ? false
        : isPro;
    jwtSynced =
      isPro === expectedLivePro &&
      (expectedLivePro ? features.managed_outbound : !hasAnyProFeature);
  }

  return {
    isAuthenticated: true,
    userId,
    plan: isPro ? "pro" : "free",
    isPro,
    features,
    subscription,
    jwtSynced,
    ...(billingEnabled !== undefined ? { billingEnabled } : {}),
  };
}
