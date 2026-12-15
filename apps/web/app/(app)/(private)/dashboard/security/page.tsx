/**
 * Live Security page backed by Convex (`domains:listBasic`, `queries:getDomainSecuritySummary`,
 * and live on-demand DNS verification via `domainActions:verify`).
 * Zero mock threats or fake DKIM dates; includes loading/empty/error/unauthenticated states,
 * `?domainId=` sync, responsive mobile stacking, accessible live announcements, and AA contrast.
 * @module app/(app)/(private)/dashboard/security/page
 */

"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  Key,
  Loader2,
  RefreshCw,
  Settings,
  Shield,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatDate } from "@/lib/utils";
import { useConvexEnabled } from "@/components/convex-provider";
import {
  DashboardErrorBoundary,
  DashboardNoDomainsState,
  DashboardUnauthenticatedState,
  DashboardUnavailableState,
  DomainSelectorBar,
  formatShortDate,
} from "@/components/dashboard/dashboard-convex-states";
import { SuppressedRecipientsSection } from "@/components/dashboard/suppressed-recipients-section";
import {
  deliveryListSuppressionsRef,
  deliveryRemoveSuppressionRef,
  domainActionsVerifyRef,
  domainsListBasicRef,
  queriesGetDomainSecuritySummaryRef,
  type DomainVerificationResponse,
  type SafeDomainRecord,
  type SuppressionItem,
} from "@/lib/convex-api";
import {
  formatConvexError,
  getWeeklySinceDayUtc,
  isDomainResendVerified,
  isDomainSendReady,
  resolveSelectedDomainId,
} from "@/lib/domains";

type CheckStatus = "pass" | "warning" | "fail";

export interface DerivedSecurityCheck {
  id: string;
  name: string;
  description: string;
  status: CheckStatus;
  statusLabel: string;
  message?: string;
}

/**
 * Pure helper deriving honest domain authentication posture from persisted Convex domain fields
 * and optional live `domainActions:verify` DNS results.
 */
