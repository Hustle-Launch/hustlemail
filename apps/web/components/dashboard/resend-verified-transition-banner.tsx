/**
 * Pure, SSR-testable one-time in-app banner shown on `/dashboard/settings` when a Pro
 * domain transitions from fallback sending (`noreply@mail.hustlelaunch.com`) to Resend
 * Verified, prompting a fresh self-only custom-domain test email.
 *
 * Accessibility & Safety Invariants:
 * - Semantic `<section aria-labelledby="...">` (never `role="status"` or `role="alert"` so
 *   Sonner's one-time toast remains the single polite live announcement without WCAG 4.1.3 noise).
 * - Never auto-sends an email: CTA either smoothly scrolls/focuses `#send-test-email` (where the
 *   signed-in owner explicitly clicks Send for their own verified email) or links to
 *   `/dashboard/mailboxes?domainId=...` when the domain has 0 writable mailboxes.
 * - Zero-PII CTA telemetry reuses `buildActivationEventAttributes` & `ActivationEventRecorder`
 *   on surface `settings_resend_verified_banner`.
 * @module components/dashboard/resend-verified-transition-banner
 */

"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, MailPlus, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  buildActivationEventAttributes,
  type ActivationEventRecorder,
} from "@/lib/analytics";
import { buildDomainMailboxesHref } from "@/lib/domains";

export interface ResendVerifiedTransitionBannerProps {
  domainId: string;
  domainName: string;
  writableMailboxCount: number;
  hadPriorFallbackTest: boolean;
  onSendTestEmailClick: () => void;
  onDismiss: () => void;
  onTrackEvent?: ActivationEventRecorder;
}

export function ResendVerifiedTransitionBanner({
  domainId,
  domainName,
  writableMailboxCount,
  hadPriorFallbackTest,
  onSendTestEmailClick,
  onDismiss,
  onTrackEvent,
}: ResendVerifiedTransitionBannerProps) {
  const hasWritableMailbox = writableMailboxCount > 0;
  const mailboxesHref = buildDomainMailboxesHref(domainId);

  return (
    <section
      aria-labelledby="resend-verified-transition-heading"
      data-testid="resend-verified-transition-banner"
      className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="resend-verified-transition-heading"
                className="text-sm font-semibold text-white"
              >
                Direct custom-domain sending is now active
              </h2>
              <span className="inline-flex max-w-full items-center rounded-full border border-emerald-500/35 bg-emerald-950/70 px-2 py-0.5 font-mono text-xs text-emerald-200 break-all">
                {domainName}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-emerald-100/90 break-words">
              <span className="font-mono text-white break-all">
                {domainName}
              </span>{" "}
              transitioned from platform fallback to{" "}
              <strong className="text-white">Resend Verified</strong>.{" "}
              {hasWritableMailbox
                ? hadPriorFallbackTest
                  ? `Your earlier test email used platform fallback — send one fresh test email below to confirm direct @${domainName} delivery to your signed-in account email.`
                  : `Send one fresh test email below to confirm direct @${domainName} delivery to your signed-in account email.`
                : `Create a personal or shared mailbox on ${domainName} so you can send a fresh self-only custom-domain test email.`}{" "}
              Nothing sends until you click Send for your own verified email
              address.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="resend-verified-banner-dismiss"
          aria-label="Dismiss Resend verified notice"
          onClick={onDismiss}
          className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-md text-emerald-200 transition-colors hover:bg-emerald-900/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {hasWritableMailbox ? (
          <Button
            type="button"
            data-testid="resend-verified-banner-send-cta"
            aria-label={`Send custom-domain test email for ${domainName}`}
            {...buildActivationEventAttributes({
              event: "cta_send_test_email",
              surface: "settings_resend_verified_banner",
            })}
            onClick={() => {
              onTrackEvent?.({
                domainId,
                event: "cta_send_test_email",
                surface: "settings_resend_verified_banner",
              });
              onSendTestEmailClick();
            }}
            className="min-h-10 bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-indigo-400"
          >
            <Send className="mr-2 h-4 w-4" aria-hidden="true" />
            Send custom-domain test email
            <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
          </Button>
        ) : (
          <Link
            href={mailboxesHref}
            data-testid="resend-verified-banner-create-mailbox-cta"
            aria-label={`Create a mailbox for ${domainName}`}
            {...buildActivationEventAttributes({
              event: "cta_create_mailbox",
              surface: "settings_resend_verified_banner",
            })}
            onClick={() =>
              onTrackEvent?.({
                domainId,
                event: "cta_create_mailbox",
                surface: "settings_resend_verified_banner",
              })
            }
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            <MailPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            Create a mailbox
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        )}
      </div>
    </section>
  );
}
