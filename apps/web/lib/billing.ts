/**
 * Client-safe billing constants, redirect sanitization, auth URL builders,
 * and Clerk billing webhook payload parsing.
 * ZERO @clerk/nextjs/server imports so Client Components can import safely.
 */

export const PRO_PLAN_SLUG = "pro" as const;

export const PRO_FEATURES = [
  "managed_infrastructure",
  "managed_outbound",
  "managed_spam_ai",
  "email_support",
] as const;

export type ProFeature = (typeof PRO_FEATURES)[number];

export const PRO_FEATURE_LABELS: Record<
  ProFeature,
  { name: string; description: string }
> = {
  managed_infrastructure: {
    name: "Managed Infrastructure",
    description:
      "Managed Convex backend, SMTP ingress, and git-synced mail.config.ts (1 managed domain, unlimited mailboxes)",
  },
  managed_outbound: {
    name: "Managed Outbound Email",
    description: "Managed Resend outbound email API access",
  },
  managed_spam_ai: {
    name: "Managed AI Spam Filtering",
    description: "Automated AI spam evaluation pipeline",
  },
  email_support: {
    name: "Email Support",
    description: "Direct email support for your domains",
  },
};

export interface SubscriptionDisplayMeta {
  status: string;
  planSlug: string | null;
  periodEnd: number | null;
  canceledAt: number | null;
  isLivePro: boolean;
}

export interface BillingEntitlement {
  isAuthenticated: boolean;
  userId: string | null;
  plan: "pro" | "free";
  isPro: boolean;
  features: Record<ProFeature, boolean>;
  subscription: SubscriptionDisplayMeta | null;
  jwtSynced: boolean;
  /**
   * Whether Clerk Billing is enabled for this instance:
   * - `true`: probed via Backend API and active
   * - `false`: probed and Clerk returned `billing_not_enabled`
   * - `undefined`: not probed (`includeSubscription: false`) or transient lookup failure
   */
  billingEnabled?: boolean;
}

export interface EntitlementApiResponse {
  userId: string;
  plan: "pro" | "free";
  isPro: boolean;
  features: BillingEntitlement["features"];
  subscription: BillingEntitlement["subscription"];
  jwtSynced: boolean;
  billingEnabled: boolean | null;
}

export const AUTH_REDIRECT_STORAGE_KEY = "hustlemail_after_auth_url";

