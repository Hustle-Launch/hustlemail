/**
 * Reusable, accessible DNS Records, Resend Custom-Domain Sync, Live Verification,
 * and DKIM Key Rotation panel.
 *
 * Exports:
 * - `DomainDnsPanelContent`: Pure presentational component (zero Convex/Clerk hooks)
 *   for deterministic SSR unit testing across all states.
 * - `DomainDnsPanel`: Live Convex-wired container supporting:
 *   - `view="full"` (Domain Settings `/dashboard/settings#dns-dkim`)
 *   - `view="records"` (Setup Wizard Step 3)
 *   - `view="verify"` (Setup Wizard Step 4)
 * @module components/dashboard/domain-dns-panel
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useAction, useMutation } from "convex/react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Copy,
  Key,
  Loader2,
  RefreshCw,
  RotateCw,
  Shield,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  domainActionsCompleteDkimRotationRef,
  domainActionsPrepareDkimRotationRef,
  domainActionsRetryKeyGenerationRef,
  domainActionsVerifyRef,
  domainsCancelDkimRotationRef,
  type DomainDnsRecords,
  type DomainVerificationCheck,
  type SafeDomainRecord,
} from "@/lib/convex-api";
import {
  MAX_SCHEDULED_DNS_RETRIES,
  MAX_SCHEDULED_RESEND_RETRIES,
  formatConvexError,
  formatFullDnsHost,
  formatResendRecordLabel,
  formatZoneFileTxtValue,
  getDomainStatusMeta,
  getEffectiveDomainStatus,
  getResendStatusMeta,
  isDomainResendVerified,
  isDomainSendReady,
  shouldAutoAdvanceVerifiedStep,
  splitDnsTxtChunks,
  type EffectiveDomainStatus,
  type ResendDnsRecord,
} from "@/lib/domains";

export type DomainDnsPanelView = "full" | "records" | "verify";

export interface DomainDnsPanelProps {
  domain: SafeDomainRecord;
  dnsRecords: DomainDnsRecords;
  view?: DomainDnsPanelView;
  showDkimRotation?: boolean;
  isPro?: boolean;
  isProLoading?: boolean;
  initialResendSyncError?: string | null;
  initialResendSyncUpgradeUrl?: string | null;
  onResendSynced?: () => void;
  onVerified?: () => void;
  onContinueWithFallback?: () => void;
  onStatusAnnounce?: (message: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

export type CopyFallbackError =
  | string
  | { label: string; value: string; message: string };

export interface DomainDnsPanelContentProps {
  domain: SafeDomainRecord;
  dnsRecords: DomainDnsRecords;
  view: DomainDnsPanelView;
  showDkimRotation: boolean;
  isPro: boolean;
  isProLoading: boolean;
  isVerifying: boolean;
  isSyncingResend: boolean;
  isRetryingKeygen: boolean;
  isRotating: boolean;
  isBusy: boolean;
  nowMs: number;
  activeChecks: DomainVerificationCheck[] | null;
  liveResendRecords?: ResendDnsRecord[] | null;
  actionError: string | null;
  actionWarning?: string | null;
  actionSuccess: string | null;
  resendSyncError: string | null;
  resendSyncUpgradeUrl: string | null;
  resendSyncNotice: string | null;
  rotationError: string | null;
  rotationNotice: string | null;
  copiedKey: string | null;
  copyError: CopyFallbackError | null;
  localAnnouncement?: string;
  hasExternalAnnouncer: boolean;
  onCopy: (key: string, label: string, value: string) => void;
  onVerifyNow: () => void;
  onSyncResend: () => void;
  onRetryKeygen: () => void;
  onPrepareRotation: () => void;
  onCompleteRotation: () => void;
  onOpenCancelRotation: () => void;
  onContinueWithFallback?: () => void;
}

function formatTimestamp(tsMs: number | undefined): string {
  if (typeof tsMs !== "number" || !Number.isFinite(tsMs)) return "—";
  try {
    return `${new Date(tsMs).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    })} UTC`;
  } catch {
    return "—";
  }
}

function formatShortDate(tsMs: number | undefined): string {
  if (typeof tsMs !== "number" || !Number.isFinite(tsMs)) return "—";
  try {
    return new Date(tsMs).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return "—";
  }
}

function VerificationStatusBadge({
  state,
}: {
  state: EffectiveDomainStatus;
}) {
  const meta = getDomainStatusMeta(state);
  if (meta.tone === "emerald") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        {meta.label}
      </span>
    );
  }
  if (meta.tone === "indigo") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        {meta.label}
      </span>
    );
  }
  if (meta.tone === "amber") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        {meta.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-medium text-red-300">
      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function ResendStatusBadge({
  status,
  rawStatus,
}: {
  status: string | undefined;
  rawStatus?: string;
}) {
  const meta = getResendStatusMeta(status, rawStatus);
  if (meta.tone === "emerald") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        {meta.label}
      </span>
    );
  }
  if (meta.tone === "amber") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        {meta.label}
      </span>
    );
  }
  if (meta.tone === "red") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-medium text-red-300">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        {meta.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-2.5 py-0.5 text-xs font-medium text-zinc-200">
      <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function ResendRecordStatusPill({ status }: { status?: string }) {
  const norm = (status ?? "pending").toLowerCase();
  if (norm === "verified") {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Verified
      </span>
    );
  }
  if (norm === "failed" || norm === "partially_failed") {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-300">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Failed
      </span>
    );
  }
  if (norm === "temporary_failure") {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-200">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Temporary failure
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-200">
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      {norm === "not_started" ? "Not started" : "Pending"}
    </span>
  );
}

interface CopyFieldRowProps {
  label: string;
  value: string;
  hint?: string;
  copyKey: string;
  copiedKey: string | null;
  copyAriaLabel: string;
  onCopy: (key: string, label: string, value: string) => void;
}

function CopyFieldRow({
  label,
  value,
  hint,
  copyKey,
  copiedKey,
  copyAriaLabel,
  onCopy,
}: CopyFieldRowProps) {
  const isCopied = copiedKey === copyKey;
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 rounded-md bg-zinc-900/70 px-3 py-2">
      <div className="min-w-0 flex-1 space-y-0.5">
        <span className="block text-xs font-medium text-zinc-300">{label}</span>
        <code className="block break-all font-mono text-xs sm:text-sm text-zinc-100 select-all">
          {value}
        </code>
        {hint && (
          <p className="text-xs text-zinc-400 break-all">
            Full host: <span className="font-mono text-zinc-300">{hint}</span>
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={copyAriaLabel}
        onClick={() => onCopy(copyKey, label, value)}
        className="min-h-8 shrink-0 self-start border-zinc-700 bg-zinc-950/70 px-2.5 text-xs text-zinc-100 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        {isCopied ? (
          <>
            <Check
              className="mr-1.5 h-3.5 w-3.5 text-emerald-300"
              aria-hidden="true"
            />
            Copied
          </>
        ) : (
          <>
            <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Copy
          </>
        )}
      </Button>
    </div>
  );
}

interface SplitTxtDisclosureProps {
  id: string;
  splitValue: string;
  chunkCount: number;
  copyKey: string;
  copiedKey: string | null;
  recordLabel?: string;
  copyAriaLabel?: string;
  onCopy: (key: string, label: string, value: string) => void;
}

function SplitTxtDisclosure({
  id,
  splitValue,
  chunkCount,
  copyKey,
  copiedKey,
  recordLabel = "DKIM TXT",
  copyAriaLabel,
  onCopy,
}: SplitTxtDisclosureProps) {
  const [open, setOpen] = useState(false);
  const isCopied = copiedKey === copyKey;
  const resolvedAriaLabel =
    copyAriaLabel ?? `Copy 255-character split ${recordLabel} value`;

  if (!splitValue || chunkCount <= 1) return null;

  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950/60 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex min-h-8 items-center gap-1.5 rounded px-1.5 text-left text-xs font-medium text-indigo-300 hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          {open ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          255-char split TXT format ({chunkCount} strings for Route 53 / BIND)
        </button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={resolvedAriaLabel}
          onClick={() =>
            onCopy(copyKey, `Split 255-char ${recordLabel}`, splitValue)
          }
          className="min-h-8 border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-100 hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          {isCopied ? (
            <>
              <Check
                className="mr-1.5 h-3.5 w-3.5 text-emerald-300"
                aria-hidden="true"
              />
              Copied split TXT
            </>
          ) : (
            <>
              <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Copy split TXT
            </>
          )}
        </Button>
      </div>
      <div id={id} hidden={!open} className="space-y-1.5">
        <p className="text-xs text-zinc-400">
          Most DNS UIs (Cloudflare, Namecheap, Vercel DNS) accept the single
          value above. Use this quoted format if your DNS provider enforces
          manual 255-character TXT string splitting.
        </p>
        <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded bg-zinc-900 p-2.5 font-mono text-xs text-zinc-200 select-all">
          {splitValue}
        </pre>
      </div>
    </div>
  );
}

/**
 * Pure presentational DNS + Resend Verification + DKIM Rotation UI.
 * Zero Convex or Clerk hooks so every state can be SSR-tested directly.
 */