export function buildDomainSecurityChecks(
  domain: SafeDomainRecord,
  liveVerification: DomainVerificationResponse | null
): {
  checks: DerivedSecurityCheck[];
  grade: "A" | "B" | "C" | "F";
  headline: string;
  summary: string;
  passedCount: number;
  warningCount: number;
  failedCount: number;
} {
  const hasRealDkimKey =
    Boolean(domain.dkimSelector?.trim()) &&
    Boolean(domain.dkimPublicKey) &&
    domain.dkimPublicKey !== "pending" &&
    domain.dkimPublicKey.trim().length >= 300;
  const dkimGenerating = domain.dkimStatus === "generating";
  const sendReady = isDomainSendReady(domain);
  const dmarcLower = (domain.dmarcRecord || "").toLowerCase();
  const hasStrictDmarc =
    dmarcLower.includes("p=quarantine") || dmarcLower.includes("p=reject");

  const effectiveChecks = liveVerification?.checks ?? domain.dnsLastChecks ?? [];
  const findCheck = (type: string) =>
    effectiveChecks.find((c) => c.type === type);

  const liveMx = findCheck("MX");
  const liveSpf = findCheck("TXT (SPF)");
  const liveDkim = findCheck("TXT (DKIM)");
  const liveDmarc = findCheck("TXT (DMARC)");

  const checks: DerivedSecurityCheck[] = [];

  // 1. Domain DNS & MX Verification
  const mxStatus: CheckStatus =
    domain.status === "suspended" || domain.status === "failed"
      ? "fail"
      : liveMx
        ? liveMx.status === "pass"
          ? "pass"
          : "fail"
        : domain.status === "active"
          ? "pass"
          : "warning";
  checks.push({
    id: "mx",
    name: "Domain & MX Routing",
    description:
      mxStatus === "pass"
        ? `MX routing is verified for ${domain.name}`
        : domain.status === "suspended"
          ? `${domain.name} is currently suspended`
          : domain.status === "failed"
            ? `MX verification failed for ${domain.name}`
            : `MX records for ${domain.name} are pending verification`,
    status: mxStatus,
    statusLabel:
      mxStatus === "pass"
        ? "Verified"
        : mxStatus === "warning"
          ? "Pending"
          : "Action needed",
    message:
      liveMx && liveMx.status !== "pass"
        ? `Expected ${liveMx.expectedValue}; found ${liveMx.actualValue ?? "Not set"}`
        : undefined,
  });

  // 2. SPF Policy
  const spfStatus: CheckStatus =
    domain.status === "suspended"
      ? "fail"
      : liveSpf
        ? liveSpf.status === "pass"
          ? "pass"
          : "fail"
        : sendReady && Boolean(domain.spfRecord)
          ? "pass"
          : domain.status === "failed" ||
              domain.dnsVerificationState === "failed" ||
              (domain.dnsVerificationState === "verifying" &&
                domain.dnsVerifyPreviousState === "failed")
            ? "fail"
            : "warning";
  checks.push({
    id: "spf",
    name: "SPF Record",
    description: domain.spfRecord
      ? `Configured policy: ${domain.spfRecord}`
      : "Sender Policy Framework record not configured",
    status: spfStatus,
    statusLabel:
      spfStatus === "pass"
        ? "Pass"
        : domain.status === "suspended"
          ? "Suspended"
          : spfStatus === "warning"
            ? "Pending DNS"
            : "Missing",
    message:
      liveSpf && liveSpf.status !== "pass"
        ? `Found: ${liveSpf.actualValue ?? "Not set"}`
        : undefined,
  });

  // 3. DKIM Signing (2048-bit RSA per-domain status from live/persisted DNS checks)
  const dkimStatus: CheckStatus =
    domain.status === "suspended"
      ? "fail"
      : dkimGenerating
        ? "warning"
        : !hasRealDkimKey || domain.dkimStatus === "failed"
          ? "fail"
          : liveDkim
            ? liveDkim.status === "pass"
              ? "pass"
              : "fail"
            : domain.dkimStatus === "verified"
              ? "pass"
              : "warning";
  checks.push({
    id: "dkim",
    name: "DKIM Signing (RSA-2048)",
    description:
      domain.status === "suspended"
        ? `DKIM signing is disabled while ${domain.name} is suspended`
        : dkimGenerating
          ? `Generating a 2048-bit RSA DKIM key pair for ${domain.name}`
          : !hasRealDkimKey
            ? `No 2048-bit RSA DKIM key provisioned for ${domain.name}`
            : `2048-bit RSA key under ${domain.dkimSelector}._domainkey.${domain.name}`,
    status: dkimStatus,
    statusLabel:
      domain.status === "suspended"
        ? "Suspended"
        : dkimStatus === "pass"
          ? "Verified"
          : dkimGenerating
            ? "Generating"
            : dkimStatus === "warning"
              ? "Pending DNS"
              : !hasRealDkimKey
                ? "Key missing"
                : "Check failed",
    message:
      domain.status === "suspended"
        ? "Contact support to restore this domain before sending email."
        : dkimGenerating
          ? "Wait a few seconds for key generation to complete, then publish the DKIM TXT record."
          : !hasRealDkimKey
            ? "Open Domain Settings → DNS & DKIM Verification to generate your 2048-bit RSA key."
            : liveDkim && liveDkim.status !== "pass"
              ? `Found: ${liveDkim.actualValue ?? "Not set"}`
              : dkimStatus === "warning"
                ? "Publish your DKIM TXT record and verify DNS to enable outbound sending."
                : undefined,
  });

  // 4. DMARC Policy
  const dmarcStatus: CheckStatus = liveDmarc
    ? liveDmarc.status === "fail"
      ? "fail"
      : liveDmarc.status === "pass" && hasStrictDmarc
        ? "pass"
        : "warning"
    : hasStrictDmarc
      ? "pass"
      : "warning";
  checks.push({
    id: "dmarc",
    name: "DMARC Policy",
    description: domain.dmarcRecord
      ? `Recommended record: ${domain.dmarcRecord}`
      : "No DMARC policy configured",
    status: dmarcStatus,
    statusLabel:
      dmarcStatus === "pass"
        ? "Enforced"
        : dmarcStatus === "warning"
          ? "Advisory"
          : "Check failed",
    message:
      liveDmarc && liveDmarc.status !== "pass"
        ? `Found: ${liveDmarc.actualValue ?? "Not set"}`
        : !hasStrictDmarc
          ? "Consider upgrading from p=none to p=quarantine once mail flow is verified."
          : undefined,
  });

  // 5. Resend Custom Sending (included when domain is synced with Resend)
  const effectiveResendStatus =
    liveVerification?.resendStatus ?? domain.resendStatus;
  const effectiveResendRawStatus =
    liveVerification?.resendRawStatus ?? domain.resendRawStatus;
  const hasResendCheck = Boolean(
    domain.resendDomainId || effectiveResendStatus
  );
  let resendFailedOnly = false;

  if (hasResendCheck) {
    const resendCheckStatus: CheckStatus =
      domain.status === "suspended"
        ? "fail"
        : effectiveResendStatus === "verified"
          ? "pass"
          : effectiveResendStatus === "failed"
            ? "fail"
            : "warning";

    resendFailedOnly = resendCheckStatus === "fail";

    checks.push({
      id: "resend",
      name: "Resend Custom Sending",
      description:
        domain.status === "suspended"
          ? `Resend custom sending is disabled while ${domain.name} is suspended`
          : resendCheckStatus === "pass"
            ? `Verified in Resend — outbound mail sends directly from @${domain.name}`
            : resendCheckStatus === "fail"
              ? effectiveResendRawStatus === "not_found"
                ? `${domain.name} is no longer registered in Resend — re-sync required`
                : `Resend DNS verification failed for ${domain.name}`
              : `Waiting for Resend DNS verification — outbound mail currently uses fallback noreply@mail.hustlelaunch.com`,
      status: resendCheckStatus,
      statusLabel:
        domain.status === "suspended"
          ? "Suspended"
          : resendCheckStatus === "pass"
            ? "Verified"
            : resendCheckStatus === "warning"
              ? "Pending DNS"
              : effectiveResendRawStatus === "not_found"
                ? "Disconnected"
                : "Action needed",
      message:
        domain.status === "suspended"
          ? "Contact support to restore this domain before sending email."
          : resendCheckStatus === "fail"
            ? (liveVerification?.resendLastError ??
              domain.resendLastError ??
              "Open Domain Settings → DNS & DKIM Verification to check your Resend DNS records or re-sync.")
            : resendCheckStatus === "warning"
              ? "Add your Resend DKIM and Return-Path DNS records in Domain Settings, then click Verify now."
              : undefined,
    });
  }

  const passedCount = checks.filter((c) => c.status === "pass").length;
  const warningCount = checks.filter((c) => c.status === "warning").length;
  const failedCount = checks.filter((c) => c.status === "fail").length;

  let grade: "A" | "B" | "C" | "F" = "B";
  let headline = "Security Posture: Good";
  let summary =
    "Core authentication checks are healthy with optional improvements available.";

  if (
    domain.status === "suspended" ||
    domain.status === "failed" ||
    failedCount >= 2
  ) {
    grade = "F";
    headline = "Security Posture: Action Required";
    summary =
      domain.status === "suspended"
        ? "This domain is suspended and blocked from sending or receiving mail."
        : "Required DNS authentication records failed verification. Update your DNS records in Domain Settings and re-run the check.";
  } else if (failedCount === 1 && sendReady && resendFailedOnly) {
    grade = "C";
    headline = "Security Posture: Resend Verification Needed";
    summary =
      "Core MX, SPF, and DKIM checks passed, but Resend custom-domain sending failed verification. Review your Resend DNS records in Domain Settings; outbound mail uses fallback noreply@mail.hustlelaunch.com until verified.";
  } else if (failedCount === 1 || !sendReady) {
    grade = "C";
    headline = "Security Posture: Setup Incomplete";
    summary =
      "Complete required MX, SPF, and 2048-bit DKIM DNS verification to activate outbound mail protection.";
  } else if (warningCount === 0) {
    grade = "A";
    headline = "Security Posture: Excellent";
    summary = "All DNS authentication checks passed for this domain.";
  }

  return {
    checks,
    grade,
    headline,
    summary,
    passedCount,
    warningCount,
    failedCount,
  };
}

