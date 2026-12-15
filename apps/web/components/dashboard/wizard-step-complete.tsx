/**
 * Pure, SSR-testable Setup Wizard Step 5 ("Complete") view.
 * Surfaces a tracked "Send test email" shortcut CTA (or "Create a mailbox" if 0 writable
 * mailboxes exist) once the custom domain verifies for Pro managed-outbound users, and
 * truthful fallback guidance when Resend custom-domain sending is still unsynced/pending/failed.
 * @module components/dashboard/wizard-step-complete
 */

"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Check, Mail, MailPlus, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SafeDomainRecord } from "@/lib/convex-api";
import {
  buildActivationEventAttributes,
  type ActivationEventRecorder,
} from "@/lib/analytics";
import {
  DEFAULT_FALLBACK_SENDER_EMAIL,
  buildDnsSettingsHref,
  buildDomainMailboxesHref,
  buildSendTestEmailHref,
  getFallbackSendingReason,
  isDomainOnFallbackSending,
  isDomainSendReady,
} from "@/lib/domains";

export interface WizardStepCompleteContentProps {
  domain: SafeDomainRecord | null;
  effectiveDomainName: string;
  mailboxes: ReadonlyArray<{ name: string; type: string }>;
  isPro: boolean;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
  onViewDnsRecords?: () => void;
  onTrackEvent?: ActivationEventRecorder;
}

