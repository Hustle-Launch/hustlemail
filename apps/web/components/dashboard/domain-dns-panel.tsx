/**
 * Reusable, accessible DNS Records, Live Verification & DKIM Key Rotation panel.
 * Supports three composition modes:
 * - `view="full"` (Domain Settings `/dashboard/settings#dns-dkim`): status header,
 *   all DNS records with per-field Host/Value/Priority/Split-TXT copy buttons,
 *   on-demand Re-check DNS + bounded retry readout, and zero-downtime DKIM key rotation.
 * - `view="records"` (Setup Wizard Step 3): DNS records with copy buttons, generating/retry
 *   DKIM key state, and status badge (no duplicate Verify CTA or rotation controls).
 * - `view="verify"` (Setup Wizard Step 4): live/persisted DNS check results, quick-copy for
 *   failing records, and on-demand Verify/Re-check CTA triggering `onVerified` when passing.
 * @module components/dashboard/domain-dns-panel
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useMutation } from "convex/react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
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
  formatConvexError,
  formatFullDnsHost,
  getDomainStatusMeta,
  getEffectiveDomainStatus,
  isDomainSendReady,
  type EffectiveDomainStatus,
} from "@/lib/domains";

export type DomainDnsPanelView = "full" | "records" | "verify";

export interface DomainDnsPanelProps {
  domain: SafeDomainRecord;
  dnsRecords: DomainDnsRecords;
  view?: DomainDnsPanelView;
  showDkimRotation?: boolean;
  onVerified?: () => void;
  onStatusAnnounce?: (message: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

function formatTimestamp(tsMs: number | undefined): string {
  if (typeof tsMs !== "number" || !Number.isFinite(tsMs)) return "—";
  try {
    return new Date(tsMs).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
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
        <span className="block text-xs font-medium text-zinc-400">{label}</span>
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
  copyAriaLabel?: string;
  onCopy: (key: string, label: string, value: string) => void;
}

function SplitTxtDisclosure({
  id,
  splitValue,
  chunkCount,
  copyKey,
  copiedKey,
  copyAriaLabel = "Copy 255-character split DKIM TXT value",
  onCopy,
}: SplitTxtDisclosureProps) {
  const [open, setOpen] = useState(false);
  const isCopied = copiedKey === copyKey;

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
          aria-label={copyAriaLabel}
          onClick={() =>
            onCopy(copyKey, "Split 255-char DKIM TXT", splitValue)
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

export function DomainDnsPanel({
  domain,
  dnsRecords,
  view = "full",
  showDkimRotation = false,
  onVerified,
  onStatusAnnounce,
  onBusyChange,
}: DomainDnsPanelProps) {
  const verifyDomainDns = useAction(domainActionsVerifyRef);
  const retryKeyGeneration = useAction(domainActionsRetryKeyGenerationRef);
  const prepareDkimRotation = useAction(domainActionsPrepareDkimRotationRef);
  const completeDkimRotation = useAction(domainActionsCompleteDkimRotationRef);
  const cancelDkimRotation = useMutation(domainsCancelDkimRotationRef);

  const [isVerifying, setIsVerifying] = useState(false);
  const [isRetryingKeygen, setIsRetryingKeygen] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);

  const [liveChecksState, setLiveChecksState] = useState<{
    checks: DomainVerificationCheck[];
    capturedLastCheckedAt: number | undefined;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [rotationError, setRotationError] = useState<string | null>(null);
  const [rotationNotice, setRotationNotice] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [localAnnouncement, setLocalAnnouncement] = useState("");

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyRef = useRef(false);
  const unmountedRef = useRef(false);
  const activeDomainIdRef = useRef(domain._id);
  activeDomainIdRef.current = domain._id;

  const isBusy = isVerifying || isRetryingKeygen || isRotating;

  useEffect(() => {
    onBusyChange?.(isBusy);
  }, [isBusy, onBusyChange]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      onBusyChange?.(false);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    };
  }, [onBusyChange]);

  // Reset all transient panel state cleanly if the domain prop changes without remounting
  useEffect(() => {
    busyRef.current = false;
    setIsVerifying(false);
    setIsRetryingKeygen(false);
    setIsRotating(false);
    setCancelDialogOpen(false);
    setLiveChecksState(null);
    setActionError(null);
    setActionSuccess(null);
    setRotationError(null);
    setRotationNotice(null);
    setCancelError(null);
    setCopiedKey(null);
    setCopyError(null);
  }, [domain._id]);

  const effectiveState = getEffectiveDomainStatus(domain);
  const sendReady = isDomainSendReady(domain);
  const dkimGenerating = dnsRecords.dkim.dkimStatus === "generating";
  const dkimKeyMissing = dnsRecords.dkim.pendingProvisioning;
  const isKeygenStalled =
    dkimGenerating &&
    typeof domain.dkimGenerationStartedAt === "number" &&
    nowMs - domain.dkimGenerationStartedAt >= 2 * 60_000;
  const canRetryKeygen =
    domain.status !== "suspended" &&
    ((dkimKeyMissing && !dkimGenerating) || isKeygenStalled);
  const activeChecks = liveChecksState?.checks ?? domain.dnsLastChecks ?? null;

  // Lightweight timer ONLY while DKIM keygen is running so stalled keygen (>2m) surfaces Retry automatically
  useEffect(() => {
    if (!dkimGenerating || isKeygenStalled) return;
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => clearInterval(timer);
  }, [dkimGenerating, isKeygenStalled]);

  // Clear stale manual liveChecks & failure banners once newer Convex reactive DNS results arrive
  useEffect(() => {
    if (
      liveChecksState &&
      typeof domain.dnsLastCheckedAt === "number" &&
      (liveChecksState.capturedLastCheckedAt === undefined ||
        domain.dnsLastCheckedAt > liveChecksState.capturedLastCheckedAt)
    ) {
      setLiveChecksState(null);
    }
    if (sendReady && actionError) {
      setActionError(null);
    }
  }, [domain.dnsLastCheckedAt, liveChecksState, sendReady, actionError]);

  // Trigger onVerified when reactive Convex state transitions to sendReady during verify view
  const prevSendReadyRef = useRef(sendReady);
  useEffect(() => {
    const wasReady = prevSendReadyRef.current;
    prevSendReadyRef.current = sendReady;
    if (!wasReady && sendReady && view === "verify") {
      onVerified?.();
    }
  }, [sendReady, view, onVerified]);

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
    const targetDomainId = domain._id;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(value);
      if (unmountedRef.current || activeDomainIdRef.current !== targetDomainId) {
        return;
      }
      setCopiedKey(key);
      announce(`Copied ${label} to clipboard.`);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (
          !unmountedRef.current &&
          activeDomainIdRef.current === targetDomainId
        ) {
          setCopiedKey(null);
        }
      }, 2000);
    } catch {
      if (unmountedRef.current || activeDomainIdRef.current !== targetDomainId) {
        return;
      }
      setCopyError(
        "Clipboard copy was blocked by your browser — select and copy the highlighted value manually."
      );
    }
  };

  const handleVerifyDns = async () => {
    if (busyRef.current || isBusy || domain.status === "suspended") return;
    const targetId = domain._id;
    const priorLastCheckedAt = domain.dnsLastCheckedAt;
    busyRef.current = true;
    setIsVerifying(true);
    setActionError(null);
    setActionSuccess(null);
    announce(`Checking live DNS records for ${domain.name}…`);

    try {
      const result = await verifyDomainDns({ id: targetId });
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
      const parsedTs = Date.parse(result.timestamp);
      setLiveChecksState({
        checks: result.checks,
        capturedLastCheckedAt: Number.isFinite(parsedTs)
          ? parsedTs
          : priorLastCheckedAt,
      });
      if (result.verified) {
        setActionSuccess(
          `All required DNS records (MX, SPF, and DKIM) verified for ${domain.name}.`
        );
        onVerified?.();
      } else {
        setActionError(
          "Required MX, SPF, and DKIM DNS records are not all passing yet. Review each record below and re-check after propagation."
        );
      }
    } catch (err: unknown) {
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
      setActionError(
        formatConvexError(
          err,
          "DNS verification could not complete right now. Please try again."
        )
      );
    } finally {
      if (activeDomainIdRef.current === targetId) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsVerifying(false);
        }
      }
    }
  };

  const handleRetryKeygen = async () => {
    if (busyRef.current || isBusy || domain.status === "suspended") return;
    const targetId = domain._id;
    busyRef.current = true;
    setIsRetryingKeygen(true);
    setActionError(null);
    setActionSuccess(null);
    announce(`Generating a 2048-bit RSA DKIM key for ${domain.name}…`);

    try {
      await retryKeyGeneration({ id: targetId });
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
      setActionSuccess(
        `Generated 2048-bit RSA DKIM key for ${domain.name}. Publish the TXT record below and verify DNS.`
      );
    } catch (err: unknown) {
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
      setActionError(
        formatConvexError(
          err,
          "Could not generate DKIM signing key right now. Please try again."
        )
      );
    } finally {
      if (activeDomainIdRef.current === targetId) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsRetryingKeygen(false);
        }
      }
    }
  };

  const handlePrepareRotation = async () => {
    if (busyRef.current || isBusy || !sendReady) return;
    const targetId = domain._id;
    busyRef.current = true;
    setIsRotating(true);
    setRotationError(null);
    setRotationNotice(null);
    try {
      const staged = await prepareDkimRotation({ id: targetId });
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
      setRotationNotice(
        `Staged new 2048-bit RSA key under ${staged.host}.${domain.name}. Add the new TXT record before activating.`
      );
    } catch (err: unknown) {
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
      setRotationError(
        formatConvexError(
          err,
          "Could not stage DKIM key rotation right now. Please try again."
        )
      );
    } finally {
      if (activeDomainIdRef.current === targetId) {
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
    const targetId = domain._id;
    busyRef.current = true;
    setIsRotating(true);
    setRotationError(null);
    setRotationNotice(null);
    try {
      const res = await completeDkimRotation({ id: targetId });
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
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
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
      setRotationError(
        formatConvexError(
          err,
          "Could not verify staged DKIM key right now. Please try again."
        )
      );
    } finally {
      if (activeDomainIdRef.current === targetId) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsRotating(false);
        }
      }
    }
  };

  const handleConfirmCancelRotation = async () => {
    if (busyRef.current || isBusy) return;
    const targetId = domain._id;
    busyRef.current = true;
    setIsRotating(true);
    setCancelError(null);
    setRotationError(null);
    setRotationNotice(null);
    try {
      await cancelDkimRotation({ id: targetId });
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
      setCancelDialogOpen(false);
      setRotationNotice(
        `Cancelled staged DKIM key rotation for ${domain.name}.`
      );
    } catch (err: unknown) {
      if (unmountedRef.current || activeDomainIdRef.current !== targetId) return;
      setCancelError(
        formatConvexError(err, "Could not cancel DKIM key rotation.")
      );
    } finally {
      if (activeDomainIdRef.current === targetId) {
        busyRef.current = false;
        if (!unmountedRef.current) {
          setIsRotating(false);
        }
      }
    }
  };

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

  return (
    <div className="space-y-5">
      {!onStatusAnnounce && (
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
            {domain.dkimSelector && !dkimKeyMissing && (
              <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">
                RSA-2048 · {domain.dkimSelector}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400">
            {effectiveState === "suspended" ? (
              "Domain is suspended — mail routing and DNS checks are disabled."
            ) : effectiveState === "verifying" ? (
              sendReady ? (
                "Checking live MX, SPF, and DKIM DNS records… Outbound sending remains active while verification runs."
              ) : (
                "Checking live MX, SPF, and DKIM DNS records…"
              )
            ) : sendReady ? (
              <>
                MX, SPF, and DKIM verified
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
                    : `Verification failed${attempts >= MAX_SCHEDULED_DNS_RETRIES ? ` after ${attempts} scheduled checks` : ""}. Update your DNS records and click Re-check DNS.`}
                {domain.dnsLastCheckedAt
                  ? ` · Last checked ${formatTimestamp(domain.dnsLastCheckedAt)}`
                  : ""}
              </>
            ) : effectiveState === "dkim_unverified" ? (
              <>
                Publish your 2048-bit RSA DKIM TXT record and verify DNS to
                unlock outbound sending.
                {attempts > 0
                  ? ` · Auto-check ${attempts} of ${MAX_SCHEDULED_DNS_RETRIES}`
                  : ""}
                {domain.dnsNextCheckAt
                  ? ` · Next auto-check ${formatTimestamp(domain.dnsNextCheckAt)}`
                  : ""}
              </>
            ) : (
              <>
                Publish MX, SPF, and DKIM at your DNS provider. Outbound sending
                unlocks automatically once DKIM verifies.
                {attempts > 0
                  ? ` · Auto-check ${attempts} of ${MAX_SCHEDULED_DNS_RETRIES}`
                  : ""}
                {domain.dnsNextCheckAt
                  ? ` · Next auto-check ${formatTimestamp(domain.dnsNextCheckAt)}`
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
                onClick={() => void handleRetryKeygen()}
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
              onClick={() => void handleVerifyDns()}
              className="min-h-9 bg-indigo-600 text-white hover:bg-indigo-500"
            >
              {isVerifying || effectiveState === "verifying" ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Checking DNS…
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                  {activeChecks || sendReady ? "Re-check DNS" : "Verify DNS"}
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
          className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200 break-words"
        >
          {copyError}
        </div>
      )}

      {(actionError || (!sendReady && domain.dnsLastError && !actionSuccess)) && (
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

      {/* Records List (full & records views) */}
      {showRecords && (
        <div className="space-y-3" data-testid="dns-records-list">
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
                          : "bg-zinc-800 text-zinc-400"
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
                        onClick={() => void handleRetryKeygen()}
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
                      onCopy={(k, l, v) => void handleCopy(k, l, v)}
                    />
                    <CopyFieldRow
                      label="Value"
                      value={record.value}
                      copyKey={`${record.id}:value`}
                      copiedKey={copiedKey}
                      copyAriaLabel={`Copy ${record.checkType} value`}
                      onCopy={(k, l, v) => void handleCopy(k, l, v)}
                    />
                    {record.priority && (
                      <CopyFieldRow
                        label="Priority"
                        value={record.priority}
                        copyKey={`${record.id}:priority`}
                        copiedKey={copiedKey}
                        copyAriaLabel={`Copy ${record.checkType} priority`}
                        onCopy={(k, l, v) => void handleCopy(k, l, v)}
                      />
                    )}
                    {record.id === "dkim" && record.splitValue && (
                      <SplitTxtDisclosure
                        id={`dkim-split-${domain._id}`}
                        splitValue={record.splitValue}
                        chunkCount={record.chunks?.length ?? 0}
                        copyKey="dkim:split"
                        copiedKey={copiedKey}
                        onCopy={(k, l, v) => void handleCopy(k, l, v)}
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
                        void handleCopy(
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
              Click <strong className="text-white">Verify DNS</strong> above to
              run a live check of your MX, SPF, and 2048-bit DKIM records.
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
                onClick={() => void handlePrepareRotation()}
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
                  onCopy={(k, l, v) => void handleCopy(k, l, v)}
                />
                <CopyFieldRow
                  label="New TXT Value"
                  value={dnsRecords.dkimRotation.value}
                  copyKey="rotation:value"
                  copiedKey={copiedKey}
                  copyAriaLabel="Copy staged DKIM rotation TXT value"
                  onCopy={(k, l, v) => void handleCopy(k, l, v)}
                />
                <SplitTxtDisclosure
                  id={`dkim-rotation-split-${domain._id}`}
                  splitValue={dnsRecords.dkimRotation.splitValue}
                  chunkCount={dnsRecords.dkimRotation.chunks.length}
                  copyKey="rotation:split"
                  copiedKey={copiedKey}
                  copyAriaLabel="Copy 255-character split staged DKIM rotation TXT value"
                  onCopy={(k, l, v) => void handleCopy(k, l, v)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isBusy || domain.status === "suspended"}
                  onClick={() => {
                    setCancelError(null);
                    setCancelDialogOpen(true);
                  }}
                  className="min-h-9 border-zinc-600 text-zinc-200 hover:bg-zinc-800"
                >
                  Cancel Rotation
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isBusy || domain.status === "suspended"}
                  onClick={() => void handleCompleteRotation()}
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
    </div>
  );
}