export const DEFAULT_ALLOWED_ORIGINS = [
  "https://mail.hustlelaunch.com",
  "https://codemail-web.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

function normalizeOriginCandidate(raw: string | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    /[\u0000-\u001f\u007f\s\\]/.test(trimmed)
  ) {
    return null;
  }

  const hasHttpScheme = /^https?:\/\//i.test(trimmed);
  // Reject explicit non-HTTP schemes (e.g., ftp://, javascript:, http:/bad)
  // while still permitting bare host[:port] values like Vercel's VERCEL_URL.
  if (!hasHttpScheme && /^[a-z][a-z0-9+.-]*:(?!\d+(?:\/|$))/i.test(trimmed)) {
    return null;
  }

  const withScheme = hasHttpScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Builds server-trusted redirect origins, adding Vercel preview hostnames
 * (`VERCEL_URL`, `VERCEL_BRANCH_URL`) alongside DEFAULT_ALLOWED_ORIGINS.
 */
export function getAllowedOrigins(
  env: Record<string, string | undefined> = {}
): string[] {
  const origins = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  for (const candidate of [env.VERCEL_URL, env.VERCEL_BRANCH_URL]) {
    const normalized = normalizeOriginCandidate(candidate);
    if (normalized) {
      origins.add(normalized);
    }
  }
  return Array.from(origins);
}

/**
 * Determines whether BillingPanel should initialize in the active syncing state.
 * Prevents `?upgraded=1` from locking the UI when Clerk Billing is disabled.
 */
export function shouldInitBillingSync(params: {
  upgradedParam: boolean;
  clerkEnabled: boolean;
  billingEnabled?: boolean;
}): boolean {
  return (
    params.upgradedParam &&
    params.clerkEnabled &&
    params.billingEnabled !== false
  );
}

/**
 * Preserves the last known boolean `billingEnabled` state across unprobed or
 * transient-error responses (`null` / `undefined`) so outages never flash UI state.
 */
export function resolveNextBillingEnabled(
  incoming: boolean | null | undefined,
  previous: boolean | undefined
): boolean | undefined {
  return typeof incoming === "boolean" ? incoming : previous;
}

/**
 * Merges a refreshed server or API entitlement snapshot into existing client state
 * while preserving the last known boolean `billingEnabled` flag across transient outages.
 */
export function mergeEntitlementUpdate(
  previous: BillingEntitlement,
  incoming: Pick<
    BillingEntitlement,
    "plan" | "isPro" | "features" | "subscription" | "jwtSynced"
  > & {
    isAuthenticated?: boolean;
    userId?: string | null;
    billingEnabled?: boolean | null;
  }
): BillingEntitlement {
  return {
    isAuthenticated: incoming.isAuthenticated ?? previous.isAuthenticated,
    userId: incoming.userId !== undefined ? incoming.userId : previous.userId,
    plan: incoming.plan,
    isPro: incoming.isPro,
    features: incoming.features,
    subscription: incoming.subscription,
    jwtSynced: incoming.jwtSynced,
    billingEnabled: resolveNextBillingEnabled(
      incoming.billingEnabled,
      previous.billingEnabled
    ),
  };
}

/**
 * Pure completion predicate for BillingPanel's bounded sync loop.
 */
export function isBillingSyncComplete(params: {
  expectProActivation: boolean;
  isPro: boolean;
  managedOutbound: boolean;
  jwtSynced: boolean;
  billingEnabled?: boolean | null;
}): boolean {
  if (params.billingEnabled === false) {
    return params.jwtSynced;
  }
  return params.expectProActivation
    ? params.isPro && params.managedOutbound && params.jwtSynced
    : params.jwtSynced;
}

export type UpgradedEffectAction =
  | "reset_handled"
  | "clear_disabled_noop"
  | "clear_signed_out"
  | "start_sync"
  | "noop";

/**
 * Pure state-transition decision for BillingPanel's post-checkout `?upgraded=1` effect.
 * Prevents same-session repeat-upgrade lockups and ensures `billingDisabled` flipping
 * `false -> true` mid-sync or post-sync never stomps active spinner or completion messages.
 */
export function resolveUpgradedEffectAction(params: {
  upgradedParam: boolean;
  billingDisabled: boolean;
  isLoaded: boolean;
  isSignedIn: boolean;
  syncInFlight: boolean;
  upgradedHandled: boolean;
}): UpgradedEffectAction {
  if (!params.upgradedParam) {
    return "reset_handled";
  }
  if (params.billingDisabled) {
    return !params.syncInFlight && !params.upgradedHandled
      ? "clear_disabled_noop"
      : "noop";
  }
  if (!params.isLoaded) {
    return "noop";
  }
  if (!params.isSignedIn) {
    return "clear_signed_out";
  }
  if (params.upgradedHandled) {
    return "noop";
  }
  return "start_sync";
}

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const LOOP_PREFIXES = ["/sign-in", "/sign-up", "/api/"];

/**
 * Sanitizes a user- or Clerk-provided redirect target.
 * Accepts safe relative paths AND same-origin absolute URLs (normalizing to
 * pathname + search + hash). Rejects open-redirect vectors (//, \, @, control chars,
 * non-matching origins, javascript:/data:) and auth/API loop paths.
 */
export function sanitizeRedirectPath(
  raw: string | string[] | null | undefined,
  allowedOrigins: readonly string[] = DEFAULT_ALLOWED_ORIGINS
): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || value.length === 0) return null;

  // Reject leading/trailing whitespace, control characters, or backslashes anywhere
  if (value !== value.trim()) return null;
  if (CONTROL_CHAR_RE.test(value) || value.includes("\\")) return null;

  let candidatePath = value;

  // Parse same-origin absolute http(s) URLs BEFORE rejecting "//"
  if (/^https?:\/\//i.test(value)) {
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      return null;
    }

    // Reject embedded credentials/userinfo (e.g. https://mail.hustlelaunch.com@evil.com)
    if (parsed.username || parsed.password) return null;

    const normalizedAllowed = new Set(
      allowedOrigins
        .map((origin) => {
          try {
            return new URL(origin).origin;
          } catch {
            return null;
          }
        })
        .filter((o): o is string => o !== null)
    );

    if (!normalizedAllowed.has(parsed.origin)) {
      return null;
    }

    candidatePath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  }

  // Must be a strict root-relative path without protocol-relative "//"
  if (!candidatePath.startsWith("/") || candidatePath.startsWith("//")) {
    return null;
  }

  // Reject any "//" in the pathname portion (e.g. https://mail.hustlelaunch.com//evil.com)
  const pathOnly = candidatePath.split(/[?#]/, 1)[0];
  if (pathOnly.includes("//")) return null;

  // Confirm WHATWG URL resolution stays strictly on sentinel origin
  try {
    const sentinel = "https://hustlemail.invalid";
    const resolved = new URL(candidatePath, sentinel);
    if (resolved.origin !== sentinel) return null;
    if (resolved.pathname.startsWith("//")) return null;

    // Prevent self-redirect loops and API endpoints
    const lowerPath = resolved.pathname.toLowerCase();
    for (const prefix of LOOP_PREFIXES) {
      if (
        lowerPath === prefix ||
        lowerPath.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`)
      ) {
        return null;
      }
    }

    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return null;
  }
}

export function buildAfterAuthUrl(params: {
  plan?: string | string[] | null;
  redirectUrl?: string | string[] | null;
  allowedOrigins?: readonly string[];
}): { afterAuthUrl: string; isProIntent: boolean; sanitizedRedirect: string | null } {
  const planVal = Array.isArray(params.plan) ? params.plan[0] : params.plan;
  const isProIntent = planVal === PRO_PLAN_SLUG;
  const sanitizedRedirect = sanitizeRedirectPath(
    params.redirectUrl,
    params.allowedOrigins
  );

  if (isProIntent) {
    return {
      afterAuthUrl: "/dashboard/billing?plan=pro",
      isProIntent: true,
      sanitizedRedirect,
    };
  }

  return {
    afterAuthUrl: sanitizedRedirect ?? "/dashboard",
    isProIntent: false,
    sanitizedRedirect,
  };
}

export function buildSwitchAuthHref(
  targetBase: "/sign-in" | "/sign-up",
  params: { isProIntent: boolean; sanitizedRedirect: string | null }
): string {
  const qs = new URLSearchParams();
  if (params.isProIntent) {
    qs.set("plan", PRO_PLAN_SLUG);
  }
  if (params.sanitizedRedirect) {
    qs.set("redirect_url", params.sanitizedRedirect);
  }
  const query = qs.toString();
  return query ? `${targetBase}?${query}` : targetBase;
}

export interface ParsedClerkBillingEvent {
  category: "subscription" | "subscriptionItem" | "paymentAttempt" | "user" | "other";
  eventType: string;
  objectId: string | null;
  clerkUserId: string | null;
  planSlug: string | null;
  status: string | null;
  entitledPro: boolean | null;
  periodEnd: number | null;
  canceledAt: number | null;
}

interface RawBillingItem {
  id?: string;
  status?: string;
  period_end?: number | null;
  canceled_at?: number | null;
  plan?: { slug?: string | null } | null;
}

function isItemProEntitled(
  item: RawBillingItem,
  nowMs: number = Date.now()
): boolean {
  if (item.plan?.slug !== PRO_PLAN_SLUG) return false;
  if (item.status === "active") return true;
  // In Clerk Billing, a canceled subscription item retains access until period_end.
  if (
    item.status === "canceled" &&
    typeof item.period_end === "number" &&
    item.period_end > nowMs
  ) {
    return true;
  }
  return false;
}

function selectRelevantBillingItem(
  items: RawBillingItem[],
  nowMs: number
): RawBillingItem | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  // Prefer an active/entitled Pro item over default free_user items.
  const entitledPro = items.find((item) => isItemProEntitled(item, nowMs));
  if (entitledPro) return entitledPro;
  const anyPro = items.find((item) => item.plan?.slug === PRO_PLAN_SLUG);
  if (anyPro) return anyPro;
  return items[0] ?? null;
}

/**
 * Pure parser for Clerk user & billing webhook payloads.
 * Handles the full Clerk dot-notation/camelCase billing event catalog and
 * distinguishes canceled (still entitled until period_end) from ended/expired.
 */
export function parseClerkBillingWebhookEvent(
  event: { type?: string; data?: Record<string, unknown> },
  nowMs: number = Date.now()
): ParsedClerkBillingEvent {
  const eventType = typeof event.type === "string" ? event.type : "unknown";
  const data = (event.data ?? {}) as Record<string, unknown>;
  const objectId = typeof data.id === "string" ? data.id : null;
  const payer = (data.payer ?? null) as
    | { user_id?: string | null; organization_id?: string | null }
    | null;
  const clerkUserId =
    typeof payer?.user_id === "string"
      ? payer.user_id
      : eventType.startsWith("user.") && typeof data.id === "string"
        ? data.id
        : null;

  if (eventType.startsWith("user.")) {
    return {
      category: "user",
      eventType,
      objectId,
      clerkUserId,
      planSlug: null,
      status: null,
      entitledPro: null,
      periodEnd: null,
      canceledAt: null,
    };
  }

  if (eventType.startsWith("subscription.")) {
    const items = Array.isArray(data.items) ? (data.items as RawBillingItem[]) : [];
    const selected = selectRelevantBillingItem(items, nowMs);
    const nonEntitledStatuses = new Set([
      "past_due",
      "ended",
      "expired",
      "abandoned",
      "incomplete",
    ]);
    const topLevelStatus = typeof data.status === "string" ? data.status : null;
    const forceNonEntitledStatus =
      eventType === "subscription.pastDue"
        ? "past_due"
        : topLevelStatus && nonEntitledStatuses.has(topLevelStatus)
          ? topLevelStatus
          : null;

    const status =
      forceNonEntitledStatus ??
      (typeof selected?.status === "string"
        ? selected.status
        : topLevelStatus);
    const planSlug = selected?.plan?.slug ?? null;
    const periodEnd =
      typeof selected?.period_end === "number" ? selected.period_end : null;
    const canceledAt =
      typeof selected?.canceled_at === "number"
        ? selected.canceled_at
        : typeof data.canceled_at === "number"
          ? data.canceled_at
          : null;

    const entitledPro =
      forceNonEntitledStatus !== null ||
      (status !== null && nonEntitledStatuses.has(status))
        ? false
        : selected
          ? isItemProEntitled(selected, nowMs)
          : false;

    return {
      category: "subscription",
      eventType,
      objectId,
      clerkUserId,
      planSlug,
      status,
      entitledPro,
      periodEnd,
      canceledAt,
    };
  }

  if (eventType.startsWith("subscriptionItem.")) {
    const item = data as unknown as RawBillingItem;
    const planSlug = item.plan?.slug ?? null;
    const status = typeof item.status === "string" ? item.status : null;
    const periodEnd =
      typeof item.period_end === "number" ? item.period_end : null;
    const canceledAt =
      typeof item.canceled_at === "number" ? item.canceled_at : null;

    let entitledPro = false;
    if (
      eventType === "subscriptionItem.ended" ||
      eventType === "subscriptionItem.expired" ||
      eventType === "subscriptionItem.pastDue" ||
      eventType === "subscriptionItem.abandoned" ||
      eventType === "subscriptionItem.incomplete"
    ) {
      entitledPro = false;
    } else if (eventType === "subscriptionItem.canceled") {
      // Canceled keeps Pro until period_end!
      entitledPro =
        planSlug === PRO_PLAN_SLUG &&
        typeof periodEnd === "number" &&
        periodEnd > nowMs;
    } else {
      entitledPro = isItemProEntitled(item, nowMs);
    }

    return {
      category: "subscriptionItem",
      eventType,
      objectId,
      clerkUserId,
      planSlug,
      status,
      entitledPro,
      periodEnd,
      canceledAt,
    };
  }

  if (eventType.startsWith("paymentAttempt.")) {
    return {
      category: "paymentAttempt",
      eventType,
      objectId,
      clerkUserId,
      planSlug: null,
      status: typeof data.status === "string" ? data.status : null,
      entitledPro: null,
      periodEnd: null,
      canceledAt: null,
    };
  }

  return {
    category: "other",
    eventType,
    objectId,
    clerkUserId,
    planSlug: null,
    status: null,
    entitledPro: null,
    periodEnd: null,
    canceledAt: null,
  };
}
