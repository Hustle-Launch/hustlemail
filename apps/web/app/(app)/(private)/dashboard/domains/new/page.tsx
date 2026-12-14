/**
 * Live New Domain & DNS Setup Wizard backed by Convex (`domains:create`, `mailboxes:create`,
 * `domains:getSetupState`, and server-side `domainActions:verify`).
 * Supports `?domainId=<id>` deep links from /dashboard without mock data or throw loops.
 * @module app/(app)/(private)/dashboard/domains/new/page
 */

"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Globe,
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Terminal,
  Mail,
  Users,
  AlertCircle,
  Clock,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useConvexEnabled } from "@/components/convex-provider";
import {
  DomainVerificationCheck,
  domainActionsVerifyRef,
  domainsCreateRef,
  domainsGetSetupStateRef,
  mailboxesCreateRef,
} from "@/lib/convex-api";
import {
  DesiredMailbox,
  formatConvexError,
  getPendingMailboxesToCreate,
  isAlreadyExistsError,
  normalizeDomainInput,
  normalizeMailboxInput,
  validateDomainInput,
  validateMailboxName,
} from "@/lib/domains";

type Step = "domain" | "mailboxes" | "dns" | "verify" | "complete";

const STEPS: { id: Step; name: string }[] = [
  { id: "domain", name: "Domain" },
  { id: "mailboxes", name: "Mailboxes" },
  { id: "dns", name: "DNS Records" },
  { id: "verify", name: "Verify" },
  { id: "complete", name: "Complete" },
];

const DEFAULT_MAILBOXES: DesiredMailbox[] = [
  { name: "support", type: "shared" },
  { name: "team", type: "shared" },
];

class WizardErrorBoundary extends React.Component<
  { children: React.ReactNode; resetKey: string; onResetToNew: () => void },
  { error: Error | null }
