/**
 * Client-safe, zero-PII activation CTA analytics helpers.
 * Pairs deterministic `data-analytics-*` DOM attributes and SSR-safe browser `CustomEvent`
 * dispatch with fire-and-forget persistence into Convex's existing `activityLog` table
 * (`domains:recordActivationEvent`).
 */

import type {
  ActivationEventName,
  ActivationEventSurface,
  RecordActivationEventResult,
} from "@/lib/convex-api";

export const ACTIVATION_ANALYTICS_CUSTOM_EVENT = "hustlemail:analytics" as const;

export const ALLOWED_ACTIVATION_EVENTS: ReadonlySet<ActivationEventName> =
  new Set<ActivationEventName>([
    "cta_send_test_email",
    "cta_resend_sync",
    "cta_resend_verify",
    "cta_verify_dns",
    "cta_create_mailbox",
  ]);

export const ALLOWED_ACTIVATION_SURFACES: ReadonlySet<ActivationEventSurface> =
  new Set<ActivationEventSurface>([
    "wizard_step_5",
    "dashboard_onboarding_checklist",
    "dashboard_readiness_nudge",
    "dashboard_domain_card",
    "settings_resend_verified_banner",
    "analytics_activation_funnel",
  ]);

/**
 * Valid `(surface, event)` CTA pairs mirroring `convex/lib/domains.ts#ACTIVATION_VALID_SURFACE_EVENTS`.
 */
export const ALLOWED_ACTIVATION_SURFACE_EVENTS: Readonly<
  Record<ActivationEventSurface, readonly ActivationEventName[]>
> = {
  wizard_step_5: [
    "cta_send_test_email",
    "cta_resend_sync",
    "cta_resend_verify",
    "cta_create_mailbox",
  ],
  dashboard_onboarding_checklist: [
    "cta_create_mailbox",
    "cta_verify_dns",
    "cta_send_test_email",
  ],
  dashboard_readiness_nudge: [
    "cta_resend_sync",
    "cta_resend_verify",
    "cta_create_mailbox",
    "cta_send_test_email",
  ],
  dashboard_domain_card: [
    "cta_resend_sync",
    "cta_resend_verify",
    "cta_send_test_email",
  ],
  settings_resend_verified_banner: [
    "cta_send_test_email",
    "cta_create_mailbox",
  ],
  analytics_activation_funnel: [
    "cta_send_test_email",
    "cta_create_mailbox",
  ],
};

const ALLOWED_ACTIVATION_PAIR_SET = new Set<string>(
  Object.entries(ALLOWED_ACTIVATION_SURFACE_EVENTS).flatMap(([surface, events]) =>
    events.map((event) => `${surface}:${event}`)
  )
);

export function isAllowedActivationSurfaceEvent(
  surface: string,
  event: string
): boolean {
  return ALLOWED_ACTIVATION_PAIR_SET.has(`${surface}:${event}`);
}

export function formatActivationEventLabel(event: string): string {
  switch (event) {
    case "cta_send_test_email":
      return "Send test email CTA";
    case "cta_resend_sync":
      return "Sync with Resend CTA";
    case "cta_resend_verify":
      return "Verify Resend DNS CTA";
    case "cta_verify_dns":
      return "Verify core DNS CTA";
    case "cta_create_mailbox":
      return "Create mailbox CTA";
    default:
      return "Activation CTA";
  }
}

export function formatActivationSurfaceLabel(surface: string | null): string {
  switch (surface) {
    case "wizard_step_5":
      return "Setup Wizard Step 5";
    case "dashboard_onboarding_checklist":
      return "Onboarding Checklist";
    case "dashboard_readiness_nudge":
      return "Sending Readiness Nudge";
    case "dashboard_domain_card":
      return "Dashboard Domain Card";
    case "settings_resend_verified_banner":
      return "Settings Resend Verified Banner";
    case "analytics_activation_funnel":
      return "Analytics Activation Funnel";
    default:
      return "Lifecycle Milestone";
  }
}