function StatusIcon({ status }: { status: CheckStatus }) {
  if (status === "pass") {
    return (
      <CheckCircle
        className="h-5 w-5 shrink-0 text-emerald-400"
        aria-hidden="true"
      />
    );
  }
  if (status === "warning") {
    return (
      <AlertTriangle
        className="h-5 w-5 shrink-0 text-amber-300"
        aria-hidden="true"
      />
    );
  }
  return (
    <XCircle className="h-5 w-5 shrink-0 text-red-400" aria-hidden="true" />
  );
}

function SecuritySkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div role="status" className="sr-only">
        Loading domain security configuration…
      </div>
      <div
        aria-hidden="true"
        className="h-12 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
      />
      <div
        aria-hidden="true"
        className="h-36 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
      />
      <div
        aria-hidden="true"
        className="h-64 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
      />
    </div>
  );
}

function SecurityLiveSection({
  requestedDomainId,
}: {
  requestedDomainId: string | null;
}) {
  const router = useRouter();
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const [sinceDay] = useState(() => getWeeklySinceDayUtc());

  const domains = useQuery(
    domainsListBasicRef,
    isAuthenticated ? {} : "skip"
  );

  const { selectedId: selectedDomainId, wasInvalidRequest } = useMemo(
    () => resolveSelectedDomainId(domains ?? [], requestedDomainId),
    [domains, requestedDomainId]
  );

  const selectedDomain = useMemo(
    () => (domains ?? []).find((d) => d._id === selectedDomainId) ?? null,
    [domains, selectedDomainId]
  );

  const securitySummary = useQuery(
    queriesGetDomainSecuritySummaryRef,
    isAuthenticated && selectedDomainId
      ? { domainId: selectedDomainId, sinceDay }
      : "skip"
  );

  const suppressions = useQuery(
    deliveryListSuppressionsRef,
    isAuthenticated && selectedDomainId
      ? { domainId: selectedDomainId }
      : "skip"
  );

  const verifyDomainDns = useAction(domainActionsVerifyRef);
  const removeSuppression = useMutation(deliveryRemoveSuppressionRef);

  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [liveScanState, setLiveScanState] = useState<{
    result: DomainVerificationResponse;
    capturedDnsLastCheckedAt: number | undefined;
    capturedResendSyncedAt: number | undefined;
    capturedResendLastVerifiedAt: number | undefined;
    capturedResendDomainId: string | undefined;
  } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [suppressionError, setSuppressionError] = useState<string | null>(null);
  const [removingSuppressionId, setRemovingSuppressionId] = useState<
    string | null
  >(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const scanningRef = useRef(false);
  const removingSuppressionRef = useRef(false);
  const activeDomainIdRef = useRef<string | null>(selectedDomainId);
  activeDomainIdRef.current = selectedDomainId;

  // Reset scan & suppression action state cleanly whenever selected domain changes
  useEffect(() => {
    setLiveScanState(null);
    setScanError(null);
    setIsScanning(false);
    scanningRef.current = false;
    setSuppressionError(null);
    setRemovingSuppressionId(null);
    removingSuppressionRef.current = false;
  }, [selectedDomainId]);

  // Invalidate live scan snapshot whenever reactive Convex domain state updates (e.g. Resend sync/cron)
  const reactiveDomain = securitySummary?.domain ?? null;
  useEffect(() => {
    if (!liveScanState || !reactiveDomain) return;
    const dnsAdvanced =
      typeof reactiveDomain.dnsLastCheckedAt === "number" &&
      (liveScanState.capturedDnsLastCheckedAt === undefined ||
        reactiveDomain.dnsLastCheckedAt > liveScanState.capturedDnsLastCheckedAt);
    const resendSyncAdvanced =
      typeof reactiveDomain.resendSyncedAt === "number" &&
      (liveScanState.capturedResendSyncedAt === undefined ||
        reactiveDomain.resendSyncedAt > liveScanState.capturedResendSyncedAt);
    const resendVerifiedAdvanced =
      typeof reactiveDomain.resendLastVerifiedAt === "number" &&
      (liveScanState.capturedResendLastVerifiedAt === undefined ||
        reactiveDomain.resendLastVerifiedAt >
          liveScanState.capturedResendLastVerifiedAt);
    const resendIdChanged =
      reactiveDomain.resendDomainId !== liveScanState.capturedResendDomainId;
    if (
      dnsAdvanced ||
      resendSyncAdvanced ||
      resendVerifiedAdvanced ||
      resendIdChanged
    ) {
      setLiveScanState(null);
    }
  }, [
    liveScanState,
    reactiveDomain?.dnsLastCheckedAt,
    reactiveDomain?.resendSyncedAt,
    reactiveDomain?.resendLastVerifiedAt,
    reactiveDomain?.resendDomainId,
    reactiveDomain,
  ]);

  useEffect(() => {
    if (!domains || !wasInvalidRequest) return;
    if (selectedDomainId) {
      setFallbackNotice(
        "The requested domain was not found under your account. Showing your available domain instead."
      );
      router.replace(
        `/dashboard/security?domainId=${encodeURIComponent(selectedDomainId)}`,
        { scroll: false }
      );
    } else {
      router.replace("/dashboard/security", { scroll: false });
    }
  }, [domains, wasInvalidRequest, selectedDomainId, router]);

  const handleSelectDomain = (nextDomainId: string) => {
    setFallbackNotice(null);
    router.replace(
      `/dashboard/security?domainId=${encodeURIComponent(nextDomainId)}`,
      { scroll: false }
    );
  };

  const handleRemoveSuppression = async (entry: SuppressionItem) => {
    if (!selectedDomain || removingSuppressionRef.current) return;
    const targetDomainId = selectedDomain._id;
    removingSuppressionRef.current = true;
    setRemovingSuppressionId(entry._id);
    setSuppressionError(null);
    try {
      await removeSuppression({ suppressionId: entry._id });
      if (activeDomainIdRef.current !== targetDomainId) return;
      setStatusAnnouncement(
        `Removed ${entry.email} from ${selectedDomain.name} suppression list.`
      );
    } catch (err: unknown) {
      if (activeDomainIdRef.current !== targetDomainId) return;
      setSuppressionError(
        formatConvexError(
          err,
          "Could not remove this recipient from the suppression list. Please try again."
        )
      );
    } finally {
      if (activeDomainIdRef.current === targetDomainId) {
        setRemovingSuppressionId(null);
      }
      removingSuppressionRef.current = false;
    }
  };

  const handleRunDnsScan = async () => {
    if (!selectedDomain || scanningRef.current) return;
    const scanTargetId = selectedDomain._id;
    const scanTargetName = selectedDomain.name;
    const snapDomain = securitySummary?.domain ?? selectedDomain;
    const priorDnsLastCheckedAt = snapDomain.dnsLastCheckedAt;
    const priorResendSyncedAt = snapDomain.resendSyncedAt;
    const priorResendLastVerifiedAt = snapDomain.resendLastVerifiedAt;
    const priorResendDomainId = snapDomain.resendDomainId;
    scanningRef.current = true;
    setIsScanning(true);
    setScanError(null);
    setStatusAnnouncement(`Running live DNS security check for ${scanTargetName}…`);

    try {
      const result = await verifyDomainDns({ id: scanTargetId });
      if (activeDomainIdRef.current !== scanTargetId) return;
      const parsedTs = Date.parse(result.timestamp);
      setLiveScanState({
        result,
        capturedDnsLastCheckedAt: Number.isFinite(parsedTs)
          ? parsedTs
          : priorDnsLastCheckedAt,
        capturedResendSyncedAt: priorResendSyncedAt,
        capturedResendLastVerifiedAt: priorResendLastVerifiedAt,
        capturedResendDomainId: priorResendDomainId,
      });
      const resendFailed = result.resendStatus === "failed";
      const resendPending = result.resendStatus === "pending";
      setStatusAnnouncement(
        result.verified && !resendFailed && !resendPending
          ? `DNS security check passed for ${scanTargetName}.`
          : result.verified && resendFailed
            ? `Core DNS passed for ${scanTargetName}, but Resend custom-domain verification failed.`
            : result.verified && resendPending
              ? `Core DNS passed for ${scanTargetName}; Resend custom-domain verification is still pending.`
              : `DNS security check completed for ${scanTargetName}; some records need attention.`
      );
    } catch (err: unknown) {
      if (activeDomainIdRef.current !== scanTargetId) return;
      const message = formatConvexError(
        err,
        `Could not run DNS security check for ${scanTargetName}. Please try again.`
      );
      setScanError(message);
      setStatusAnnouncement(message);
    } finally {
      if (activeDomainIdRef.current === scanTargetId) {
        scanningRef.current = false;
        setIsScanning(false);
      }
    }
  };

  if (isAuthLoading || (isAuthenticated && domains === undefined)) {
    return <SecuritySkeleton />;
  }

  if (!isAuthenticated) {
    const redirectPath = requestedDomainId
      ? `/dashboard/security?domainId=${encodeURIComponent(requestedDomainId)}`
      : "/dashboard/security";
    return (
      <DashboardUnauthenticatedState
        redirectPath={redirectPath}
        resourceLabel="security"
        testId="security-unauthenticated-state"
      />
    );
  }

  const domainList = domains ?? [];
  if (domainList.length === 0 || !selectedDomain) {
    return (
      <DashboardNoDomainsState
        heading="No domains configured yet"
        description="Add a domain to verify MX, SPF, DKIM, and DMARC records and monitor blocked spam messages."
        testId="security-no-domains-state"
      />
    );
  }

  if (securitySummary === undefined) {
    return (
      <div className="space-y-6">
        <DomainSelectorBar
          id="security-domain-selector"
          domains={domainList}
          selectedDomainId={selectedDomain._id}
          onSelectDomain={handleSelectDomain}
        />
        <SecuritySkeleton />
      </div>
    );
  }

  if (securitySummary === null) {
    return (
      <div className="space-y-6">
        <DomainSelectorBar
          id="security-domain-selector"
          domains={domainList}
          selectedDomainId={selectedDomain._id}
          onSelectDomain={handleSelectDomain}
        />
        <div
          role="alert"
          data-testid="security-not-found-state"
          className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-6 text-sm text-amber-200"
        >
          Security data could not be loaded for {selectedDomain.name}. Verify
          domain ownership and reload.
        </div>
      </div>
    );
  }

  const activeDomain = securitySummary.domain;
  const liveScanResult = liveScanState?.result ?? null;
  const posture = buildDomainSecurityChecks(activeDomain, liveScanResult);
  const dkimGenerating = activeDomain.dkimStatus === "generating";
  const dkimVerified = isDomainSendReady(activeDomain);
  const hasRealDkimKey =
    Boolean(activeDomain.dkimSelector?.trim()) &&
    Boolean(activeDomain.dkimPublicKey) &&
    activeDomain.dkimPublicKey !== "pending" &&
    activeDomain.dkimPublicKey.trim().length >= 300;
  const dkimKeyCardVerified =
    activeDomain.status !== "suspended" &&
    hasRealDkimKey &&
    activeDomain.dkimStatus === "verified";
  const isDnsVerifying = activeDomain.dnsVerificationState === "verifying";
  const weeklySpam = securitySummary.analytics.totals.spam;
  const weeklyInbound = securitySummary.analytics.totals.received;
  const spamSharePct =
    weeklyInbound > 0 ? Math.round((weeklySpam / weeklyInbound) * 100) : null;

  const gradeColors =
    posture.grade === "A"
      ? "bg-emerald-500/15 text-emerald-300"
      : posture.grade === "B"
        ? "bg-indigo-500/15 text-indigo-300"
        : posture.grade === "C"
          ? "bg-amber-500/15 text-amber-300"
          : "bg-red-500/15 text-red-300";

  return (
    <div className="space-y-6">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Domain selector + Run DNS Check CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <DomainSelectorBar
            id="security-domain-selector"
            domains={domainList}
            selectedDomainId={activeDomain._id}
            onSelectDomain={handleSelectDomain}
            disabled={isScanning}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={
            isScanning ||
            activeDomain.status === "suspended" ||
            dkimGenerating ||
            activeDomain.dnsVerificationState === "verifying" ||
            !hasRealDkimKey
          }
          onClick={() => void handleRunDnsScan()}
          className="border-zinc-600 text-zinc-100 hover:bg-zinc-800 shrink-0"
        >
          {isScanning || isDnsVerifying ? (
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
              Run DNS Security Check
            </>
          )}
        </Button>
      </div>

      {fallbackNotice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="h-4 w-4 mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <span>{fallbackNotice}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setFallbackNotice(null)}
            className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded text-amber-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {scanError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="h-4 w-4 mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <span>{scanError}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setScanError(null)}
            className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded text-red-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Security Posture Summary */}
      <section
        aria-labelledby="security-score-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <div
            className={cn(
              "flex h-20 w-20 shrink-0 items-center justify-center rounded-full",
              gradeColors
            )}
            aria-label={`Security grade ${posture.grade}`}
          >
            <span className="text-3xl font-bold">{posture.grade}</span>
          </div>
          <div className="flex-1 min-w-0 space-y-2">
            <h2
              id="security-score-heading"
              className="text-xl font-semibold text-white"
            >
              {posture.headline}
            </h2>
            <p className="text-sm text-zinc-300">{posture.summary}</p>
            <div className="flex flex-wrap items-center gap-4 pt-1 text-sm">
              <span className="flex items-center gap-1.5 text-emerald-300">
                <CheckCircle className="h-4 w-4" aria-hidden="true" />
                {posture.passedCount} passed
              </span>
              {posture.warningCount > 0 && (
                <span className="flex items-center gap-1.5 text-amber-300">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  {posture.warningCount} advisory / pending
                </span>
              )}
              {posture.failedCount > 0 && (
                <span className="flex items-center gap-1.5 text-red-300">
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  {posture.failedCount} failed
                </span>
              )}
              {activeDomain.status !== "suspended" &&
                (!dkimVerified ||
                  (Boolean(activeDomain.resendDomainId) &&
                    !isDomainResendVerified(activeDomain))) && (
                  <Link
                    href={`/dashboard/settings?domainId=${encodeURIComponent(activeDomain._id)}#dns-dkim`}
                    className="text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
                  >
                    {!dkimVerified
                      ? "Configure DNS & DKIM"
                      : activeDomain.resendStatus === "failed"
                        ? "Fix Resend DNS"
                        : "Manage DNS & Resend"}
                  </Link>
                )}
            </div>
          </div>
        </div>
      </section>

      {/* Authentication Checks */}
      <section
        aria-labelledby="security-checks-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2
              id="security-checks-heading"
              className="text-lg font-medium text-white"
            >
              Authentication Checks
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Domain DNS authentication configuration for {activeDomain.name}
            </p>
          </div>
          <span className="text-xs text-zinc-400">
            {liveScanResult
              ? `Live check run ${formatDate(Date.parse(liveScanResult.timestamp))}`
              : activeDomain.dnsLastCheckedAt
                ? `Last checked ${formatDate(activeDomain.dnsLastCheckedAt)}`
                : activeDomain.verifiedAt
                  ? `Verified ${formatShortDate(activeDomain.verifiedAt)}`
                  : "Not yet DNS-verified"}
          </span>
        </div>

        <div className="mt-6 space-y-4">
          {posture.checks.map((check) => (
            <div
              key={check.id}
              className={cn(
                "rounded-lg border p-4",
                check.status === "pass"
                  ? "border-emerald-500/25 bg-emerald-500/5"
                  : check.status === "warning"
                    ? "border-amber-500/25 bg-amber-500/5"
                    : "border-red-500/25 bg-red-500/5"
              )}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <StatusIcon status={check.status} />
                  <div className="min-w-0">
                    <p className="font-medium text-white">{check.name}</p>
                    <p className="mt-0.5 text-sm text-zinc-300 break-words">
                      {check.description}
                    </p>
                    {check.message && (
                      <p className="mt-2 text-sm text-amber-200 break-words">
                        {check.message}
                      </p>
                    )}
                  </div>
                </div>
                <span
                  className={cn(
                    "self-start rounded px-2 py-0.5 text-xs font-medium shrink-0",
                    check.status === "pass"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : check.status === "warning"
                        ? "bg-amber-500/15 text-amber-200"
                        : "bg-red-500/15 text-red-300"
                  )}
                >
                  {check.statusLabel}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Blocked / Spam Messages */}
      <section
        aria-labelledby="recent-blocked-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2
              id="recent-blocked-heading"
              className="text-lg font-medium text-white"
            >
              Recent Blocked Messages
            </h2>
            <p className="mt-1 text-sm text-zinc-400">
              Latest non-trashed spam caught on {activeDomain.name} ·{" "}
              {weeklySpam.toLocaleString()} blocked in last 7d
              {spamSharePct !== null ? ` (${spamSharePct}% of inbound)` : ""} ·
              Threshold {activeDomain.config.spamThreshold}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              asChild
              variant="outline"
              size="sm"
              className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
            >
              <Link
                href={`/dashboard/settings?domainId=${encodeURIComponent(activeDomain._id)}`}
              >
                <Settings className="mr-2 h-4 w-4" aria-hidden="true" />
                Spam Settings
              </Link>
            </Button>
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="text-zinc-200 hover:text-white"
            >
              <Link href="/mail/spam">
                <ShieldAlert className="mr-2 h-4 w-4" aria-hidden="true" />
                Open Spam Folder
              </Link>
            </Button>
          </div>
        </div>

        {securitySummary.recentBlocked.length === 0 ? (
          <div
            data-testid="security-empty-blocked"
            className="mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 px-6 py-10 text-center"
          >
            <Shield className="h-8 w-8 text-emerald-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-white">
              No blocked spam or threats on {activeDomain.name}
            </p>
            <p className="mt-1 max-w-md text-xs text-zinc-400">
              Messages flagged as spam automatically or by your team will appear
              here with sender and authentication details.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {securitySummary.recentBlocked.map((msg) => (
              <div
                key={msg._id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-zinc-800/80 p-4"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-500/15">
                    <Shield
                      className="h-5 w-5 text-red-400"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-red-500/20 px-2 py-0.5 text-xs font-medium text-red-300 shrink-0">
                        Spam
                        {typeof msg.spamScore === "number"
                          ? ` (${Math.round(msg.spamScore * 100)}%)`
                          : ""}
                      </span>
                      <span className="text-sm font-medium text-white truncate">
                        {msg.subject || "(no subject)"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400 truncate">
                      From: {msg.from.address}
                      {msg.spamReason ? ` · ${msg.spamReason}` : ""}
                      {msg.spfResult ? ` · SPF: ${msg.spfResult}` : ""}
                      {msg.dkimResult ? ` · DKIM: ${msg.dkimResult}` : ""}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-zinc-400 shrink-0 font-mono">
                  {formatDate(msg.receivedAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Suppressed Recipients (auto-populated on hard bounce & spam complaint) */}
      <SuppressedRecipientsSection
        domainName={activeDomain.name}
        suppressions={suppressions}
        errorMessage={suppressionError}
        removingId={removingSuppressionId}
        onDismissError={() => setSuppressionError(null)}
        onRemoveSuppression={handleRemoveSuppression}
      />

      {/* DKIM Signing Key (live 2048-bit RSA status & rotation link) */}
      <section
        aria-labelledby="dkim-keys-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15">
            <Key className="h-5 w-5 text-indigo-400" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="dkim-keys-heading"
              className="text-lg font-medium text-white"
            >
              DKIM Signing Key
            </h2>
            <p className="text-sm text-zinc-400">
              Per-domain 2048-bit RSA selector, DNS verification, and rotation
              status
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-zinc-800/80 p-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-white font-mono break-all">
                  {hasRealDkimKey
                    ? `${activeDomain.dkimSelector}._domainkey.${activeDomain.name}`
                    : dkimGenerating
                      ? "Generating selector…"
                      : "No active DKIM selector"}
                </p>
                {hasRealDkimKey && (
                  <span className="rounded bg-zinc-700/80 px-2 py-0.5 text-xs font-mono text-zinc-200">
                    RSA-2048
                  </span>
                )}
                {activeDomain.pendingDkimSelector && (
                  <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-xs font-medium text-indigo-300">
                    Rotation staged: {activeDomain.pendingDkimSelector}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Created{" "}
                {formatShortDate(
                  activeDomain.dkimKeyCreatedAt ?? activeDomain.createdAt
                )}
                {activeDomain.dkimVerifiedAt
                  ? ` · Verified ${formatShortDate(activeDomain.dkimVerifiedAt)}`
                  : ""}
                {" · "}
                {activeDomain.status === "suspended"
                  ? "Domain is suspended — DKIM signing is disabled."
                  : dkimGenerating
                    ? "Generating 2048-bit RSA key pair on the server."
                    : !hasRealDkimKey
                      ? "Key provisioning failed — retry in Domain Settings."
                      : dkimVerified
                        ? "DKIM public key verified in live DNS; private key encrypted server-side."
                        : dkimKeyCardVerified
                          ? "DKIM public key verified in live DNS; fix remaining SPF/MX records in Domain Settings to resume sending."
                          : "Publish the DKIM TXT record in Domain Settings to unlock outbound sending."}
              </p>
            </div>
            <span
              className={cn(
                "self-start sm:self-center rounded px-2.5 py-0.5 text-xs font-medium shrink-0",
                activeDomain.status === "suspended"
                  ? "bg-red-500/15 text-red-300"
                  : dkimKeyCardVerified
                    ? "bg-emerald-500/15 text-emerald-300"
                    : dkimGenerating
                      ? "bg-indigo-500/15 text-indigo-300"
                      : !hasRealDkimKey || activeDomain.dkimStatus === "failed"
                        ? "bg-red-500/15 text-red-300"
                        : "bg-amber-500/15 text-amber-200"
              )}
            >
              {activeDomain.status === "suspended"
                ? "Suspended"
                : dkimKeyCardVerified
                  ? "Verified"
                  : dkimGenerating
                    ? "Generating"
                    : !hasRealDkimKey || activeDomain.dkimStatus === "failed"
                      ? "Failed"
                      : "Pending DNS"}
            </span>
          </div>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
          >
            <Link
              href={`/dashboard/settings?domainId=${encodeURIComponent(activeDomain._id)}#dns-dkim`}
            >
              Manage DNS &amp; DKIM Rotation
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}

function SecurityLiveShell() {
  const searchParams = useSearchParams();
  const rawDomainId = searchParams.get("domainId")?.trim() || null;

  return (
    <DashboardErrorBoundary
      resetKey={`security:${rawDomainId ?? ""}`}
      title="Unable to load security settings"
      fallbackMessage="We could not load live domain security data right now. Please try again."
      testId="security-error-state"
    >
      <SecurityLiveSection requestedDomainId={rawDomainId} />
    </DashboardErrorBoundary>
  );
}

export default function SecurityPage() {
  const convexEnabled = useConvexEnabled();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-white">Security</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Live domain DNS verification, spam protection, suppressed recipients, and signing key status
        </p>
      </div>

      {convexEnabled ? (
        <Suspense fallback={<SecuritySkeleton />}>
          <SecurityLiveShell />
        </Suspense>
      ) : (
        <DashboardUnavailableState
          title="Live security settings are unavailable"
          testId="security-backend-unavailable"
        />
      )}
    </div>
  );
}