> {
  constructor(props: {
    children: React.ReactNode;
    resetKey: string;
    onResetToNew: () => void;
  }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error !== null) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="mx-auto max-w-2xl rounded-xl border border-red-900/60 bg-red-950/30 p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="h-5 w-5 text-red-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-white">
                Domain setup hit an error
              </h1>
              <p className="text-sm text-zinc-300">
                {formatConvexError(
                  this.state.error,
                  "We could not load domain setup right now. Try again or start a new domain."
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-zinc-500 text-zinc-100 hover:bg-zinc-800"
              onClick={() => this.setState({ error: null })}
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Retry
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-indigo-600 hover:bg-indigo-500 text-white"
              onClick={() => {
                this.setState({ error: null });
                this.props.onResetToNew();
              }}
            >
              Start a New Domain
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function WizardSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto max-w-2xl space-y-8">
      <div role="status" className="sr-only">
        Loading domain setup…
      </div>
      <div
        aria-hidden="true"
        className="h-10 rounded-lg bg-zinc-900/70 animate-pulse"
      />
      <div
        aria-hidden="true"
        className="h-96 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
      />
    </div>
  );
}

function NewDomainWizardLive({
  domainIdParam,
}: {
  domainIdParam: string | null;
}) {
  const router = useRouter();
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();

  const createDomain = useMutation(domainsCreateRef);
  const createMailbox = useMutation(mailboxesCreateRef);
  const verifyDomainDns = useAction(domainActionsVerifyRef);

  const [createdDomainId, setCreatedDomainId] = useState<string | null>(null);
  const createdDomainIdRef = useRef<string | null>(null);
  const activeDomainId = createdDomainId ?? domainIdParam;

  const setupState = useQuery(
    domainsGetSetupStateRef,
    isAuthenticated && activeDomainId ? { id: activeDomainId } : "skip"
  );

  const [currentStep, setCurrentStep] = useState<Step>(
    domainIdParam ? "dns" : "domain"
  );
  const [domainInput, setDomainInput] = useState("");
  const [domainFieldError, setDomainFieldError] = useState<string | null>(null);

  const [mailboxes, setMailboxes] =
    useState<DesiredMailbox[]>(DEFAULT_MAILBOXES);
  const [createdMailboxNames, setCreatedMailboxNames] = useState<string[]>([]);
  const [newMailbox, setNewMailbox] = useState("");
  const [mailboxFieldError, setMailboxFieldError] = useState<string | null>(
    null
  );

  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyChecks, setVerifyChecks] = useState<
    DomainVerificationCheck[] | null
  >(null);
  const [copiedRecord, setCopiedRecord] = useState<string | null>(null);
  const [copyAnnouncement, setCopyAnnouncement] = useState("");
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const verifyingRef = useRef(false);
  const unmountedRef = useRef(false);
  const hydratedDomainRef = useRef<string | null>(null);
  const prevDomainIdParamRef = useRef<string | null>(domainIdParam);
  const navigationEpochRef = useRef(0);

  const resetWizardState = (targetStep: Step) => {
    navigationEpochRef.current += 1;
    createdDomainIdRef.current = null;
    hydratedDomainRef.current = null;
    submittingRef.current = false;
    verifyingRef.current = false;
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCreatedDomainId(null);
    setDomainInput("");
    setDomainFieldError(null);
    setMailboxes(DEFAULT_MAILBOXES);
    setCreatedMailboxNames([]);
    setNewMailbox("");
    setMailboxFieldError(null);
    setIsCreating(false);
    setCreateError(null);
    setIsVerifying(false);
    setVerifyError(null);
    setVerifyChecks(null);
    setCopiedRecord(null);
    setCopyAnnouncement("");
    setCopyError(null);
    setCurrentStep(targetStep);
  };

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  // Handle external navigation changes to `?domainId=` without unmounting during creation
  useEffect(() => {
    const prevParam = prevDomainIdParamRef.current;
    prevDomainIdParamRef.current = domainIdParam;
    if (prevParam === domainIdParam) return;

    if (domainIdParam === null) {
      resetWizardState("domain");
      return;
    }

    if (domainIdParam !== createdDomainIdRef.current) {
      resetWizardState("dns");
    }
  }, [domainIdParam]);

  // Sync deep-link domain state once setupState loads (lands on DNS step even for active domains
  // so clicking "View DNS Records ->" from /dashboard shows the actual DNS records + active banner)
  useEffect(() => {
    if (!setupState) return;
    if (hydratedDomainRef.current === setupState.domain._id) return;
    hydratedDomainRef.current = setupState.domain._id;

    if (domainIdParam && !createdDomainId) {
      setDomainInput(setupState.domain.name);
      setCurrentStep("dns");
    }
  }, [setupState, domainIdParam, createdDomainId]);

  const effectiveDomainName =
    setupState?.domain.name ?? normalizeDomainInput(domainInput);

  const persistedMailboxNames = useMemo(() => {
    const names = new Set<string>(createdMailboxNames);
    if (setupState?.mailboxes) {
      for (const mb of setupState.mailboxes) {
        names.add(mb.name.toLowerCase());
      }
    }
    return names;
  }, [createdMailboxNames, setupState?.mailboxes]);

  const displayMailboxes = useMemo(() => {
    if (setupState?.mailboxes && setupState.mailboxes.length > 0) {
      return setupState.mailboxes.map((mb) => ({
        name: mb.name,
        type: mb.type,
      }));
    }
    if (createdMailboxNames.length > 0) {
      return mailboxes.filter((mb) => persistedMailboxNames.has(mb.name));
    }
    return [];
  }, [setupState?.mailboxes, createdMailboxNames.length, mailboxes, persistedMailboxNames]);

  const currentStepIndex = STEPS.findIndex((s) => s.id === currentStep);

  const copyToClipboard = async (
    recordId: string,
    recordLabel: string,
    value: string
  ) => {
    const epoch = navigationEpochRef.current;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(value);
      if (unmountedRef.current || epoch !== navigationEpochRef.current) return;
      setCopiedRecord(recordId);
      setCopyAnnouncement(`Copied ${recordLabel} value to clipboard.`);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (!unmountedRef.current && epoch === navigationEpochRef.current) {
          setCopiedRecord(null);
        }
      }, 2000);
    } catch {
      if (unmountedRef.current || epoch !== navigationEpochRef.current) return;
      setCopyError(
        "Clipboard copy was blocked by your browser — select and copy the value manually."
      );
    }
  };

  const handleDomainContinue = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateDomainInput(domainInput);
    if (!check.valid) {
      setDomainFieldError(check.error);
      return;
    }
    setDomainInput(check.normalized);
    setDomainFieldError(null);
    setCurrentStep("mailboxes");
  };

  const handleAddMailbox = () => {
    const check = validateMailboxName(newMailbox);
    if (!check.valid) {
      setMailboxFieldError(check.error);
      return;
    }
    if (mailboxes.some((m) => m.name === check.normalized)) {
      setMailboxFieldError(`${check.normalized} is already in your list.`);
      return;
    }
    setMailboxes((prev) => [
      ...prev,
      { name: check.normalized, type: "personal" },
    ]);
    setNewMailbox("");
    setMailboxFieldError(null);
  };

  const handleRemoveMailbox = (name: string) => {
    if (persistedMailboxNames.has(name)) return;
    setMailboxes((prev) => prev.filter((m) => m.name !== name));
  };

  const handleCreateDomainAndMailboxes = async () => {
    if (submittingRef.current) return;

    const domainCheck = validateDomainInput(effectiveDomainName);
    if (!activeDomainId && !domainCheck.valid) {
      setDomainFieldError(domainCheck.error);
      setCurrentStep("domain");
      return;
    }

    const epoch = navigationEpochRef.current;
    submittingRef.current = true;
    setIsCreating(true);
    setCreateError(null);

    try {
      let targetDomainId = activeDomainId;

      if (!targetDomainId) {
        targetDomainId = await createDomain({ name: domainCheck.normalized });
        if (unmountedRef.current || epoch !== navigationEpochRef.current) return;
        // Record synchronously BEFORE router.replace so the domainIdParam effect recognizes self-navigation
        createdDomainIdRef.current = targetDomainId;
        hydratedDomainRef.current = targetDomainId;
        setCreatedDomainId(targetDomainId);
        // Persist ?domainId= immediately so reload after partial mailbox failure never loses the saved domain
        router.replace(
          `/dashboard/domains/new?domainId=${encodeURIComponent(targetDomainId)}`,
          { scroll: false }
        );
      }

      const pendingMailboxes = getPendingMailboxesToCreate(
        mailboxes,
        persistedMailboxNames
      );
      const newlyCreated: string[] = [];
      const failedNames: string[] = [];

      for (const mb of pendingMailboxes) {
        if (unmountedRef.current || epoch !== navigationEpochRef.current) return;
        try {
          await createMailbox({
            domainId: targetDomainId,
            name: mb.name,
            type: mb.type,
          });
          newlyCreated.push(mb.name);
        } catch (err: unknown) {
          if (isAlreadyExistsError(err)) {
            newlyCreated.push(mb.name);
          } else {
            failedNames.push(mb.name);
          }
        }
      }

      if (unmountedRef.current || epoch !== navigationEpochRef.current) return;

      if (newlyCreated.length > 0) {
        setCreatedMailboxNames((prev) =>
          Array.from(new Set([...prev, ...newlyCreated]))
        );
      }

      if (failedNames.length > 0) {
        setCreateError(
          `Your domain was saved, but we couldn't create ${failedNames.join(", ")}. Retry below or continue to DNS setup and add mailboxes later.`
        );
        return;
      }

      setCurrentStep("dns");
    } catch (err: unknown) {
      if (!unmountedRef.current && epoch === navigationEpochRef.current) {
        setCreateError(
          formatConvexError(
            err,
            "Could not create domain right now. Please try again."
          )
        );
      }
    } finally {
      if (epoch === navigationEpochRef.current) {
        submittingRef.current = false;
        if (!unmountedRef.current) {
          setIsCreating(false);
        }
      }
    }
  };

  const handleVerifyDns = async () => {
    if (!activeDomainId || verifyingRef.current) return;
    const epoch = navigationEpochRef.current;
    verifyingRef.current = true;
    setIsVerifying(true);
    setVerifyError(null);

    try {
      const result = await verifyDomainDns({ id: activeDomainId });
      if (unmountedRef.current || epoch !== navigationEpochRef.current) return;

      setVerifyChecks(result.checks);
      if (result.verified) {
        setCurrentStep("complete");
      } else {
        setVerifyError(
          "Required DNS records are not fully propagated yet. Review the check results below, wait a few minutes for DNS propagation, and re-check — or finish later from your dashboard."
        );
      }
    } catch (err: unknown) {
      if (!unmountedRef.current && epoch === navigationEpochRef.current) {
        setVerifyError(
          formatConvexError(
            err,
            "DNS verification could not complete right now. Please try again."
          )
        );
      }
    } finally {
      if (epoch === navigationEpochRef.current) {
        verifyingRef.current = false;
        if (!unmountedRef.current) {
          setIsVerifying(false);
        }
      }
    }
  };

  if (isAuthLoading) {
    return <WizardSkeleton />;
  }

  if (!isAuthenticated) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-2xl rounded-xl border border-amber-500/40 bg-amber-950/30 p-6 space-y-4"
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            className="h-5 w-5 text-amber-300 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-white">
              Backend session unavailable
            </h1>
            <p className="text-sm text-zinc-200">
              Your session could not authenticate with the live domain backend.
              Reload to refresh your session token or sign in again.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-zinc-500 text-zinc-100 hover:bg-zinc-800"
            onClick={() => window.location.reload()}
          >
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Retry
          </Button>
          <Button asChild size="sm" variant="ghost" className="text-zinc-200">
            <Link
              href={`/sign-in?redirect_url=${encodeURIComponent(
                domainIdParam
                  ? `/dashboard/domains/new?domainId=${encodeURIComponent(domainIdParam)}`
                  : "/dashboard/domains/new"
              )}`}
            >
              Sign in again
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  // Deep link loading or missing/unowned domain
  if (activeDomainId && setupState === undefined && currentStep !== "mailboxes") {
    return <WizardSkeleton />;
  }

  if (activeDomainId && setupState === null) {
    return (
      <div
        role="alert"
        data-testid="domain-not-found-state"
        className="mx-auto max-w-2xl rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 space-y-4"
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            className="h-5 w-5 text-amber-300 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-white">
              Domain not found or access denied
            </h1>
            <p className="text-sm text-zinc-300">
              We couldn&apos;t find this domain under your account. It may have
              been deleted or belong to another account.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            className="bg-indigo-600 hover:bg-indigo-500 text-white"
            onClick={() => {
              resetWizardState("domain");
              router.replace("/dashboard/domains/new", { scroll: false });
            }}
          >
            Add a New Domain
          </Button>
          <Button
            asChild
            variant="outline"
            className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
          >
            <Link href="/dashboard">Back to Dashboard</Link>
          </Button>
        </div>
      </div>
    );
  }

  const dnsRecordsList = setupState
    ? [
        {
          id: "mx",
          type: setupState.dnsRecords.mx.type,
          host: setupState.dnsRecords.mx.host,
          value: setupState.dnsRecords.mx.value,
          priority: String(setupState.dnsRecords.mx.priority),
          description: setupState.dnsRecords.mx.description,
          required: true,
          pendingProvisioning: false,
        },
        {
          id: "spf",
          type: setupState.dnsRecords.spf.type,
          host: setupState.dnsRecords.spf.host,
          value: setupState.dnsRecords.spf.value,
          description: setupState.dnsRecords.spf.description,
          required: true,
          pendingProvisioning: false,
        },
        {
          id: "dkim",
          type: setupState.dnsRecords.dkim.type,
          host: setupState.dnsRecords.dkim.host,
          value: setupState.dnsRecords.dkim.value,
          description: setupState.dnsRecords.dkim.description,
          required: !setupState.dnsRecords.dkim.pendingProvisioning,
          pendingProvisioning: setupState.dnsRecords.dkim.pendingProvisioning,
        },
        {
          id: "dmarc",
          type: setupState.dnsRecords.dmarc.type,
          host: setupState.dnsRecords.dmarc.host,
          value: setupState.dnsRecords.dmarc.value,
          description: setupState.dnsRecords.dmarc.description,
          required: false,
          pendingProvisioning: false,
        },
        {
          id: "webmail",
          type: setupState.dnsRecords.webmail.type,
          host: setupState.dnsRecords.webmail.host,
          value: setupState.dnsRecords.webmail.value,
          description: setupState.dnsRecords.webmail.description,
          required: false,
          pendingProvisioning: false,
        },
      ]
    : [];

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      {/* Progress */}
      <nav aria-label="Domain setup progress">
        <ol className="flex flex-wrap items-center justify-between gap-2">
          {STEPS.map((step, idx) => (
            <li
              key={step.id}
              aria-current={idx === currentStepIndex ? "step" : undefined}
              className="flex items-center"
            >
              <div
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium",
                  idx <= currentStepIndex
                    ? "bg-indigo-600 text-white"
                    : "bg-zinc-800 text-zinc-400"
                )}
              >
                {idx < currentStepIndex ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  idx + 1
                )}
              </div>
              <span
                className={cn(
                  "ml-2 text-sm",
                  idx <= currentStepIndex ? "text-white font-medium" : "text-zinc-400"
                )}
              >
                {step.name}
              </span>
              {idx < STEPS.length - 1 && (
                <div
                  aria-hidden="true"
                  className={cn(
                    "mx-3 hidden sm:block h-px w-8",
                    idx < currentStepIndex ? "bg-indigo-600" : "bg-zinc-800"
                  )}
                />
              )}
            </li>
          ))}
        </ol>
      </nav>

      {/* Step content */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 sm:p-8">
        {/* Step 1: Domain */}
        {currentStep === "domain" && (
          <form onSubmit={handleDomainContinue} className="space-y-6" noValidate>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500/10">
                <Globe className="h-5 w-5 text-indigo-400" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-white">
                  Enter your domain
                </h1>
                <p className="text-sm text-zinc-400">
                  The domain you want to send and receive email on
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="domain-input"
                className="block text-sm font-medium text-zinc-200"
              >
                Domain name
              </label>
              <Input
                id="domain-input"
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="mycompany.com"
                value={domainInput}
                disabled={Boolean(activeDomainId)}
                aria-invalid={Boolean(domainFieldError)}
                aria-describedby={
                  domainFieldError ? "domain-input-error" : "domain-input-hint"
                }
                onChange={(e) => {
                  setDomainInput(e.target.value.toLowerCase());
                  if (domainFieldError) setDomainFieldError(null);
                }}
                className="h-12 bg-zinc-800 text-lg text-white placeholder:text-zinc-400"
              />
              {domainFieldError ? (
                <p
                  id="domain-input-error"
                  role="alert"
                  className="text-sm text-red-400"
                >
                  {domainFieldError}
                </p>
              ) : (
                <p id="domain-input-hint" className="text-xs text-zinc-400">
                  Enter your root domain without http:// or www (e.g.
                  mycompany.com).
                </p>
              )}
            </div>

            <div className="flex items-center justify-between">
              <Button asChild variant="ghost" className="text-zinc-300">
                <Link href="/dashboard">
                  <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                  Cancel
                </Link>
              </Button>
              <Button
                type="submit"
                disabled={!domainInput.trim()}
                className="bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                Continue
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </form>
        )}

        {/* Step 2: Mailboxes */}
        {currentStep === "mailboxes" && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500/10">
                <Users className="h-5 w-5 text-indigo-400" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-white">
                  Configure initial mailboxes
                </h1>
                <p className="text-sm text-zinc-400">
                  Choose the email addresses to create on{" "}
                  <strong className="text-zinc-200">{effectiveDomainName}</strong>
                </p>
              </div>
            </div>

            {createError && (
              <div
                role="alert"
                className="rounded-lg border border-red-900/60 bg-red-950/40 p-4 flex items-start gap-2.5 text-sm text-red-200"
              >
                <AlertCircle
                  className="h-4 w-4 mt-0.5 shrink-0 text-red-400"
                  aria-hidden="true"
                />
                <span>{createError}</span>
              </div>
            )}

            <div className="space-y-3">
              {mailboxes.map((mb) => {
                const alreadySaved = persistedMailboxNames.has(mb.name);
                return (
                  <div
                    key={mb.name}
                    className="flex items-center justify-between rounded-lg bg-zinc-800 px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center gap-3 min-w-0">
                      <Mail
                        className="h-4 w-4 text-zinc-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate text-white">
                        {mb.name}@{effectiveDomainName}
                      </span>
                      <span className="rounded bg-zinc-700 px-2 py-0.5 text-xs text-zinc-200">
                        {mb.type}
                      </span>
                      {alreadySaved && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-950/70 px-2 py-0.5 text-xs text-emerald-300">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Saved
                        </span>
                      )}
                    </div>
                    {!alreadySaved && (
                      <button
                        type="button"
                        disabled={isCreating}
                        aria-label={`Remove ${mb.name}@${effectiveDomainName}`}
                        onClick={() => handleRemoveMailbox(mb.name)}
                        className="text-sm text-zinc-300 hover:text-red-400 disabled:opacity-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="mailbox-input"
                className="block text-sm font-medium text-zinc-200"
              >
                Add another mailbox
              </label>
              <div className="flex gap-2">
                <Input
                  id="mailbox-input"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="hello"
                  value={newMailbox}
                  disabled={isCreating}
                  aria-invalid={Boolean(mailboxFieldError)}
                  aria-describedby={
                    mailboxFieldError ? "mailbox-input-error" : undefined
                  }
                  onChange={(e) => {
                    setNewMailbox(normalizeMailboxInput(e.target.value));
                    if (mailboxFieldError) setMailboxFieldError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddMailbox();
                    }
                  }}
                  className="bg-zinc-800 text-white placeholder:text-zinc-400"
                />
                <Button
                  type="button"
                  onClick={handleAddMailbox}
                  variant="outline"
                  disabled={isCreating}
                  className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
                >
                  Add
                </Button>
              </div>
              {mailboxFieldError && (
                <p
                  id="mailbox-input-error"
                  role="alert"
                  className="text-sm text-red-400"
                >
                  {mailboxFieldError}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {activeDomainId ? (
                isCreating ? (
                  <Button type="button" variant="ghost" disabled>
                    <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                    Back to Dashboard
                  </Button>
                ) : (
                  <Button asChild variant="ghost">
                    <Link href="/dashboard">
                      <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                      Back to Dashboard
                    </Link>
                  </Button>
                )
              ) : (
                <Button
                  type="button"
                  onClick={() => {
                    setCreateError(null);
                    setCurrentStep("domain");
                  }}
                  variant="ghost"
                  disabled={isCreating}
                >
                  <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                  Back
                </Button>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {activeDomainId && createError && (
                  <Button
                    type="button"
                    variant="outline"
                    className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
                    onClick={() => {
                      setCreateError(null);
                      router.replace(
                        `/dashboard/domains/new?domainId=${encodeURIComponent(activeDomainId)}`,
                        { scroll: false }
                      );
                      setCurrentStep("dns");
                    }}
                  >
                    Continue to DNS Setup
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={() => void handleCreateDomainAndMailboxes()}
                  disabled={isCreating || mailboxes.length === 0}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white"
                >
                  {isCreating ? (
                    <>
                      <Loader2
                        className="mr-2 h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      Saving domain…
                    </>
                  ) : activeDomainId ? (
                    <>
                      Retry Mailboxes &amp; Continue
                      <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      Create Domain &amp; Continue
                      <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: DNS Records */}
        {currentStep === "dns" && setupState && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500/10">
                <Terminal
                  className="h-5 w-5 text-indigo-400"
                  aria-hidden="true"
                />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-white">
                  Configure DNS records for {setupState.domain.name}
                </h1>
                <p className="text-sm text-zinc-400">
                  Add the required MX and SPF records at your DNS provider, then
                  verify below.
                </p>
              </div>
            </div>

            {setupState.domain.status === "active" && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sm text-emerald-200">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="text-white">
                      {setupState.domain.name}
                    </strong>{" "}
                    is verified and active. Your DNS records are shown below for
                    reference.
                  </span>
                </div>
                <Button
                  asChild
                  size="sm"
                  className="bg-indigo-600 hover:bg-indigo-500 text-white"
                >
                  <Link href="/mail/inbox">Open Web Mail</Link>
                </Button>
              </div>
            )}

            <div role="status" aria-live="polite" className="sr-only">
              {copyAnnouncement}
            </div>

            {copyError && (
              <div
                role="alert"
                className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
              >
                {copyError}
              </div>
            )}

            <div className="space-y-4">
              {dnsRecordsList.map((record) => (
                <div
                  key={record.id}
                  className="rounded-lg border border-zinc-800 bg-zinc-800/50 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-sm font-medium text-indigo-300">
                        {record.type}
                      </span>
                      <span className="text-xs text-zinc-400">
                        {record.pendingProvisioning
                          ? "Pending key provisioning"
                          : record.required
                            ? "Required"
                            : "Recommended / Optional"}
                      </span>
                    </div>
                    {!record.pendingProvisioning && record.value && (
                      <button
                        type="button"
                        aria-label={`Copy ${record.type} record value for ${record.host}`}
                        onClick={() =>
                          void copyToClipboard(
                            record.id,
                            `${record.type} (${record.host})`,
                            record.value
                          )
                        }
                        className="flex items-center gap-1 text-sm text-zinc-300 hover:text-white"
                      >
                        {copiedRecord === record.id ? (
                          <>
                            <Check
                              className="h-4 w-4 text-emerald-400"
                              aria-hidden="true"
                            />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" aria-hidden="true" />
                            Copy
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-zinc-400">
                    {record.description}
                  </p>
                  <div className="mt-3 space-y-2">
                    <div className="flex gap-2">
                      <span className="w-20 shrink-0 text-sm text-zinc-400">
                        Host:
                      </span>
                      <code className="break-all text-sm text-white">
                        {record.host}
                      </code>
                    </div>
                    {record.pendingProvisioning ? (
                      <p className="text-sm text-amber-200">
                        DKIM public key is not provisioned yet. You can verify
                        MX and SPF now and add DKIM once key provisioning is
                        enabled.
                      </p>
                    ) : (
                      <div className="flex gap-2">
                        <span className="w-20 shrink-0 text-sm text-zinc-400">
                          Value:
                        </span>
                        <code className="break-all text-sm text-white">
                          {record.value}
                        </code>
                      </div>
                    )}
                    {record.priority && (
                      <div className="flex gap-2">
                        <span className="w-20 shrink-0 text-sm text-zinc-400">
                          Priority:
                        </span>
                        <code className="text-sm text-white">
                          {record.priority}
                        </code>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-lg bg-amber-500/10 p-4">
              <p className="text-sm text-amber-200">
                DNS changes can take up to 48 hours to propagate, though most
                providers update within 15 minutes. Your domain is already saved
                in your dashboard if you want to verify later.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="ghost" className="text-zinc-300">
                <Link href="/dashboard">
                  <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                  Back to Dashboard
                </Link>
              </Button>
              <Button
                type="button"
                onClick={() => setCurrentStep("verify")}
                className="bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                I&apos;ve added the records
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Server-Side Verify DNS */}
        {currentStep === "verify" && setupState && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500/10">
                <Check className="h-5 w-5 text-indigo-400" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-white">
                  Verify DNS for {setupState.domain.name}
                </h1>
                <p className="text-sm text-zinc-400">
                  We&apos;ll perform a live server-side DNS lookup to confirm
                  your records before activating this domain.
                </p>
              </div>
            </div>

            {verifyError && (
              <div
                role="alert"
                className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-4 flex items-start gap-2.5 text-sm text-amber-200"
              >
                <AlertCircle
                  className="h-4 w-4 mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{verifyError}</span>
              </div>
            )}

            {verifyChecks && (
              <div className="space-y-2.5">
                {verifyChecks.map((check) => (
                  <div
                    key={`${check.type}-${check.host}`}
                    className="rounded-lg border border-zinc-800 bg-zinc-800/40 p-3.5 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">
                        {check.type}{" "}
                        <code className="text-xs text-zinc-400">
                          ({check.host})
                        </code>
                      </span>
                      {check.status === "pass" ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                          Verified
                        </span>
                      ) : check.status === "pending" ? (
                        <span className="inline-flex items-center gap-1 text-zinc-300">
                          <Clock className="h-4 w-4" aria-hidden="true" />
                          Optional / Pending
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-400">
                          <AlertCircle
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                          Not found
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-zinc-400 break-all">
                      Found: {check.actualValue || "Not set"}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col items-center py-4 gap-3">
              {isVerifying ? (
                <>
                  <Loader2
                    className="h-10 w-10 animate-spin text-indigo-400"
                    aria-hidden="true"
                  />
                  <p role="status" className="text-zinc-300">
                    Checking live DNS records…
                  </p>
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button
                    type="button"
                    onClick={() => void handleVerifyDns()}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white"
                  >
                    {verifyChecks ? "Re-check DNS" : "Verify DNS"}
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
                  >
                    <Link href="/dashboard">Finish later in Dashboard</Link>
                  </Button>
                </div>
              )}
            </div>

            <div className="flex justify-start">
              <Button
                type="button"
                onClick={() => setCurrentStep("dns")}
                variant="ghost"
                disabled={isVerifying}
              >
                <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                Back to DNS Records
              </Button>
            </div>
          </div>
        )}

        {/* Step 5: Complete */}
        {currentStep === "complete" && (
          <div className="space-y-6 text-center">
            <div className="flex justify-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10">
                <Check
                  className="h-8 w-8 text-emerald-400"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div>
              <h1 className="text-2xl font-semibold text-white">
                You&apos;re all set!
              </h1>
              <p className="mt-2 text-zinc-300">
                <strong className="text-white">{effectiveDomainName}</strong> is
                verified and active.
              </p>
            </div>

            {displayMailboxes.length > 0 && (
              <div className="rounded-lg bg-zinc-800 p-4">
                <p className="text-sm text-zinc-400">Your mailboxes:</p>
                <div className="mt-2 space-y-1">
                  {displayMailboxes.map((mb) => (
                    <p key={mb.name} className="text-white">
                      {mb.name}@{effectiveDomainName}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-4">
              <Button
                asChild
                className="bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                <Link href="/mail/inbox">
                  <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
                  Open Web Mail
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
              >
                <Link href="/dashboard">Go to Dashboard</Link>
              </Button>
              {setupState && (
                <Button
                  type="button"
                  onClick={() => setCurrentStep("dns")}
                  variant="ghost"
                  className="text-zinc-300 hover:text-white"
                >
                  View DNS Records
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function NewDomainLiveShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawDomainId = searchParams.get("domainId")?.trim() || null;

  return (
    <WizardErrorBoundary
      resetKey={rawDomainId ?? "new"}
      onResetToNew={() =>
        router.replace("/dashboard/domains/new", { scroll: false })
      }
    >
      <NewDomainWizardLive domainIdParam={rawDomainId} />
    </WizardErrorBoundary>
  );
}

export default function NewDomainPage() {
  const convexEnabled = useConvexEnabled();

  if (!convexEnabled) {
    return (
      <div
        role="alert"
        data-testid="new-domain-backend-unavailable"
        className="mx-auto max-w-2xl rounded-xl border border-amber-500/40 bg-amber-950/30 p-6 space-y-3"
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            className="h-5 w-5 text-amber-300 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-white">
              Domain creation is unavailable
            </h1>
            <p className="text-sm text-zinc-200">
              The live backend connection is not configured for this
              environment. Verify authentication and Convex deployment settings,
              then reload.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<WizardSkeleton />}>
      <NewDomainLiveShell />
    </Suspense>
  );
}