export function formatActivationMilestoneLabel(stage: string): string {
  switch (stage) {
    case "domain_added":
      return "Domain added";
    case "domain_verified":
      return "Core DNS & DKIM verified";
    case "resend_verified":
      return "Resend custom sending verified";
    case "test_email_sent":
      return "Confirmed test email sent";
    default:
      return "Activation milestone";
  }
}

export interface ActivationEventPayload {
  domainId: string;
  event: ActivationEventName;
  surface: ActivationEventSurface;
}

export type ActivationEventRecorder = (
  payload: ActivationEventPayload
) => void;

export function isValidActivationEventPayload(
  payload: Partial<ActivationEventPayload> | null | undefined
): payload is ActivationEventPayload {
  if (!payload || typeof payload !== "object") return false;
  if (
    typeof payload.domainId !== "string" ||
    !payload.domainId.trim() ||
    payload.domainId.trim().length > 128
  ) {
    return false;
  }
  if (
    typeof payload.event !== "string" ||
    !ALLOWED_ACTIVATION_EVENTS.has(payload.event as ActivationEventName)
  ) {
    return false;
  }
  if (
    typeof payload.surface !== "string" ||
    !ALLOWED_ACTIVATION_SURFACES.has(payload.surface as ActivationEventSurface)
  ) {
    return false;
  }
  if (!isAllowedActivationSurfaceEvent(payload.surface, payload.event)) {
    return false;
  }
  return true;
}

/**
 * Deterministic DOM attributes attached to tracked activation CTAs for observability and SSR testing.
 * Contains zero PII (only allowlisted event & surface names).
 */
export function buildActivationEventAttributes(params: {
  event: ActivationEventName;
  surface: ActivationEventSurface;
}): {
  "data-analytics-event": ActivationEventName;
  "data-analytics-surface": ActivationEventSurface;
} {
  return {
    "data-analytics-event": params.event,
    "data-analytics-surface": params.surface,
  };
}

/**
 * Dispatches a non-PII client-side `CustomEvent("hustlemail:analytics")` when running in a browser.
 * Safe no-op under SSR (`window === undefined`) and swallows dispatch errors.
 */
export function emitClientAnalyticsEvent(params: {
  event: ActivationEventName;
  surface: ActivationEventSurface;
}): boolean {
  if (
    !ALLOWED_ACTIVATION_EVENTS.has(params.event) ||
    !ALLOWED_ACTIVATION_SURFACES.has(params.surface) ||
    !isAllowedActivationSurfaceEvent(params.surface, params.event)
  ) {
    return false;
  }
  if (typeof window === "undefined" || typeof CustomEvent === "undefined") {
    return false;
  }
  try {
    window.dispatchEvent(
      new CustomEvent(ACTIVATION_ANALYTICS_CUSTOM_EVENT, {
        detail: {
          category: "activation",
          event: params.event,
          surface: params.surface,
        },
      })
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Fire-and-forget wrapper invoking the browser event + optional Convex `activityLog` recorder.
 * Never throws or blocks link navigation even if the backend mutation rejects.
 */
export function trackActivationEventFireAndForget(
  payload: ActivationEventPayload,
  persistFn?: (args: ActivationEventPayload) => Promise<RecordActivationEventResult | unknown>
): void {
  if (!isValidActivationEventPayload(payload)) return;
  const normalized: ActivationEventPayload = {
    domainId: payload.domainId.trim(),
    event: payload.event,
    surface: payload.surface,
  };
  emitClientAnalyticsEvent({
    event: normalized.event,
    surface: normalized.surface,
  });
  if (!persistFn) return;
  try {
    void Promise.resolve(persistFn(normalized)).catch(() => {
      // Best-effort telemetry must never interrupt CTA navigation
    });
  } catch {
    // Best-effort telemetry must never interrupt CTA navigation
  }
}
