/**
 * Live Inbox Rules settings UI (`/mail/rules`) synced with the active mailbox switcher.
 * - Matches on from/to/subject/has-attachment; actions: apply label, archive, mark read, star.
 * - Pro-gated for creation, editing, enabling, and priority reordering (`POST /api/mail/rules`),
 *   while remaining downgrade-safe for viewing, disabling (`rules:disable`), and deleting (`rules:remove`).
 * - Accessible `<fieldset>/<legend>` form controls, `role="switch"` toggles, reorder buttons,
 *   outside-menu delete confirmation, and polite ARIA live announcements.
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Eye,
  Loader2,
  Lock,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DashboardErrorBoundary,
  DashboardUnauthenticatedState,
} from "@/components/dashboard/dashboard-convex-states";
import {
  MailFallbackNoticeBanner,
  MailFolderLoadingSkeleton,
  MailNoMailboxesState,
  MailUnavailableState,
  useMailWorkspace,
} from "@/components/mail/mail-workspace-provider";
import {
  rulesDisableRef,
  rulesListByMailboxRef,
  rulesRemoveRef,
  type InboxRuleItem,
} from "@/lib/convex-api";
import { formatConvexError } from "@/lib/domains";
import {
  MAX_RULE_CONDITION_CHARS,
  MAX_RULE_NAME_CHARS,
  MAX_RULES_PER_MAILBOX,
  formatRuleActionsSummary,
  formatRuleConditionsSummary,
  validateRuleFormValues,
  type AttachmentConditionChoice,
  type RuleFormValues,
  type RuleMatchMode,
} from "@/lib/labels";
import { buildMailRouteHref, getMailboxEmailAddress } from "@/lib/mail";
import { cn } from "@/lib/utils";

const EMPTY_FORM: RuleFormValues = {
  name: "",
  enabled: true,
  matchMode: "all",
  fromContains: "",
  toContains: "",
  subjectContains: "",
  attachmentChoice: "any",
  applyLabelId: "",
  archive: false,
  markRead: false,
  star: false,
  stopProcessing: false,
};

function ruleToFormValues(rule: InboxRuleItem): RuleFormValues {
  return {
    name: rule.name,
    enabled: rule.enabled,
    matchMode: rule.matchMode,
    fromContains: rule.conditions.fromContains ?? "",
    toContains: rule.conditions.toContains ?? "",
    subjectContains: rule.conditions.subjectContains ?? "",
    attachmentChoice:
      rule.conditions.hasAttachment === true
        ? "has"
        : rule.conditions.hasAttachment === false
          ? "none"
          : "any",
    applyLabelId: rule.actions.applyLabelId ?? "",
    archive: Boolean(rule.actions.archive),
    markRead: Boolean(rule.actions.markRead),
    star: Boolean(rule.actions.star),
    stopProcessing: Boolean(rule.stopProcessing),
  };
}

function RulesLiveInner() {
  const {
    isAuthLoading,
    isAuthenticated,
    isPro,
    isProLoading,
    mailboxesLoading,
    selectedMailbox,
    selectedMailboxId,
    onlyAliases,
    isSelectedReadonly,
    labels,
    labelsById,
    openCreateLabelDialog,
  } = useMailWorkspace();

  const rules = useQuery(
    rulesListByMailboxRef,
    isAuthenticated && selectedMailboxId
      ? { mailboxId: selectedMailboxId }
      : "skip"
  );

  const disableRuleMutation = useMutation(rulesDisableRef);
  const removeRuleMutation = useMutation(rulesRemoveRef);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<InboxRuleItem | null>(null);
  const [formValues, setFormValues] = useState<RuleFormValues>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [formUpgradeUrl, setFormUpgradeUrl] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);

  const [deletingRule, setDeletingRule] = useState<InboxRuleItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const deletingRef = useRef(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionUpgradeUrl, setActionUpgradeUrl] = useState<string | null>(null);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const rowBusyRef = useRef(false);

  useEffect(() => {
    setEditorOpen(false);
    setEditingRule(null);
    setDeletingRule(null);
    setActionError(null);
    setActionUpgradeUrl(null);
  }, [selectedMailboxId]);

  const showProGate = !isProLoading && !isPro;
  const canMutate = !isSelectedReadonly;
  const ruleList = rules ?? [];
  const capReached = ruleList.length >= MAX_RULES_PER_MAILBOX;

  const openCreateEditor = () => {
    setEditingRule(null);
    setFormValues(EMPTY_FORM);
    setFormError(null);
    setFormUpgradeUrl(null);
    setEditorOpen(true);
  };

  const openEditEditor = (rule: InboxRuleItem) => {
    setEditingRule(rule);
    setFormValues(ruleToFormValues(rule));
    setFormError(null);
    setFormUpgradeUrl(null);
    setEditorOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMailboxId || savingRef.current) return;

    if (showProGate) {
      setFormError("HustleMail Pro is required to create or edit inbox rules.");
      setFormUpgradeUrl("/dashboard/billing");
      return;
    }

    const validation = validateRuleFormValues(formValues);
    if (!validation.valid || !validation.value) {
      setFormError(validation.error);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    setFormError(null);
    setFormUpgradeUrl(null);

    try {
      const body = editingRule
        ? {
            action: "update",
            mailboxId: selectedMailboxId,
            ruleId: editingRule._id,
            ...validation.value,
          }
        : {
            action: "create",
            mailboxId: selectedMailboxId,
            ...validation.value,
          };

      const res = await fetch("/api/mail/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      let data: { error?: string; upgradeUrl?: string } | null = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok) {
        setFormError(
          data?.error || "Could not save inbox rule right now. Please try again."
        );
        if (
          res.status === 403 &&
          typeof data?.upgradeUrl === "string" &&
          data.upgradeUrl.startsWith("/")
        ) {
          setFormUpgradeUrl(data.upgradeUrl);
        }
        return;
      }

      setStatusAnnouncement(
        editingRule
          ? `Updated inbox rule "${validation.value.name}".`
          : `Created inbox rule "${validation.value.name}".`
      );
      setEditorOpen(false);
      setEditingRule(null);
    } catch {
      setFormError("Network error while saving inbox rule. Please try again.");
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const handleToggleRule = async (rule: InboxRuleItem) => {
    if (!selectedMailboxId || rowBusyRef.current) return;
    rowBusyRef.current = true;
    setBusyRuleId(rule._id);
    setActionError(null);
    setActionUpgradeUrl(null);

    try {
      if (rule.enabled) {
        // Downgrade-safe unidirectional disable
        await disableRuleMutation({
          mailboxId: selectedMailboxId,
          ruleId: rule._id,
        });
        setStatusAnnouncement(`Disabled rule "${rule.name}".`);
      } else {
        if (showProGate) {
          setActionError("HustleMail Pro is required to enable inbox rules.");
          setActionUpgradeUrl("/dashboard/billing");
          return;
        }
        const res = await fetch("/api/mail/rules", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update",
            mailboxId: selectedMailboxId,
            ruleId: rule._id,
            name: rule.name,
            enabled: true,
            matchMode: rule.matchMode,
            conditions: rule.conditions,
            actions: rule.actions,
            stopProcessing: Boolean(rule.stopProcessing),
          }),
        });
        let data: { error?: string; upgradeUrl?: string } | null = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        if (!res.ok) {
          setActionError(
            data?.error ||
              "Could not enable this rule. Edit the rule to verify its actions."
          );
          if (
            res.status === 403 &&
            typeof data?.upgradeUrl === "string" &&
            data.upgradeUrl.startsWith("/")
          ) {
            setActionUpgradeUrl(data.upgradeUrl);
          }
          return;
        }
        setStatusAnnouncement(`Enabled rule "${rule.name}".`);
      }
    } catch (err: unknown) {
      setActionError(
        formatConvexError(err, "Could not update rule status. Please try again.")
      );
    } finally {
      rowBusyRef.current = false;
      setBusyRuleId(null);
    }
  };

  const handleMoveRule = async (index: number, direction: -1 | 1) => {
    if (!selectedMailboxId || rowBusyRef.current) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= ruleList.length) return;

    if (showProGate) {
      setActionError("HustleMail Pro is required to reorder inbox rules.");
      setActionUpgradeUrl("/dashboard/billing");
      return;
    }

    const nextOrder = ruleList.map((r) => r._id);
    const movedRule = ruleList[index];
    [nextOrder[index], nextOrder[targetIndex]] = [
      nextOrder[targetIndex],
      nextOrder[index],
    ];

    rowBusyRef.current = true;
    setBusyRuleId(movedRule._id);
    setActionError(null);
    setActionUpgradeUrl(null);

    try {
      const res = await fetch("/api/mail/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reorder",
          mailboxId: selectedMailboxId,
          orderedRuleIds: nextOrder,
        }),
      });
      let data: { error?: string; upgradeUrl?: string } | null = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (!res.ok) {
        setActionError(
          data?.error || "Could not reorder rules right now. Please try again."
        );
        if (
          res.status === 403 &&
          typeof data?.upgradeUrl === "string" &&
          data.upgradeUrl.startsWith("/")
        ) {
          setActionUpgradeUrl(data.upgradeUrl);
        }
        return;
      }
      setStatusAnnouncement(
        `Moved rule "${movedRule.name}" to position ${targetIndex + 1} of ${ruleList.length}.`
      );
    } catch {
      setActionError("Network error while reordering rules. Please try again.");
    } finally {
      rowBusyRef.current = false;
      setBusyRuleId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingRule || !selectedMailboxId || deletingRef.current) return;
    deletingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    const ruleName = deletingRule.name;

    try {
      await removeRuleMutation({
        mailboxId: selectedMailboxId,
        ruleId: deletingRule._id,
      });
      setDeletingRule(null);
      setStatusAnnouncement(`Deleted rule "${ruleName}".`);
    } catch (err: unknown) {
      setDeleteError(
        formatConvexError(err, "Could not delete this rule. Please try again.")
      );
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  };

  if (isAuthLoading || mailboxesLoading) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b shrink-0">
          <h1 className="text-lg font-semibold">Inbox Rules</h1>
        </div>
        <MailFolderLoadingSkeleton label="Loading inbox rules…" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-lg">
          <DashboardUnauthenticatedState
            redirectPath={buildMailRouteHref("/mail/rules", selectedMailboxId)}
            resourceLabel="inbox rules"
            testId="mail-rules-unauthenticated"
          />
        </div>
      </div>
    );
  }

  if (!selectedMailbox) {
    return <MailNoMailboxesState onlyAliases={onlyAliases} />;
  }

  const mailboxAddr = getMailboxEmailAddress(selectedMailbox);

  return (
    <div className="flex flex-col h-full">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold truncate">Inbox Rules</h1>
            <Badge variant="outline" className="text-xs font-mono">
              {ruleList.length} / {MAX_RULES_PER_MAILBOX}
            </Badge>
            {isSelectedReadonly && (
              <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                <Eye className="h-3 w-3" aria-hidden="true" />
                Read-only
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {mailboxAddr} · Rules run automatically in priority order on{" "}
            <strong className="text-foreground font-medium">
              new incoming messages
            </strong>{" "}
            (not retroactively on existing mail).
          </p>
        </div>

        {canMutate && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={capReached || showProGate}
              aria-describedby={capReached ? "rules-cap-hint" : undefined}
              onClick={openCreateEditor}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              New Rule
            </Button>
          </div>
        )}
      </div>

      <MailFallbackNoticeBanner />

      <ScrollArea className="flex-1">
        <div className="mx-auto max-w-4xl p-4 sm:p-6 space-y-4">
          {showProGate && (
            <div
              data-testid="rules-pro-gate-banner"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-500/40 bg-indigo-950/40 p-4 text-sm text-indigo-100"
            >
              <div className="flex items-start gap-2.5">
                <Lock
                  className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-medium text-white">
                    HustleMail Pro unlocks automated inbox rules
                  </p>
                  <p className="mt-0.5 text-xs text-indigo-200/90">
                    Automatically label, archive, mark read, or star incoming
                    mail based on sender, recipient, subject, or attachments.
                    {ruleList.length > 0 &&
                      " Existing rules remain visible below and can be disabled or deleted anytime."}
                  </p>
                </div>
              </div>
              <Button asChild size="sm">
                <Link href="/dashboard/billing">Upgrade to Pro</Link>
              </Button>
            </div>
          )}

          {isSelectedReadonly && (
            <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
              You have read-only access to {mailboxAddr}. Ask a mailbox owner or
              member to create or modify inbox rules.
            </div>
          )}

          {capReached && (
            <p
              id="rules-cap-hint"
              className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3.5 py-2 text-xs text-amber-200"
            >
              You have reached the maximum of {MAX_RULES_PER_MAILBOX} rules for
              this mailbox. Delete an unused rule to add a new one.
            </p>
          )}

          {actionError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              <div className="flex items-start gap-2">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {actionError}{" "}
                  {actionUpgradeUrl && (
                    <Link
                      href={actionUpgradeUrl}
                      className="underline font-medium hover:text-foreground"
                    >
                      Upgrade to Pro
                    </Link>
                  )}
                </span>
              </div>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => {
                  setActionError(null);
                  setActionUpgradeUrl(null);
                }}
                className="rounded p-0.5 hover:bg-destructive/15"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {rules === undefined ? (
            <MailFolderLoadingSkeleton label="Loading inbox rules…" />
          ) : ruleList.length === 0 ? (
            <div
              data-testid="mail-rules-empty"
              className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-14 px-6 text-center"
            >
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                <SlidersHorizontal
                  className="h-6 w-6 text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
              <h2 className="text-base font-semibold">No inbox rules yet</h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                Create rules to automatically organize incoming messages by
                sender, recipient, subject, or attachments.
              </p>
              {canMutate && !showProGate && (
                <Button
                  type="button"
                  size="sm"
                  className="mt-4"
                  onClick={openCreateEditor}
                >
                  <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Create your first rule
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-3" role="list" aria-label="Inbox rules">
              {ruleList.map((rule, index) => {
                const conditionSummaries = formatRuleConditionsSummary(
                  rule.conditions
                );
                const actionSummaries = formatRuleActionsSummary(
                  rule.actions,
                  labelsById
                );
                const isBusy = busyRuleId === rule._id;
                const hasAnyAction = Boolean(
                  rule.actions.applyLabelId ||
                    rule.actions.archive ||
                    rule.actions.markRead ||
                    rule.actions.star
                );

                return (
                  <div
                    key={rule._id}
                    role="listitem"
                    className={cn(
                      "rounded-xl border border-border bg-card p-4 transition-opacity",
                      !rule.enabled && "opacity-70"
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1.5 font-mono text-[11px] text-muted-foreground">
                            #{index + 1}
                          </span>
                          <h2 className="text-sm font-semibold text-foreground truncate">
                            {rule.name}
                          </h2>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[11px]",
                              rule.enabled
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                                : "border-border text-muted-foreground"
                            )}
                          >
                            {rule.enabled ? "Active" : "Paused"}
                          </Badge>
                          {rule.stopProcessing && (
                            <Badge
                              variant="outline"
                              className="text-[11px] border-amber-500/40 bg-amber-500/15 text-amber-200"
                            >
                              Stop processing
                            </Badge>
                          )}
                        </div>

                        <div className="space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-muted-foreground">
                              If {rule.matchMode === "any" ? "ANY" : "ALL"}:
                            </span>
                            {conditionSummaries.map((c) => (
                              <Badge
                                key={c}
                                variant="secondary"
                                className="font-normal text-[11px]"
                              >
                                {c}
                              </Badge>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-muted-foreground">
                              Then:
                            </span>
                            {actionSummaries.length > 0 ? (
                              actionSummaries.map((a) => (
                                <Badge
                                  key={a}
                                  variant="outline"
                                  className="border-indigo-500/40 bg-indigo-500/15 text-indigo-200 font-normal text-[11px]"
                                >
                                  {a}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-amber-300">
                                No active actions (edit to add an action)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {canMutate && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={rule.enabled}
                            aria-label={`${rule.enabled ? "Disable" : "Enable"} rule ${rule.name}`}
                            disabled={
                              isBusy ||
                              (!rule.enabled && (showProGate || !hasAnyAction))
                            }
                            onClick={() => void handleToggleRule(rule)}
                            className={cn(
                              "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 disabled:cursor-not-allowed",
                              rule.enabled
                                ? "bg-indigo-600 border-indigo-500"
                                : "bg-muted border-border"
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className={cn(
                                "inline-block h-4 w-4 rounded-full bg-white transition-transform",
                                rule.enabled ? "translate-x-5" : "translate-x-1"
                              )}
                            />
                          </button>

                          {!showProGate && (
                            <>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                disabled={isBusy || index === 0}
                                aria-label={`Move rule ${rule.name} up`}
                                onClick={() => void handleMoveRule(index, -1)}
                              >
                                <ArrowUp className="h-4 w-4" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                disabled={
                                  isBusy || index === ruleList.length - 1
                                }
                                aria-label={`Move rule ${rule.name} down`}
                                onClick={() => void handleMoveRule(index, 1)}
                              >
                                <ArrowDown
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8"
                                disabled={isBusy}
                                aria-label={`Edit rule ${rule.name}`}
                                onClick={() => openEditEditor(rule)}
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </>
                          )}

                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            disabled={isBusy}
                            aria-label={`Delete rule ${rule.name}`}
                            onClick={() => {
                              setDeleteError(null);
                              setDeletingRule(rule);
                            }}
                          >
                            <Trash className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </ScrollArea>

      {/* Create / Edit Rule Dialog */}
      <Dialog
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open && !isSaving) {
            setEditorOpen(false);
            setEditingRule(null);
          }
        }}
      >
        <DialogContent
          disableClose={isSaving}
          data-testid="rule-editor-dialog"
          className="max-w-lg max-h-[90vh] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle>
              {editingRule ? "Edit inbox rule" : "Create inbox rule"}
            </DialogTitle>
            <DialogDescription>
              Matching rules run automatically on new incoming emails for{" "}
              {mailboxAddr}.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSaveRule(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="rule-name"
                className="block text-sm font-medium text-foreground"
              >
                Rule name
              </label>
              <Input
                id="rule-name"
                type="text"
                maxLength={MAX_RULE_NAME_CHARS}
                placeholder="e.g. Stripe Receipts, VIP Clients"
                value={formValues.name}
                disabled={isSaving}
                onChange={(e) => {
                  setFormValues((prev) => ({ ...prev, name: e.target.value }));
                  setFormError(null);
                }}
              />
            </div>

            <fieldset className="space-y-2 rounded-lg border border-border p-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Match conditions (at least one)
              </legend>

              <div className="flex items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="rule-match-mode"
                    value="all"
                    checked={formValues.matchMode === "all"}
                    disabled={isSaving}
                    onChange={() =>
                      setFormValues((prev) => ({
                        ...prev,
                        matchMode: "all" as RuleMatchMode,
                      }))
                    }
                    className="accent-indigo-500"
                  />
                  Match ALL conditions
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="rule-match-mode"
                    value="any"
                    checked={formValues.matchMode === "any"}
                    disabled={isSaving}
                    onChange={() =>
                      setFormValues((prev) => ({
                        ...prev,
                        matchMode: "any" as RuleMatchMode,
                      }))
                    }
                    className="accent-indigo-500"
                  />
                  Match ANY condition
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 pt-1">
                <div className="space-y-1">
                  <label
                    htmlFor="rule-from"
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    From address contains
                  </label>
                  <Input
                    id="rule-from"
                    type="text"
                    maxLength={MAX_RULE_CONDITION_CHARS}
                    placeholder="e.g. @stripe.com"
                    value={formValues.fromContains}
                    disabled={isSaving}
                    onChange={(e) => {
                      setFormValues((prev) => ({
                        ...prev,
                        fromContains: e.target.value,
                      }));
                      setFormError(null);
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="rule-to"
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    To / Cc address contains
                  </label>
                  <Input
                    id="rule-to"
                    type="text"
                    maxLength={MAX_RULE_CONDITION_CHARS}
                    placeholder="e.g. billing@"
                    value={formValues.toContains}
                    disabled={isSaving}
                    onChange={(e) => {
                      setFormValues((prev) => ({
                        ...prev,
                        toContains: e.target.value,
                      }));
                      setFormError(null);
                    }}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="rule-subject"
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    Subject contains
                  </label>
                  <Input
                    id="rule-subject"
                    type="text"
                    maxLength={MAX_RULE_CONDITION_CHARS}
                    placeholder="e.g. Invoice"
                    value={formValues.subjectContains}
                    disabled={isSaving}
                    onChange={(e) => {
                      setFormValues((prev) => ({
                        ...prev,
                        subjectContains: e.target.value,
                      }));
                      setFormError(null);
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="rule-attachment"
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    Attachments
                  </label>
                  <select
                    id="rule-attachment"
                    value={formValues.attachmentChoice}
                    disabled={isSaving}
                    onChange={(e) => {
                      setFormValues((prev) => ({
                        ...prev,
                        attachmentChoice: e.target
                          .value as AttachmentConditionChoice,
                      }));
                      setFormError(null);
                    }}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="any">Any (ignore attachments)</option>
                    <option value="has">Has attachment</option>
                    <option value="none">No attachments</option>
                  </select>
                </div>
              </div>
            </fieldset>

            <fieldset className="space-y-3 rounded-lg border border-border p-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Actions (at least one)
              </legend>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rule-apply-label"
                    className="block text-xs font-medium text-muted-foreground"
                  >
                    Apply custom label
                  </label>
                  {labels.length === 0 && !showProGate && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditorOpen(false);
                        if (typeof requestAnimationFrame === "function") {
                          requestAnimationFrame(() => openCreateLabelDialog());
                        } else {
                          openCreateLabelDialog();
                        }
                      }}
                      className="text-xs text-indigo-300 hover:text-indigo-200 underline"
                    >
                      Create a label first
                    </button>
                  )}
                </div>
                <select
                  id="rule-apply-label"
                  value={formValues.applyLabelId}
                  disabled={isSaving || labels.length === 0}
                  onChange={(e) => {
                    setFormValues((prev) => ({
                      ...prev,
                      applyLabelId: e.target.value,
                    }));
                    setFormError(null);
                  }}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <option value="">
                    {labels.length === 0
                      ? "No custom labels in this mailbox yet"
                      : "Do not apply a label"}
                  </option>
                  {labels.map((lbl) => (
                    <option key={lbl._id} value={lbl._id}>
                      {lbl.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-2 sm:grid-cols-3 text-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formValues.archive}
                    disabled={isSaving}
                    onChange={(e) => {
                      setFormValues((prev) => ({
                        ...prev,
                        archive: e.target.checked,
                      }));
                      setFormError(null);
                    }}
                    className="h-4 w-4 rounded accent-indigo-500"
                  />
                  Archive (skip Inbox)
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formValues.markRead}
                    disabled={isSaving}
                    onChange={(e) => {
                      setFormValues((prev) => ({
                        ...prev,
                        markRead: e.target.checked,
                      }));
                      setFormError(null);
                    }}
                    className="h-4 w-4 rounded accent-indigo-500"
                  />
                  Mark as read
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formValues.star}
                    disabled={isSaving}
                    onChange={(e) => {
                      setFormValues((prev) => ({
                        ...prev,
                        star: e.target.checked,
                      }));
                      setFormError(null);
                    }}
                    className="h-4 w-4 rounded accent-indigo-500"
                  />
                  Star message
                </label>
              </div>

              <div className="pt-1 border-t border-border/60 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formValues.stopProcessing}
                    disabled={isSaving}
                    onChange={(e) =>
                      setFormValues((prev) => ({
                        ...prev,
                        stopProcessing: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded accent-indigo-500"
                  />
                  Stop evaluating lower-priority rules when matched
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formValues.enabled}
                    disabled={isSaving}
                    onChange={(e) =>
                      setFormValues((prev) => ({
                        ...prev,
                        enabled: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded accent-indigo-500"
                  />
                  Rule enabled
                </label>
              </div>
            </fieldset>

            {formError && (
              <div
                role="alert"
                className="flex items-start justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{formError}</span>
                </div>
                {formUpgradeUrl && (
                  <Link
                    href={formUpgradeUrl}
                    className="shrink-0 font-medium underline hover:text-foreground"
                  >
                    Upgrade to Pro
                  </Link>
                )}
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSaving}
                onClick={() => {
                  setEditorOpen(false);
                  setEditingRule(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? (
                  <>
                    <Loader2
                      className="mr-2 h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Saving…
                  </>
                ) : editingRule ? (
                  "Save changes"
                ) : (
                  "Create rule"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Rule Confirmation Dialog */}
      <Dialog
        open={deletingRule !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setDeletingRule(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent disableClose={isDeleting} className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete inbox rule?</DialogTitle>
            <DialogDescription>
              Deleting{" "}
              <strong className="text-foreground">{deletingRule?.name}</strong>{" "}
              stops it from running on future incoming emails. Previously
              processed messages are not changed.
            </DialogDescription>
          </DialogHeader>

          {deleteError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {deleteError}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => {
                setDeletingRule(null);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
            >
              {isDeleting ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Deleting…
                </>
              ) : (
                "Delete rule"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function MailRulesPage() {
  const { convexEnabled, selectedMailboxId } = useMailWorkspace();

  if (!convexEnabled) {
    return (
      <MailUnavailableState
        title="Live inbox rules are unavailable"
        testId="mail-rules-backend-unavailable"
      />
    );
  }

  return (
    <DashboardErrorBoundary
      resetKey={`rules:${selectedMailboxId ?? ""}`}
      title="Unable to load inbox rules"
      fallbackMessage="We could not load your inbox rules right now. Please try again."
      testId="mail-rules-error-state"
    >
      <RulesLiveInner />
    </DashboardErrorBoundary>
  );
}