export function DomainDnsPanelContent({
  domain,
  dnsRecords,
  view,
  showDkimRotation,
  isPro,
  isProLoading,
  isVerifying,
  isSyncingResend,
  isRetryingKeygen,
  isRotating,
  isBusy,
  nowMs,
  activeChecks,
  liveResendRecords,
  actionError,
  actionWarning = null,
  actionSuccess,
  resendSyncError,
  resendSyncUpgradeUrl,
  resendSyncNotice,
  rotationError,
  rotationNotice,
  copiedKey,
  copyError,
  localAnnouncement = "",
  hasExternalAnnouncer,
  onCopy,
  onVerifyNow,
  onSyncResend,
  onRetryKeygen,
  onPrepareRotation,
  onCompleteRotation,
  onOpenCancelRotation,
  onContinueWithFallback,
}: DomainDnsPanelContentProps) {
  const effectiveState = getEffectiveDomainStatus(domain);
  const sendReady = isDomainSendReady(domain);
  const resendInfo = dnsRecords.resend;
  const resendSynced = Boolean(resendInfo?.domainId || domain.resendDomainId);
  const resendStatus = resendInfo?.status ?? domain.resendStatus;
  const resendRawStatus = resendInfo?.rawStatus ?? domain.resendRawStatus;
  const resendVerified = isDomainResendVerified({
    status: domain.status,
    resendDomainId: resendInfo?.domainId ?? domain.resendDomainId,
    resendStatus,
  });
  const isSuspended = domain.status === "suspended";
  const resendNotFound = resendRawStatus === "not_found";
  const resendAttempts =
    resendInfo?.verifyAttempts ?? domain.resendVerifyAttempts ?? 0;
  const resendNextCheckAt = resendInfo?.nextCheckAt ?? domain.resendNextCheckAt;
  const resendLastError = resendInfo?.lastError ?? domain.resendLastError;
  const resendRecords: ResendDnsRecord[] =
    liveResendRecords ?? resendInfo?.records ?? domain.resendRecords ?? [];

  const dkimGenerating = dnsRecords.dkim.dkimStatus === "generating";
  const dkimKeyMissing = dnsRecords.dkim.pendingProvisioning;
  const isKeygenStalled =
    dkimGenerating &&
    typeof domain.dkimGenerationStartedAt === "number" &&
    nowMs - domain.dkimGenerationStartedAt >= 2 * 60_000;
  const canRetryKeygen =
    domain.status !== "suspended" &&
    ((dkimKeyMissing && !dkimGenerating) || isKeygenStalled);

  const recordItems = useMemo(
    () => [
      {
        id: "dkim",
        checkType: "TXT (DKIM)",
        type: dnsRecords.dkim.type,
        host: dnsRecords.dkim.host,
        value: dnsRecords.dkim.value,
        splitValue: dnsRecords.dkim.splitValue,
        chunks: dnsRecords.dkim.chunks,
        description: dnsRecords.dkim.description,
        required: true,
        generating: dnsRecords.dkim.dkimStatus === "generating",
        missingKey: dnsRecords.dkim.pendingProvisioning,
      },
      {
        id: "mx",
        checkType: "MX",
        type: dnsRecords.mx.type,
        host: dnsRecords.mx.host,
        value: dnsRecords.mx.value,
        priority: String(dnsRecords.mx.priority),
        description: dnsRecords.mx.description,
        required: true,
        generating: false,
        missingKey: false,
      },
      {
        id: "spf",
        checkType: "TXT (SPF)",
        type: dnsRecords.spf.type,
        host: dnsRecords.spf.host,
        value: dnsRecords.spf.value,
        description: dnsRecords.spf.description,
        required: true,
        generating: false,
        missingKey: false,
      },
      {
        id: "dmarc",
        checkType: "TXT (DMARC)",
        type: dnsRecords.dmarc.type,
        host: dnsRecords.dmarc.host,
        value: dnsRecords.dmarc.value,
        description: dnsRecords.dmarc.description,
        required: false,
        generating: false,
        missingKey: false,
      },
      {
        id: "webmail",
        checkType: "CNAME",
        type: dnsRecords.webmail.type,
        host: dnsRecords.webmail.host,
        value: dnsRecords.webmail.value,
        description: dnsRecords.webmail.description,
        required: false,
        generating: false,
        missingKey: false,
      },
    ],
    [dnsRecords]
  );

  const checkByType = useMemo(() => {
    const map = new Map<string, DomainVerificationCheck>();
    for (const check of activeChecks ?? []) {
      map.set(check.type, check);
    }
    return map;
  }, [activeChecks]);

  const attempts = domain.dnsVerificationAttempts ?? 0;
  const showRecords = view === "full" || view === "records";
  const showVerifyControls = view === "full" || view === "verify";

  const showProSyncButton =
    isPro &&
    !isProLoading &&
    domain.status !== "suspended" &&
    (!resendSynced ||
      resendNotFound ||
      resendStatus === "failed" ||
      view !== "verify");

  const syncButtonLabel = !resendSynced
    ? "Sync with Resend"
    : resendNotFound || resendStatus === "failed"
      ? "Re-sync with Resend"
      : "Refresh Resend Records";

  const resendAutoCheckSummary =
    resendStatus === "pending"
      ? resendAttempts === 0
        ? `Scheduled auto-check queued${resendNextCheckAt ? ` · Next check ${formatTimestamp(resendNextCheckAt)}` : ""}`
        : `Auto-check ${resendAttempts} of ${MAX_SCHEDULED_RESEND_RETRIES}${resendNextCheckAt ? ` · Next check ${formatTimestamp(resendNextCheckAt)}` : ""}`
      : null;

  return (
    <div className="space-y-5" aria-busy={isBusy || undefined}>
      {!hasExternalAnnouncer && (
        <div role="status" aria-live="polite" className="sr-only">
          {localAnnouncement}
        </div>
      )}

      {/* Status & Verification Summary Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-medium text-white break-all">
              {domain.name}
            </span>
            <VerificationStatusBadge state={effectiveState} />
            {resendSynced && !isSuspended && (
              <ResendStatusBadge
                status={resendStatus}
                rawStatus={resendRawStatus}
              />
            )}
            {domain.dkimSelector && !dkimKeyMissing && (
              <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-200">
                RSA-2048 · {domain.dkimSelector}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-300">
            {effectiveState === "suspended" ? (
              "Domain is suspended — mail routing and DNS checks are disabled."
            ) : effectiveState === "verifying" ? (
              sendReady ? (
                resendSynced
                  ? "Checking live MX, SPF, DKIM, and Resend DNS records… Outbound sending remains active while verification runs."
                  : "Checking live MX, SPF, and DKIM DNS records… Outbound sending remains active while verification runs."
              ) : resendSynced ? (
                "Checking live MX, SPF, DKIM, and Resend DNS records…"
              ) : (
                "Checking live MX, SPF, and DKIM DNS records…"
              )
            ) : sendReady ? (
              <>
                {resendSynced
                  ? resendVerified
                    ? "Core DNS & Resend custom sending verified — outbound mail sends directly from your custom domain"
                    : "Core MX, SPF & DKIM verified · Outbound mail uses noreply@mail.hustlelaunch.com until Resend verifies"
                  : "MX, SPF, and DKIM verified"}
                {domain.dkimVerifiedAt
                  ? ` · DKIM verified ${formatShortDate(domain.dkimVerifiedAt)}`
                  : ""}
                {domain.dnsLastCheckedAt
                  ? ` · Last checked ${formatTimestamp(domain.dnsLastCheckedAt)}`
                  : ""}
              </>
            ) : dkimGenerating ? (
              isKeygenStalled
                ? "DKIM key generation appears stalled. Click Retry Key Generation to generate your 2048-bit RSA key pair."
                : "Generating a unique 2048-bit RSA DKIM key pair on the server…"
            ) : effectiveState === "failed" ? (
              <>
                {domain.status === "active" && domain.dkimStatus === "verified"
                  ? "Outbound sending is paused until SPF verifies in DNS."
                  : domain.status === "active"
                    ? "Outbound sending is paused until DKIM & SPF verify in DNS."
                    : `Verification failed${attempts >= MAX_SCHEDULED_DNS_RETRIES ? ` after ${attempts} scheduled checks` : ""}. Update your DNS records and click Re-check now.`}
                {domain.dnsLastCheckedAt
                  ? ` · Last checked ${formatTimestamp(domain.dnsLastCheckedAt)}`
                  : ""}
              </>
            ) : effectiveState === "dkim_unverified" ? (
              <>
                Publish your 2048-bit RSA DKIM TXT record and click Verify now
                to unlock outbound sending.
                {attempts > 0
                  ? ` · Auto-check ${attempts} of ${MAX_SCHEDULED_DNS_RETRIES}`
                  : domain.dnsNextCheckAt
                    ? " · Scheduled auto-check queued"
                    : ""}
                {domain.dnsNextCheckAt
                  ? ` · Next check ${formatTimestamp(domain.dnsNextCheckAt)}`
                  : ""}
              </>
            ) : (
              <>
                Publish the DNS records below at your DNS provider, then click
                Verify now.
                {attempts > 0
                  ? ` · Auto-check ${attempts} of ${MAX_SCHEDULED_DNS_RETRIES}`
                  : domain.dnsNextCheckAt
                    ? " · Scheduled auto-check queued"
                    : ""}
                {domain.dnsNextCheckAt
                  ? ` · Next check ${formatTimestamp(domain.dnsNextCheckAt)}`
                  : ""}
              </>
            )}
          </p>
        </div>

        {showVerifyControls && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canRetryKeygen && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={onRetryKeygen}
                className="min-h-9 border-amber-500/50 text-amber-200 hover:bg-amber-950/40"
              >
                {isRetryingKeygen ? (
                  <>
                    <Loader2
                      className="mr-2 h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Generating…
                  </>
                ) : (
                  <>
                    <Key className="mr-2 h-4 w-4" aria-hidden="true" />
                    Retry Key Generation
                  </>
                )}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              disabled={
                isBusy ||
                domain.status === "suspended" ||
                effectiveState === "verifying" ||
                dkimGenerating ||
                dkimKeyMissing
              }
              onClick={onVerifyNow}
              className="min-h-9 bg-indigo-600 text-white hover:bg-indigo-500"
            >
              {isVerifying || effectiveState === "verifying" ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Verifying…
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                  {activeChecks || sendReady ? "Re-check now" : "Verify now"}
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Discrete alerts */}
      {copyError && (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200 break-words"
        >
          <p>{typeof copyError === "string" ? copyError : copyError.message}</p>
          {typeof copyError !== "string" && copyError.value && (
            <div className="space-y-1">
              <span className="block text-xs font-medium text-amber-100">
                {copyError.label}:
              </span>
              <code className="block break-all rounded bg-zinc-950/80 px-2.5 py-1.5 font-mono text-xs text-zinc-100 select-all">
                {copyError.value}
              </code>
            </div>
          )}
        </div>
      )}

      {(actionError || (!sendReady && domain.dnsLastError && !actionSuccess && !actionWarning)) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">
            {actionError ?? domain.dnsLastError}
          </span>
        </div>
      )}

      {actionWarning && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">{actionWarning}</span>
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300"
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">{actionSuccess}</span>
        </div>
      )}

      {/* Section 1: Custom-Domain Outbound Sending (Resend) */}
      <div
        className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 space-y-4"
        data-testid="resend-domain-section"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Cloud
              className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300"
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-medium text-white">
                  Custom-Domain Outbound Sending (Resend)
                </h3>
                {isSuspended ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-medium text-red-300">
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Suspended
                  </span>
                ) : (
                  <ResendStatusBadge
                    status={resendSynced ? resendStatus : undefined}
                    rawStatus={resendRawStatus}
                  />
                )}
                {resendInfo?.region && !isSuspended && (
                  <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-200">
                    {resendInfo.region}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-300">
                {isSuspended
                  ? "Domain is suspended — custom-domain sending and Resend verification checks are disabled."
                  : resendSynced
                    ? resendVerified
                      ? `Verified in Resend${resendInfo?.lastVerifiedAt ? ` (${formatShortDate(resendInfo.lastVerifiedAt)})` : ""}. Outbound emails send directly from @${domain.name}.`
                      : resendNotFound
                        ? "This domain was removed from Resend. Click Re-sync with Resend to reconnect it and fetch fresh DNS records."
                        : `Add these Resend DNS records so outbound mail sends directly from @${domain.name}. Subdomains like send and resend._domainkey do not replace your root @ MX or SPF records below.`
                    : "Sync your custom domain with Resend to fetch exact DKIM and Return-Path DNS records for direct @custom-domain sending."}
              </p>
              {!isSuspended && resendAutoCheckSummary && (
                <p className="text-xs text-amber-200">
                  {resendAutoCheckSummary}
                </p>
              )}
              {resendInfo?.returnPath && (
                <p className="text-xs text-zinc-300">
                  Return-Path host:{" "}
                  <code className="font-mono text-zinc-100">
                    {resendInfo.returnPath}
                  </code>
                </p>
              )}
            </div>
          </div>

          {showProSyncButton && (
            <Button
              type="button"
              variant={
                !resendSynced || resendNotFound || resendStatus === "failed"
                  ? "default"
                  : "outline"
              }
              size="sm"
              disabled={isBusy}
              onClick={onSyncResend}
              className={cn(
                "min-h-9 shrink-0",
                !resendSynced || resendNotFound || resendStatus === "failed"
                  ? "bg-indigo-600 text-white hover:bg-indigo-500"
                  : "border-zinc-600 text-zinc-100 hover:bg-zinc-800"
              )}
            >
              {isSyncingResend ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Syncing Resend…
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                  {syncButtonLabel}
                </>
              )}
            </Button>
          )}
        </div>

        {/* Free / Downgraded Pro callout (suppressed while Clerk is hydrating to avoid upsell flash) */}
        {!isPro && !isProLoading && (
          <div
            data-testid="resend-pro-callout"
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-indigo-500/30 bg-indigo-950/25 px-3.5 py-2.5 text-xs text-zinc-200"
          >
            <span>
              {resendSynced
                ? "Your Resend sync status is read-only on the Free plan. Upgrade to HustleMail Pro to refresh or re-sync custom sending domains."
                : "Custom sending domain sync with Resend is included with HustleMail Pro."}
            </span>
            <Link
              href="/dashboard/billing"
              className="font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
            >
              View Pro plan
            </Link>
          </div>
        )}

        {/* Resend sync / verification errors */}
        {(resendSyncError || (!resendVerified && resendLastError && !resendSyncNotice)) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-900/60 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">
              {resendSyncError ?? resendLastError}
              {resendSyncUpgradeUrl && (
                <>
                  {" "}
                  <Link
                    href={resendSyncUpgradeUrl}
                    className="font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
                  >
                    Upgrade to Pro
                  </Link>
                </>
              )}
            </span>
          </div>
        )}

        {resendSyncNotice && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-200"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300"
              aria-hidden="true"
            />
            <span className="min-w-0 break-words">{resendSyncNotice}</span>
          </div>
        )}

        {/* Wizard Step 4 fallback continuation notice when local DNS passed but Resend is still pending/failed */}
        {view === "verify" && sendReady && resendSynced && !resendVerified && (
          <div
            role="status"
            data-testid="resend-fallback-banner"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-100"
          >
            <span className="min-w-0">
              Core HustleMail DNS (MX, SPF &amp; DKIM) is verified, while Resend
              custom sending is{" "}
              <strong className="text-white">
                {resendStatus === "failed" ? "failed" : "still pending"}
              </strong>
              . Outbound mail will send via{" "}
              <code className="font-mono text-amber-200">
                noreply@mail.hustlelaunch.com
              </code>{" "}
              (with your custom Reply-To) until Resend verifies.
            </span>
            {onContinueWithFallback && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onContinueWithFallback}
                className="min-h-8 shrink-0 border-amber-400/50 bg-amber-950/50 text-amber-100 hover:bg-amber-900/50"
              >
                Continue (use fallback until Resend verifies)
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        )}

        {/* Exact Resend DNS Records (full & records views) */}
        {showRecords && resendSynced && resendRecords.length > 0 && (
          <div className="space-y-3" data-testid="resend-records-list">
            {resendRecords.map((rec, idx) => {
              const recKey = `resend:${idx}:${rec.type}:${rec.name}`;
              const recLabel = formatResendRecordLabel(rec);
              const copyLabelPrefix = recLabel.startsWith("Resend ")
                ? recLabel
                : `Resend ${recLabel}`;
              const fullHost = formatFullDnsHost(rec.name, domain.name, {
                apexRelative: true,
              });
              const splitChunks =
                rec.type.toUpperCase() === "TXT" && rec.value.length > 255
                  ? splitDnsTxtChunks(rec.value)
                  : [];
              const splitVal =
                splitChunks.length > 1 ? formatZoneFileTxtValue(rec.value) : "";

              return (
                <div
                  key={recKey}
                  className="rounded-lg border border-zinc-800 bg-zinc-800/40 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-xs font-semibold text-indigo-300">
                        {rec.type}
                      </span>
                      <span className="text-xs font-medium text-zinc-100">
                        {recLabel}
                      </span>
                      {rec.ttl && (
                        <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-200">
                          TTL: {rec.ttl}
                        </span>
                      )}
                    </div>
                    <ResendRecordStatusPill status={rec.status} />
                  </div>

                  <div className="space-y-2">
                    <CopyFieldRow
                      label="Host / Name"
                      value={rec.name}
                      hint={fullHost}
                      copyKey={`${recKey}:host`}
                      copiedKey={copiedKey}
                      copyAriaLabel={`Copy ${copyLabelPrefix} (${rec.name}) host`}
                      onCopy={onCopy}
                    />
                    <CopyFieldRow
                      label="Value"
                      value={rec.value}
                      copyKey={`${recKey}:value`}
                      copiedKey={copiedKey}
                      copyAriaLabel={`Copy ${copyLabelPrefix} (${rec.name}) value`}
                      onCopy={onCopy}
                    />
                    {rec.priority !== undefined && (
                      <CopyFieldRow
                        label="Priority"
                        value={String(rec.priority)}
                        copyKey={`${recKey}:priority`}
                        copiedKey={copiedKey}
                        copyAriaLabel={`Copy ${copyLabelPrefix} (${rec.name}) priority`}
                        onCopy={onCopy}
                      />
                    )}
                    {splitVal && (
                      <SplitTxtDisclosure
                        id={`resend-split-${domain._id}-${idx}`}
                        splitValue={splitVal}
                        chunkCount={splitChunks.length}
                        copyKey={`${recKey}:split`}
                        copiedKey={copiedKey}
                        recordLabel={`${copyLabelPrefix} (${rec.name})`}
                        copyAriaLabel={`Copy 255-character split ${copyLabelPrefix} (${rec.name}) value`}
                        onCopy={onCopy}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Resend Per-Record Verification Checks (Wizard Step 4 `verify` view) */}
        {view === "verify" && resendSynced && resendRecords.length > 0 && (
          <div className="space-y-2.5" data-testid="resend-verify-checks">
            {resendRecords.map((rec, idx) => {
              const recKey = `resend-verify:${idx}:${rec.type}:${rec.name}`;
              const recLabel = formatResendRecordLabel(rec);
              const copyLabelPrefix = recLabel.startsWith("Resend ")
                ? recLabel
                : `Resend ${recLabel}`;
              const fullHost = formatFullDnsHost(rec.name, domain.name, {
                apexRelative: true,
              });
              const recVerified = (rec.status ?? "").toLowerCase() === "verified";

              return (
                <div
                  key={recKey}
                  className="rounded-lg border border-zinc-800 bg-zinc-800/40 p-3 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-white break-all">
                      {recLabel} ({rec.type}){" "}
                      <code className="text-zinc-300">({fullHost})</code>
                    </span>
                    <ResendRecordStatusPill status={rec.status} />
                  </div>
                  {!recVerified && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Copy ${copyLabelPrefix} (${rec.name}) host`}
                        onClick={() =>
                          onCopy(
                            `${recKey}:host`,
                            `${copyLabelPrefix} host`,
                            rec.name
                          )
                        }
                        className="min-h-8 border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-100 hover:bg-zinc-800"
                      >
                        {copiedKey === `${recKey}:host` ? (
                          <>
                            <Check
                              className="mr-1.5 h-3.5 w-3.5 text-emerald-300"
                              aria-hidden="true"
                            />
                            Copied host
                          </>
                        ) : (
                          <>
                            <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            Copy host
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Copy ${copyLabelPrefix} (${rec.name}) value`}
                        onClick={() =>
                          onCopy(
                            `${recKey}:value`,
                            `${copyLabelPrefix} value`,
                            rec.value
                          )
                        }
                        className="min-h-8 border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-100 hover:bg-zinc-800"
                      >
                        {copiedKey === `${recKey}:value` ? (
                          <>
                            <Check
                              className="mr-1.5 h-3.5 w-3.5 text-emerald-300"
                              aria-hidden="true"
                            />
                            Copied value
                          </>
                        ) : (
                          <>
                            <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            Copy value
                          </>
                        )}
                      </Button>
                      {rec.priority !== undefined && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Copy ${copyLabelPrefix} (${rec.name}) priority`}
                          onClick={() =>
                            onCopy(
                              `${recKey}:priority`,
                              `${copyLabelPrefix} priority`,
                              String(rec.priority)
                            )
                          }
                          className="min-h-8 border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-100 hover:bg-zinc-800"
                        >
                          {copiedKey === `${recKey}:priority` ? (
                            <>
                              <Check
                                className="mr-1.5 h-3.5 w-3.5 text-emerald-300"
                                aria-hidden="true"
                              />
                              Copied priority
                            </>
                          ) : (
                            <>
                              <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                              Copy priority ({rec.priority})
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: HustleMail Inbound & Core DNS Records (full & records views) */}
      {showRecords && (
        <div className="space-y-3" data-testid="dns-records-list">
          <div className="space-y-0.5">
            <h3 className="text-sm font-medium text-white">
              HustleMail Inbound &amp; Core DNS
            </h3>
            <p className="text-xs text-zinc-400">
              Root domain (<code className="font-mono text-zinc-300">@</code>)
              inbound MX, root SPF, and HustleMail&apos;s per-domain 2048-bit
              RSA DKIM key.
            </p>
          </div>
          {recordItems.map((record) => {
            const liveCheck = checkByType.get(record.checkType);
            return (
              <div
                key={record.id}
                className="rounded-lg border border-zinc-800 bg-zinc-800/40 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-xs font-semibold text-indigo-300">
                      {record.type}
                    </span>
                    <span className="text-xs font-medium text-zinc-200">
                      {record.checkType}
                    </span>
                    <span
                      className={cn(
                        "rounded px-2 py-0.5 text-xs font-medium",
                        record.required
                          ? "bg-zinc-700/80 text-zinc-200"
                          : "bg-zinc-800 text-zinc-300"
                      )}
                    >
                      {record.required ? "Required" : "Optional"}
                    </span>
                  </div>

                  {liveCheck && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium",
                        liveCheck.status === "pass"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : liveCheck.status === "pending"
                            ? "bg-amber-500/15 text-amber-200"
                            : "bg-red-500/15 text-red-300"
                      )}
                    >
                      {liveCheck.status === "pass" ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Verified
                        </>
                      ) : liveCheck.status === "pending" ? (
                        <>
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          Optional / Pending
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Not verified
                        </>
                      )}
                    </span>
                  )}
                </div>

                <p className="text-xs text-zinc-400">{record.description}</p>

                {record.generating && !isKeygenStalled ? (
                  <div className="flex items-center gap-2.5 rounded-md border border-indigo-500/30 bg-indigo-950/30 px-3 py-3 text-sm text-indigo-200">
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin text-indigo-300"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">
                      Generating your per-domain 2048-bit RSA key pair… Your
                      DKIM TXT record will appear automatically in a moment.
                    </span>
                  </div>
                ) : record.missingKey || (record.generating && isKeygenStalled) ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-900/60 bg-red-950/30 px-3 py-3 text-sm text-red-200">
                    <span className="min-w-0 break-words">
                      {isKeygenStalled
                        ? "DKIM key generation appears stalled. Retry to generate a 2048-bit RSA key pair before verifying DNS."
                        : "DKIM key generation did not complete. Retry to generate a 2048-bit RSA key pair before verifying DNS."}
                    </span>
                    {domain.status !== "suspended" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={onRetryKeygen}
                        className="min-h-8 border-red-500/50 text-red-200 hover:bg-red-950/50"
                      >
                        {isRetryingKeygen ? (
                          <>
                            <Loader2
                              className="mr-1.5 h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                            Generating…
                          </>
                        ) : (
                          "Retry Key Generation"
                        )}
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <CopyFieldRow
                      label="Host / Name"
                      value={record.host}
                      hint={formatFullDnsHost(record.host, domain.name)}
                      copyKey={`${record.id}:host`}
                      copiedKey={copiedKey}
                      copyAriaLabel={`Copy ${record.checkType} host`}
                      onCopy={onCopy}
                    />
                    <CopyFieldRow
                      label="Value"
                      value={record.value}
                      copyKey={`${record.id}:value`}
                      copiedKey={copiedKey}
                      copyAriaLabel={`Copy ${record.checkType} value`}
                      onCopy={onCopy}
                    />
                    {record.priority && (
                      <CopyFieldRow
                        label="Priority"
                        value={record.priority}
                        copyKey={`${record.id}:priority`}
                        copiedKey={copiedKey}
                        copyAriaLabel={`Copy ${record.checkType} priority`}
                        onCopy={onCopy}
                      />
                    )}
                    {record.id === "dkim" && record.splitValue && (
                      <SplitTxtDisclosure
                        id={`dkim-split-${domain._id}`}
                        splitValue={record.splitValue}
                        chunkCount={record.chunks?.length ?? 0}
                        copyKey="dkim:split"
                        copiedKey={copiedKey}
                        recordLabel="DKIM TXT"
                        onCopy={onCopy}
                      />
                    )}
                    {liveCheck && liveCheck.status !== "pass" && liveCheck.actualValue && (
                      <p className="text-xs text-zinc-400 break-all">
                        Last DNS lookup found:{" "}
                        <span className="font-mono text-zinc-300">
                          {liveCheck.actualValue}
                        </span>
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Verify-only diagnostic check list (Wizard Step 4) */}
      {view === "verify" && (
        <div className="space-y-3" data-testid="dns-verify-checks">
          <h3 className="text-sm font-medium text-white">
            HustleMail Inbound &amp; Core DNS Checks
          </h3>
          {activeChecks ? (
            activeChecks.map((check) => (
              <div
                key={`${check.type}-${check.host}`}
                className="rounded-lg border border-zinc-800 bg-zinc-800/40 p-3.5 text-sm space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-white break-all">
                    {check.type}{" "}
                    <code className="text-xs text-zinc-400">({check.host})</code>
                  </span>
                  {check.status === "pass" ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Verified
                    </span>
                  ) : check.status === "pending" ? (
                    <span className="inline-flex items-center gap-1 text-amber-200">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      Optional / Pending
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-red-300">
                      <AlertCircle className="h-4 w-4" aria-hidden="true" />
                      Not verified
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 break-all">
                  Found: {check.actualValue || "Not set"}
                </p>
                {check.status === "fail" && check.expectedValue && (
                  <div className="pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Copy expected ${check.type} value`}
                      onClick={() =>
                        onCopy(
                          `verify:${check.type}`,
                          `${check.type} expected value`,
                          check.type === "TXT (DKIM)" && dnsRecords.dkim.value
                            ? dnsRecords.dkim.value
                            : check.expectedValue
                        )
                      }
                      className="min-h-8 border-zinc-700 bg-zinc-900 px-2.5 text-xs text-zinc-100 hover:bg-zinc-800"
                    >
                      {copiedKey === `verify:${check.type}` ? (
                        <>
                          <Check
                            className="mr-1.5 h-3.5 w-3.5 text-emerald-300"
                            aria-hidden="true"
                          />
                          Copied expected value
                        </>
                      ) : (
                        <>
                          <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                          Copy expected value
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </div>
            ))
          ) : (
            <div className="rounded-lg border border-dashed border-zinc-800 bg-zinc-900/30 p-5 text-center text-sm text-zinc-300">
              Click <strong className="text-white">Verify now</strong> above to
              run a live check of your{" "}
              {resendSynced
                ? "MX, SPF, 2048-bit DKIM, and Resend sending records."
                : "MX, SPF, and 2048-bit DKIM DNS records."}
            </div>
          )}
        </div>
      )}

      {/* Zero-Downtime DKIM Key Rotation (Domain Settings only) */}
      {showDkimRotation && view === "full" && (
        <div
          className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 space-y-4"
          data-testid="dkim-rotation-card"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Shield
                className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-medium text-white">
                  DKIM Key Rotation (Zero-Downtime)
                </h3>
                <p className="text-xs text-zinc-400">
                  Rotate your 2048-bit RSA signing key every 90–180 days without
                  interrupting mail delivery. Your current key stays active
                  while you publish and verify the new selector.
                </p>
              </div>
            </div>

            {!dnsRecords.dkimRotation && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy || !sendReady}
                onClick={onPrepareRotation}
                className="min-h-9 shrink-0 border-zinc-600 text-zinc-100 hover:bg-zinc-800"
              >
                {isRotating ? (
                  <>
                    <Loader2
                      className="mr-2 h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Generating…
                  </>
                ) : (
                  <>
                    <RotateCw className="mr-2 h-4 w-4" aria-hidden="true" />
                    Rotate DKIM Key
                  </>
                )}
              </Button>
            )}
          </div>

          {!sendReady && !dnsRecords.dkimRotation && effectiveState !== "verifying" && (
            <p className="text-xs text-zinc-400">
              Key rotation becomes available once your domain and current DKIM
              record are verified.
            </p>
          )}

          {rotationError && (
            <div
              role="alert"
              className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-200 break-words"
            >
              {rotationError}
            </div>
          )}

          {rotationNotice && (
            <div
              role="status"
              className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200 break-words"
            >
              {rotationNotice}
            </div>
          )}

          {dnsRecords.dkimRotation && (
            <div className="rounded-lg border border-indigo-500/30 bg-indigo-950/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-indigo-300">
                  Staged Rotation Key Ready — Publish Before Activating
                </span>
                {domain.pendingDkimCreatedAt && (
                  <span className="text-xs text-zinc-400">
                    Staged {formatTimestamp(domain.pendingDkimCreatedAt)}
                  </span>
                )}
              </div>

              <p className="text-xs text-zinc-300">
                1. Add this new TXT record at your DNS provider{" "}
                <strong className="text-white">without removing</strong> your
                current{" "}
                <code className="font-mono text-zinc-200">
                  {domain.dkimSelector}._domainkey
                </code>{" "}
                record. 2. Click{" "}
                <strong className="text-white">Verify &amp; Activate New Key</strong>.
                3. Keep{" "}
                <code className="font-mono text-zinc-200">
                  {domain.dkimSelector}._domainkey
                </code>{" "}
                published for 24–48 hours after activation so in-flight emails
                still verify.
              </p>

              <div className="space-y-2">
                <CopyFieldRow
                  label="New Host / Name"
                  value={dnsRecords.dkimRotation.host}
                  hint={formatFullDnsHost(
                    dnsRecords.dkimRotation.host,
                    domain.name
                  )}
                  copyKey="rotation:host"
                  copiedKey={copiedKey}
                  copyAriaLabel="Copy staged DKIM rotation host"
                  onCopy={onCopy}
                />
                <CopyFieldRow
                  label="New TXT Value"
                  value={dnsRecords.dkimRotation.value}
                  copyKey="rotation:value"
                  copiedKey={copiedKey}
                  copyAriaLabel="Copy staged DKIM rotation TXT value"
                  onCopy={onCopy}
                />
                <SplitTxtDisclosure
                  id={`dkim-rotation-split-${domain._id}`}
                  splitValue={dnsRecords.dkimRotation.splitValue}
                  chunkCount={dnsRecords.dkimRotation.chunks.length}
                  copyKey="rotation:split"
                  copiedKey={copiedKey}
                  recordLabel="staged DKIM rotation TXT"
                  copyAriaLabel="Copy 255-character split staged DKIM rotation TXT value"
                  onCopy={onCopy}
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isBusy || domain.status === "suspended"}
                  onClick={onOpenCancelRotation}
                  className="min-h-9 border-zinc-600 text-zinc-200 hover:bg-zinc-800"
                >
                  Cancel Rotation
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isBusy || domain.status === "suspended"}
                  onClick={onCompleteRotation}
                  className="min-h-9 bg-indigo-600 text-white hover:bg-indigo-500"
                >
                  {isRotating ? (
                    <>
                      <Loader2
                        className="mr-2 h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      Verifying…
                    </>
                  ) : (
                    "Verify & Activate New Key"
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function DomainDnsPanel({
  domain,
  dnsRecords,
  view = "full",
  showDkimRotation = false,
  isPro = false,
  isProLoading = false,
  initialResendSyncError = null,
  initialResendSyncUpgradeUrl = null,
  onResendSynced,
  onVerified,
  onContinueWithFallback,
  onStatusAnnounce,
  onBusyChange,
}: DomainDnsPanelProps) {
  const verifyDomainDns = useAction(domainActionsVerifyRef);
  const retryKeyGeneration = useAction(domainActionsRetryKeyGenerationRef);
  const prepareDkimRotation = useAction(domainActionsPrepareDkimRotationRef);
  const completeDkimRotation = useAction(domainActionsCompleteDkimRotationRef);
  const cancelDkimRotation = useMutation(domainsCancelDkimRotationRef);

  const [isVerifying, setIsVerifying] = useState(false);
  const [isSyncingResend, setIsSyncingResend] = useState(false);
  const [isRetryingKeygen, setIsRetryingKeygen] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);

  const [liveChecksState, setLiveChecksState] = useState<{
    checks: DomainVerificationCheck[];
    resendRecords?: ResendDnsRecord[];
    capturedLastCheckedAt: number | undefined;
    capturedResendSyncedAt: number | undefined;
    capturedResendLastVerifiedAt: number | undefined;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionWarning, setActionWarning] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [resendSyncError, setResendSyncError] = useState<string | null>(
    initialResendSyncError
  );
  const [resendSyncUpgradeUrl, setResendSyncUpgradeUrl] = useState<string | null>(
    initialResendSyncUpgradeUrl
  );
  const [resendSyncNotice, setResendSyncNotice] = useState<string | null>(null);
  const [rotationError, setRotationError] = useState<string | null>(null);
  const [rotationNotice, setRotationNotice] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<CopyFallbackError | null>(null);
  const [localAnnouncement, setLocalAnnouncement] = useState("");

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const unmountedRef = useRef(false);
  const requestEpochRef = useRef(0);
  const activeDomainIdRef = useRef(domain._id);
  activeDomainIdRef.current = domain._id;
  const onBusyChangeRef = useRef(onBusyChange);
  onBusyChangeRef.current = onBusyChange;

  const isBusy =
    isVerifying || isSyncingResend || isRetryingKeygen || isRotating;

  useEffect(() => {
    onBusyChangeRef.current?.(isBusy);
  }, [isBusy]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
      onBusyChangeRef.current?.(false);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    };
  }, []);

  const sendReady = isDomainSendReady(domain);
  const fullyVerifiedForWizard = shouldAutoAdvanceVerifiedStep(domain);
  const prevFullyVerifiedRef = useRef(fullyVerifiedForWizard);
  const latestFullyVerifiedRef = useRef(fullyVerifiedForWizard);
  latestFullyVerifiedRef.current = fullyVerifiedForWizard;

  // Reset all transient panel state cleanly if the domain prop changes without remounting
  useEffect(() => {
    requestEpochRef.current += 1;
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (announceTimerRef.current) {
      clearTimeout(announceTimerRef.current);
      announceTimerRef.current = null;
    }
    prevFullyVerifiedRef.current = latestFullyVerifiedRef.current;
    busyRef.current = false;
    setIsVerifying(false);
    setIsSyncingResend(false);
    setIsRetryingKeygen(false);
    setIsRotating(false);
    setCancelDialogOpen(false);
    setLiveChecksState(null);
    setActionError(null);
    setActionWarning(null);
    setActionSuccess(null);
    setResendSyncNotice(null);
    setRotationError(null);
    setRotationNotice(null);
    setCancelError(null);
    setCopiedKey(null);
    setCopyError(null);
  }, [domain._id]);

  // Sync initial wizard Resend error separately so prop updates never clobber in-flight panel state
  useEffect(() => {
    setResendSyncError(initialResendSyncError);
    setResendSyncUpgradeUrl(initialResendSyncUpgradeUrl);
  }, [domain._id, initialResendSyncError, initialResendSyncUpgradeUrl]);

  const dkimGenerating = dnsRecords.dkim.dkimStatus === "generating";
  const isKeygenStalled =
    dkimGenerating &&
    nowMs > 0 &&
    typeof domain.dkimGenerationStartedAt === "number" &&
    nowMs - domain.dkimGenerationStartedAt >= 2 * 60_000;
  const activeChecks = liveChecksState?.checks ?? domain.dnsLastChecks ?? null;

  useEffect(() => {
    if (!dkimGenerating || isKeygenStalled) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => clearInterval(timer);
  }, [dkimGenerating, isKeygenStalled]);

  useEffect(() => {
    if (liveChecksState) {
      const dnsAdvanced =
        typeof domain.dnsLastCheckedAt === "number" &&
        (liveChecksState.capturedLastCheckedAt === undefined ||
          domain.dnsLastCheckedAt > liveChecksState.capturedLastCheckedAt);
      const resendSyncAdvanced =
        typeof domain.resendSyncedAt === "number" &&
        (liveChecksState.capturedResendSyncedAt === undefined ||
          domain.resendSyncedAt > liveChecksState.capturedResendSyncedAt);
      const resendVerifiedAdvanced =
        typeof domain.resendLastVerifiedAt === "number" &&
        (liveChecksState.capturedResendLastVerifiedAt === undefined ||
          domain.resendLastVerifiedAt >
            liveChecksState.capturedResendLastVerifiedAt);
      if (dnsAdvanced) {
        setLiveChecksState(null);
      } else if (
        (resendSyncAdvanced || resendVerifiedAdvanced) &&
        liveChecksState.resendRecords !== undefined
      ) {
        setLiveChecksState((prev) =>
          prev
            ? {
                ...prev,
                resendRecords: undefined,
                capturedResendSyncedAt: domain.resendSyncedAt,
                capturedResendLastVerifiedAt: domain.resendLastVerifiedAt,
              }
            : null
        );
      }
    }
    if (
      sendReady &&
      actionError &&
      (!domain.resendDomainId || isDomainResendVerified(domain))
    ) {
      setActionError(null);
    }
    const resendHealthyOrSynced =
      isDomainResendVerified(domain) ||
      (Boolean(domain.resendDomainId) &&
        domain.resendRawStatus !== "not_found" &&
        domain.resendStatus !== "failed");
    if (resendHealthyOrSynced && (resendSyncError || resendSyncUpgradeUrl)) {
      setResendSyncError(null);
      setResendSyncUpgradeUrl(null);
    }
  }, [
    domain,
    domain.dnsLastCheckedAt,
    domain.resendDomainId,
    domain.resendStatus,
    domain.resendRawStatus,
    domain.resendSyncedAt,
    domain.resendLastVerifiedAt,
    liveChecksState,
    sendReady,
    actionError,
    resendSyncError,
    resendSyncUpgradeUrl,
  ]);

  // Trigger automatic wizard advancement ONLY when core DNS AND Resend (if synced) are verified
  useEffect(() => {
    const wasFullyVerified = prevFullyVerifiedRef.current;
    prevFullyVerifiedRef.current = fullyVerifiedForWizard;
    if (!wasFullyVerified && fullyVerifiedForWizard && view === "verify") {
      onVerified?.();
    }
  }, [fullyVerifiedForWizard, view, onVerified]);

  const announce = (msg: string) => {
    if (onStatusAnnounce) {
      onStatusAnnounce("");
    } else {
      setLocalAnnouncement("");
    }
    if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    announceTimerRef.current = setTimeout(() => {
      if (!unmountedRef.current) {
        if (onStatusAnnounce) {
          onStatusAnnounce(msg);
        } else {
          setLocalAnnouncement(msg);
        }
      }
    }, 10);
  };

  const handleCopy = async (key: string, label: string, value: string) => {
    const reqEpoch = requestEpochRef.current;
    const targetDomainId = domain._id;
    setCopyError(null);
    let copied = false;
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {
      // Fallback for restricted clipboard contexts before showing manual select-all code box
      try {
        if (typeof document !== "undefined" && document.body) {
          const textarea = document.createElement("textarea");
          textarea.value = value;
          textarea.setAttribute("readonly", "");
          textarea.style.position = "fixed";
          textarea.style.opacity = "0";
          document.body.appendChild(textarea);
          textarea.select();
          copied = document.execCommand("copy");
          document.body.removeChild(textarea);
        }
      } catch {
        copied = false;
      }
    }

    if (
      unmountedRef.current ||
      requestEpochRef.current !== reqEpoch ||
      activeDomainIdRef.current !== targetDomainId
    ) {
      return;
    }

    if (copied) {
      setCopiedKey(key);
      announce(`Copied ${label} to clipboard.`);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (
          !unmountedRef.current &&
          requestEpochRef.current === reqEpoch &&
          activeDomainIdRef.current === targetDomainId
        ) {
          setCopiedKey(null);
        }
      }, 2000);
    } else {
      setCopyError({
        label,
        value,
        message:
          "Clipboard copy was blocked by your browser — copy the value below manually:",
      });
    }
  };

  const handleSyncResend = async () => {
    if (busyRef.current || isBusy || !isPro || domain.status === "suspended") {
      return;
    }
    const reqEpoch = requestEpochRef.current;
    const targetId = domain._id;
    busyRef.current = true;
    setIsSyncingResend(true);
    setResendSyncError(null);
    setResendSyncUpgradeUrl(null);
    setResendSyncNotice(null);
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    try {
      const res = await fetch("/api/domains/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync", domainId: targetId }),
        signal: controller.signal,
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        upgradeUrl?: string;
        domain?: { resendStatus?: string };
      };
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }

      if (!res.ok) {
        setResendSyncError(
          payload.error ??
            "Could not sync this domain with Resend right now. Please try again."
        );
        if (typeof payload.upgradeUrl === "string" && payload.upgradeUrl) {
          setResendSyncUpgradeUrl(payload.upgradeUrl);
        }
        return;
      }

      // Clear any cached live-verify Resend records so freshly synced Convex records display immediately
      setLiveChecksState((prev) =>
        prev ? { ...prev, resendRecords: undefined } : null
      );
      onResendSynced?.();

      const status = payload.domain?.resendStatus;
      const msg =
        status === "verified"
          ? `${domain.name} is synced and verified in Resend.`
          : `Synced ${domain.name} with Resend. Add the Resend DNS records below and click Verify now.`;
      setResendSyncNotice(msg);
    } catch {
      if (
        controller.signal.aborted ||
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      setResendSyncError(
        "Network error while syncing with Resend. Please try again."
      );
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
      }
      if (
        requestEpochRef.current === reqEpoch &&
        activeDomainIdRef.current === targetId
      ) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsSyncingResend(false);
        }
      }
    }
  };

  const handleVerifyDns = async () => {
    if (busyRef.current || isBusy || domain.status === "suspended") return;
    const reqEpoch = requestEpochRef.current;
    const targetId = domain._id;
    const priorLastCheckedAt = domain.dnsLastCheckedAt;
    const priorResendSyncedAt = domain.resendSyncedAt;
    const priorResendLastVerifiedAt = domain.resendLastVerifiedAt;
    busyRef.current = true;
    setIsVerifying(true);
    setActionError(null);
    setActionWarning(null);
    setActionSuccess(null);

    try {
      const result = await verifyDomainDns({ id: targetId });
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      const parsedTs = Date.parse(result.timestamp);
      setLiveChecksState({
        checks: result.checks,
        resendRecords: result.resendRecords,
        capturedLastCheckedAt: Number.isFinite(parsedTs)
          ? parsedTs
          : priorLastCheckedAt,
        capturedResendSyncedAt: priorResendSyncedAt,
        capturedResendLastVerifiedAt: priorResendLastVerifiedAt,
      });

      const hasResend = Boolean(domain.resendDomainId);
      const resendPassed = !hasResend || result.resendStatus === "verified";

      if (result.verified && resendPassed) {
        const msg = hasResend
          ? `Core DNS (MX, SPF, DKIM) and Resend custom sending verified for ${domain.name}.`
          : `All required DNS records (MX, SPF, and DKIM) verified for ${domain.name}.`;
        setActionSuccess(msg);
        onVerified?.();
      } else if (result.verified && hasResend && !resendPassed) {
        if (result.resendStatus === "failed") {
          setActionWarning(
            `Core DNS passed for ${domain.name}, but Resend verification failed. Outbound mail will use noreply@mail.hustlelaunch.com until Resend DNS records verify.`
          );
        } else {
          setActionSuccess(
            `Core DNS passed for ${domain.name}; Resend custom sending is still pending propagation. Automatic re-checks are scheduled.`
          );
        }
      } else {
        setActionError(
          "Required MX, SPF, and DKIM DNS records are not all passing yet. Review each record below and click Re-check now after propagation."
        );
      }
    } catch (err: unknown) {
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      setActionError(
        formatConvexError(
          err,
          "DNS verification could not complete right now. Please try again."
        )
      );
    } finally {
      if (
        requestEpochRef.current === reqEpoch &&
        activeDomainIdRef.current === targetId
      ) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsVerifying(false);
        }
      }
    }
  };

  const handleRetryKeygen = async () => {
    if (busyRef.current || isBusy || domain.status === "suspended") return;
    const reqEpoch = requestEpochRef.current;
    const targetId = domain._id;
    busyRef.current = true;
    setIsRetryingKeygen(true);
    setActionError(null);
    setActionWarning(null);
    setActionSuccess(null);

    try {
      await retryKeyGeneration({ id: targetId });
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      setActionSuccess(
        `Generated 2048-bit RSA DKIM key for ${domain.name}. Publish the TXT record below and click Verify now.`
      );
    } catch (err: unknown) {
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      setActionError(
        formatConvexError(
          err,
          "Could not generate DKIM signing key right now. Please try again."
        )
      );
    } finally {
      if (
        requestEpochRef.current === reqEpoch &&
        activeDomainIdRef.current === targetId
      ) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsRetryingKeygen(false);
        }
      }
    }
  };

  const handlePrepareRotation = async () => {
    if (busyRef.current || isBusy || !sendReady) return;
    const reqEpoch = requestEpochRef.current;
    const targetId = domain._id;
    busyRef.current = true;
    setIsRotating(true);
    setRotationError(null);
    setRotationNotice(null);
    try {
      const staged = await prepareDkimRotation({ id: targetId });
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      setRotationNotice(
        `Staged new 2048-bit RSA key under ${staged.host}.${domain.name}. Add the new TXT record before activating.`
      );
    } catch (err: unknown) {
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      setRotationError(
        formatConvexError(
          err,
          "Could not stage DKIM key rotation right now. Please try again."
        )
      );
    } finally {
      if (
        requestEpochRef.current === reqEpoch &&
        activeDomainIdRef.current === targetId
      ) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsRotating(false);
        }
      }
    }
  };

  const handleCompleteRotation = async () => {
    if (
      busyRef.current ||
      isBusy ||
      !dnsRecords.dkimRotation ||
      domain.status === "suspended"
    ) {
      return;
    }
    const reqEpoch = requestEpochRef.current;
    const targetId = domain._id;
    busyRef.current = true;
    setIsRotating(true);
    setRotationError(null);
    setRotationNotice(null);
    try {
      const res = await completeDkimRotation({ id: targetId });
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      if (res.verified && res.promoted) {
        setRotationNotice(
          `Activated new DKIM selector ${res.selector}. Keep ${res.previousSelector ?? "your previous selector"}._domainkey published for 24–48 hours while in-flight mail delivers.`
        );
      } else {
        setRotationError(
          res.failureReason ??
            `New DKIM TXT record at ${res.host} was not found or did not match yet.`
        );
      }
    } catch (err: unknown) {
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      setRotationError(
        formatConvexError(
          err,
          "Could not verify staged DKIM key right now. Please try again."
        )
      );
    } finally {
      if (
        requestEpochRef.current === reqEpoch &&
        activeDomainIdRef.current === targetId
      ) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsRotating(false);
        }
      }
    }
  };

  const handleConfirmCancelRotation = async () => {
    if (busyRef.current || isBusy) return;
    const reqEpoch = requestEpochRef.current;
    const targetId = domain._id;
    busyRef.current = true;
    setIsRotating(true);
    setCancelError(null);
    setRotationError(null);
    setRotationNotice(null);
    try {
      await cancelDkimRotation({ id: targetId });
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      setCancelDialogOpen(false);
      setRotationNotice(
        `Cancelled staged DKIM key rotation for ${domain.name}.`
      );
    } catch (err: unknown) {
      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetId
      ) {
        return;
      }
      setCancelError(
        formatConvexError(err, "Could not cancel DKIM key rotation.")
      );
    } finally {
      if (
        requestEpochRef.current === reqEpoch &&
        activeDomainIdRef.current === targetId
      ) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsRotating(false);
        }
      }
    }
  };

  return (
    <>
      <DomainDnsPanelContent
        domain={domain}
        dnsRecords={dnsRecords}
        view={view}
        showDkimRotation={showDkimRotation}
        isPro={isPro}
        isProLoading={isProLoading}
        isVerifying={isVerifying}
        isSyncingResend={isSyncingResend}
        isRetryingKeygen={isRetryingKeygen}
        isRotating={isRotating}
        isBusy={isBusy}
        nowMs={nowMs}
        activeChecks={activeChecks}
        liveResendRecords={liveChecksState?.resendRecords}
        actionError={actionError}
        actionWarning={actionWarning}
        actionSuccess={actionSuccess}
        resendSyncError={resendSyncError}
        resendSyncUpgradeUrl={resendSyncUpgradeUrl}
        resendSyncNotice={resendSyncNotice}
        rotationError={rotationError}
        rotationNotice={rotationNotice}
        copiedKey={copiedKey}
        copyError={copyError}
        localAnnouncement={localAnnouncement}
        hasExternalAnnouncer={Boolean(onStatusAnnounce)}
        onCopy={(k, l, v) => void handleCopy(k, l, v)}
        onVerifyNow={() => void handleVerifyDns()}
        onSyncResend={() => void handleSyncResend()}
        onRetryKeygen={() => void handleRetryKeygen()}
        onPrepareRotation={() => void handlePrepareRotation()}
        onCompleteRotation={() => void handleCompleteRotation()}
        onOpenCancelRotation={() => {
          setCancelError(null);
          setCancelDialogOpen(true);
        }}
        onContinueWithFallback={onContinueWithFallback}
      />

      {/* Confirmation dialog for cancelling a staged DKIM rotation */}
      <Dialog
        open={cancelDialogOpen}
        onOpenChange={(open) => {
          if (!isRotating) {
            setCancelError(null);
            setCancelDialogOpen(open);
          }
        }}
      >
        <DialogContent
          disableClose={isRotating}
          className="border-zinc-800 bg-zinc-900 text-zinc-100"
        >
          <DialogHeader>
            <DialogTitle className="text-white">
              Cancel DKIM key rotation?
            </DialogTitle>
            <DialogDescription className="text-zinc-300">
              This discards the staged selector{" "}
              <strong className="font-mono text-white">
                {dnsRecords.dkimRotation?.selector}
              </strong>{" "}
              and deletes its private key. Your current active key (
              <span className="font-mono text-zinc-200">
                {domain.dkimSelector}
              </span>
              ) stays active with zero downtime. If you already added the staged
              TXT record to DNS, you can remove it afterward.
            </DialogDescription>
          </DialogHeader>
          {cancelError && (
            <div
              role="alert"
              className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200 break-words"
            >
              {cancelError}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isRotating}
              onClick={() => {
                setCancelError(null);
                setCancelDialogOpen(false);
              }}
              className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
            >
              Keep Staged Key
            </Button>
            <Button
              type="button"
              disabled={isRotating}
              onClick={() => void handleConfirmCancelRotation()}
              className="bg-red-600 text-white hover:bg-red-500"
            >
              {isRotating ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Cancelling…
                </>
              ) : (
                "Discard Staged Key"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