export function WizardStepCompleteContent({
  domain,
  effectiveDomainName,
  mailboxes,
  isPro,
  hasManagedOutbound,
  isProLoading,
  onViewDnsRecords,
  onTrackEvent,
}: WizardStepCompleteContentProps) {
  const sendReady = Boolean(
    domain && domain.status !== "suspended" && isDomainSendReady(domain)
  );
  const showFallbackNotice = Boolean(
    domain && !isProLoading && isPro && isDomainOnFallbackSending(domain)
  );
  const fallbackReason = domain ? getFallbackSendingReason(domain) : "unsynced";
  const writableMailboxCount = mailboxes.filter(
    (mb) => mb.type !== "alias"
  ).length;
  const showManagedTestFlow = Boolean(
    domain && !isProLoading && hasManagedOutbound && sendReady
  );
  const showSendTestCta = showManagedTestFlow && writableMailboxCount > 0;
  const showCreateMailboxCta = showManagedTestFlow && writableMailboxCount === 0;

  const verifiedDomainId = domain?._id ?? null;
  const sendTestHref = verifiedDomainId
    ? buildSendTestEmailHref(verifiedDomainId)
    : null;
  const mailboxesHref = verifiedDomainId
    ? buildDomainMailboxesHref(verifiedDomainId)
    : null;
  const dnsSettingsHref = verifiedDomainId
    ? buildDnsSettingsHref(verifiedDomainId)
    : null;

  const resendEvent =
    fallbackReason === "unsynced" ? "cta_resend_sync" : "cta_resend_verify";
  const resendActionLabel =
    fallbackReason === "unsynced"
      ? "Sync with Resend"
      : fallbackReason === "failed"
        ? "Fix Resend DNS"
        : "Complete Resend verification";

  return (
    <div data-testid="wizard-step-complete" className="space-y-6 text-center">
      <div className="flex justify-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10">
          <Check className="h-8 w-8 text-emerald-400" aria-hidden="true" />
        </div>
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-white">
          {showFallbackNotice ? "Core DNS verified" : "You're all set!"}
        </h1>
        <p className="text-zinc-300 break-words">
          <strong className="text-white">{effectiveDomainName}</strong>{" "}
          {showFallbackNotice
            ? "passed MX, SPF, and 2048-bit DKIM checks and is active."
            : "is verified and active."}
        </p>

        {showFallbackNotice && verifiedDomainId && dnsSettingsHref && (
          <div
            data-testid="wizard-step-complete-fallback-notice"
            className="mx-auto mt-3 max-w-xl rounded-lg border border-amber-500/40 bg-amber-950/30 p-3.5 text-left text-sm text-amber-100 space-y-2"
          >
            <p className="break-words">
              {fallbackReason === "unsynced"
                ? "Custom-domain sending is not synced with Resend yet."
                : fallbackReason === "failed"
                  ? "Resend custom-domain verification failed."
                  : "Resend custom-domain verification is still pending."}{" "}
              Outbound mail sends via{" "}
              <code className="font-mono text-amber-200 break-all">
                {DEFAULT_FALLBACK_SENDER_EMAIL}
              </code>{" "}
              (with your custom Reply-To) until Resend verifies.
            </p>
            <div>
              <Link
                href={dnsSettingsHref}
                aria-label={`${resendActionLabel} for ${effectiveDomainName}`}
                {...buildActivationEventAttributes({
                  event: resendEvent,
                  surface: "wizard_step_5",
                })}
                onClick={() =>
                  onTrackEvent?.({
                    domainId: verifiedDomainId,
                    event: resendEvent,
                    surface: "wizard_step_5",
                  })
                }
                className="inline-flex items-center gap-1 font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 rounded"
              >
                {resendActionLabel}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {mailboxes.length > 0 && (
        <div className="rounded-lg bg-zinc-800 p-4">
          <p className="text-sm text-zinc-400">Your mailboxes:</p>
          <div className="mt-2 space-y-1">
            {mailboxes.map((mb) => (
              <p key={mb.name} className="text-white break-all">
                {mb.name}@{effectiveDomainName}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* 2-tier CTA layout: primary + secondary row above lightweight utility links */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
          {showSendTestCta && verifiedDomainId && sendTestHref ? (
            <>
              <Button
                asChild
                className="min-h-10 w-full sm:w-auto bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                <Link
                  href={sendTestHref}
                  data-testid="wizard-send-test-email-cta"
                  aria-label={`Send test email for ${effectiveDomainName}`}
                  {...buildActivationEventAttributes({
                    event: "cta_send_test_email",
                    surface: "wizard_step_5",
                  })}
                  onClick={() =>
                    onTrackEvent?.({
                      domainId: verifiedDomainId,
                      event: "cta_send_test_email",
                      surface: "wizard_step_5",
                    })
                  }
                >
                  <Send className="mr-2 h-4 w-4" aria-hidden="true" />
                  Send test email
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="min-h-10 w-full sm:w-auto border-zinc-600 text-zinc-100 hover:bg-zinc-800"
              >
                <Link href="/mail/inbox">
                  <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
                  Open Web Mail
                </Link>
              </Button>
            </>
          ) : showCreateMailboxCta && verifiedDomainId && mailboxesHref ? (
            <>
              <Button
                asChild
                className="min-h-10 w-full sm:w-auto bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                <Link
                  href={mailboxesHref}
                  data-testid="wizard-create-mailbox-cta"
                  aria-label={`Create a mailbox for ${effectiveDomainName}`}
                  {...buildActivationEventAttributes({
                    event: "cta_create_mailbox",
                    surface: "wizard_step_5",
                  })}
                  onClick={() =>
                    onTrackEvent?.({
                      domainId: verifiedDomainId,
                      event: "cta_create_mailbox",
                      surface: "wizard_step_5",
                    })
                  }
                >
                  <MailPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  Create a mailbox
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="min-h-10 w-full sm:w-auto border-zinc-600 text-zinc-100 hover:bg-zinc-800"
              >
                <Link href="/mail/inbox">
                  <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
                  Open Web Mail
                </Link>
              </Button>
            </>
          ) : (
            <>
              <Button
                asChild
                className="min-h-10 w-full sm:w-auto bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                <Link href="/mail/inbox">
                  <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
                  Open Web Mail
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="min-h-10 w-full sm:w-auto border-zinc-600 text-zinc-100 hover:bg-zinc-800"
              >
                <Link href="/dashboard">Go to Dashboard</Link>
              </Button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 text-sm">
          {showManagedTestFlow && (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="text-zinc-300 hover:text-white"
            >
              <Link href="/dashboard">Go to Dashboard</Link>
            </Button>
          )}
          {domain && onViewDnsRecords && (
            <Button
              type="button"
              onClick={onViewDnsRecords}
              variant="ghost"
              size="sm"
              className="text-zinc-300 hover:text-white"
            >
              View DNS Records
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
