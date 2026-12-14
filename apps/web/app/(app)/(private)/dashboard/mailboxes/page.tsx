/**
 * Live Mailboxes management page backed by auth-scoped Convex queries & mutations
 * (`domains:listBasic`, `queries:listMailboxes`, `mailboxes:create`, `mailboxes:update`, `mailboxes:remove`).
 * Handles backend unavailable, session auth sync, loading skeletons, query error boundary,
 * domain selector synced with `?domainId=`, search, accessible Create/Edit/Delete dialogs,
 * and WCAG AA contrast/landmarks.
 * @module app/(app)/(private)/dashboard/mailboxes/page
 */

"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Mail,
  Plus,
  MoreVertical,
  Users,
  User,
  Forward,
  Trash,
  Settings,
  Search,
  Loader2,
  AlertCircle,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useConvexEnabled } from "@/components/convex-provider";
import {
  DashboardErrorBoundary,
  DashboardNoDomainsState,
  DashboardUnauthenticatedState,
  DashboardUnavailableState,
  DomainSelectorBar,
} from "@/components/dashboard/dashboard-convex-states";
import {
  DomainMailboxListItem,
  MailboxType,
  domainsListBasicRef,
  mailboxesCreateRef,
  mailboxesRemoveRef,
  mailboxesUpdateRef,
  queriesListMailboxesRef,
} from "@/lib/convex-api";
import {
  formatConvexError,
  getWeeklySinceDayUtc,
  normalizeMailboxInput,
  parseForwardToInput,
  resolveSelectedDomainId,
  validateDisplayName,
  validateMailboxName,
} from "@/lib/domains";

function TypeBadge({ type }: { type: MailboxType }) {
  const config = {
    shared: {
      icon: Users,
      label: "Shared",
      color: "text-indigo-300 bg-indigo-500/15",
    },
    personal: {
      icon: User,
      label: "Personal",
      color: "text-emerald-300 bg-emerald-500/15",
    },
    alias: {
      icon: Forward,
      label: "Alias",
      color: "text-amber-300 bg-amber-500/15",
    },
  };
  const { icon: Icon, label, color } = config[type];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium",
        color
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}

function MailboxesLoadingSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div role="status" className="sr-only">
        Loading mailboxes…
      </div>
      <div
        aria-hidden="true"
        className="h-12 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
      />
      <div
        aria-hidden="true"
        className="h-64 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
      />
    </div>
  );
}

function EditMailboxFormBody({
  mailbox,
  onSave,
  onCancel,
  isSaving,
  submitError,
}: {
  mailbox: DomainMailboxListItem;
  onSave: (payload: {
    displayName: string;
    type: MailboxType;
    forwardTo: string[];
  }) => Promise<void>;
  onCancel: () => void;
  isSaving: boolean;
  submitError: string | null;
}) {
  const [displayName, setDisplayName] = useState(mailbox.displayName ?? "");
  const [type, setType] = useState<MailboxType>(mailbox.type);
  const [forwardToText, setForwardToText] = useState(
    (mailbox.forwardTo ?? []).join(", ")
  );
  const [fieldError, setFieldError] = useState<string | null>(null);

  const selfAddress = `${mailbox.name}@${mailbox.domain.name}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const dnCheck = validateDisplayName(displayName);
    if (!dnCheck.valid) {
      setFieldError(dnCheck.error);
      return;
    }

    const fwdCheck = parseForwardToInput(forwardToText, {
      required: type === "alias",
      selfAddress,
    });
    if (!fwdCheck.valid) {
      setFieldError(fwdCheck.error);
      return;
    }

    setFieldError(null);
    await onSave({
      displayName: dnCheck.normalized ?? "",
      type,
      forwardTo: fwdCheck.addresses,
    });
  };

  const activeError = fieldError ?? submitError;

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-zinc-200">Email address</p>
        <p className="rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-sm text-zinc-300">
          {selfAddress}
        </p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="edit-mailbox-display-name"
          className="block text-sm font-medium text-zinc-200"
        >
          Display name <span className="text-zinc-400 font-normal">(optional)</span>
        </label>
        <Input
          id="edit-mailbox-display-name"
          type="text"
          value={displayName}
          disabled={isSaving}
          placeholder="Support Team"
          onChange={(e) => {
            setDisplayName(e.target.value);
            if (fieldError) setFieldError(null);
          }}
          className="bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-400"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="edit-mailbox-type"
          className="block text-sm font-medium text-zinc-200"
        >
          Mailbox type
        </label>
        <select
          id="edit-mailbox-type"
          value={type}
          disabled={isSaving}
          onChange={(e) => {
            setType(e.target.value as MailboxType);
            if (fieldError) setFieldError(null);
          }}
          className="flex h-9 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <option value="shared">Shared inbox (multiple team members)</option>
          <option value="personal">Personal mailbox</option>
          <option value="alias">Forwarding alias</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="edit-mailbox-forward-to"
          className="block text-sm font-medium text-zinc-200"
        >
          Forwarding addresses{" "}
          {type === "alias" ? (
            <span className="text-amber-300 font-normal">(required for alias)</span>
          ) : (
            <span className="text-zinc-400 font-normal">(optional)</span>
          )}
        </label>
        <Input
          id="edit-mailbox-forward-to"
          type="text"
          value={forwardToText}
          disabled={isSaving}
          placeholder="support@other.com, ops@other.com"
          aria-invalid={Boolean(fieldError)}
          aria-describedby="edit-mailbox-forward-hint"
          onChange={(e) => {
            setForwardToText(e.target.value);
            if (fieldError) setFieldError(null);
          }}
          className="bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-400"
        />
        <p id="edit-mailbox-forward-hint" className="text-xs text-zinc-400">
          Separate multiple addresses with commas (max 10). Cannot forward to{" "}
          {selfAddress}.
        </p>
      </div>

      {activeError && (
        <div
          role="alert"
          className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
        >
          {activeError}
        </div>
      )}

      <DialogFooter className="gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          disabled={isSaving}
          className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isSaving}
          className="bg-indigo-600 text-white hover:bg-indigo-500"
        >
          {isSaving ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Saving…
            </>
          ) : (
            "Save Changes"
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

function MailboxesLiveContent({
  requestedDomainId,
}: {
  requestedDomainId: string | null;
}) {
  const router = useRouter();
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const sinceDay = useMemo(() => getWeeklySinceDayUtc(), []);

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

  const mailboxes = useQuery(
    queriesListMailboxesRef,
    isAuthenticated && selectedDomainId
      ? { domainId: selectedDomainId, sinceDay }
      : "skip"
  );

  const createMailbox = useMutation(mailboxesCreateRef);
  const updateMailbox = useMutation(mailboxesUpdateRef);
  const removeMailbox = useMutation(mailboxesRemoveRef);

  const [search, setSearch] = useState("");
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");

  // Create dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDisplayName, setCreateDisplayName] = useState("");
  const [createType, setCreateType] = useState<MailboxType>("shared");
  const [createForwardTo, setCreateForwardTo] = useState("");
  const [createFieldError, setCreateFieldError] = useState<string | null>(null);
  const [createSubmitError, setCreateSubmitError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const creatingRef = useRef(false);

  // Edit dialog state (mounted outside DropdownMenu)
  const [editingMailbox, setEditingMailbox] =
    useState<DomainMailboxListItem | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const savingEditRef = useRef(false);

  // Delete dialog state (mounted outside DropdownMenu)
  const [deletingMailbox, setDeletingMailbox] =
    useState<DomainMailboxListItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const deletingRef = useRef(false);

  const isAnyMutationBusy = isCreating || isSavingEdit || isDeleting;

  // Normalize invalid `?domainId=` URL param cleanly to fallback domain
  useEffect(() => {
    if (!domains || !wasInvalidRequest) return;
    if (selectedDomainId) {
      setFallbackNotice(
        "The requested domain was not found under your account. Showing your available domain instead."
      );
      router.replace(
        `/dashboard/mailboxes?domainId=${encodeURIComponent(selectedDomainId)}`,
        { scroll: false }
      );
    } else {
      router.replace("/dashboard/mailboxes", { scroll: false });
    }
  }, [domains, wasInvalidRequest, selectedDomainId, router]);

  // Reset open dialogs cleanly when active domain changes
  useEffect(() => {
    setCreateOpen(false);
    setEditingMailbox(null);
    setDeletingMailbox(null);
    setCreateFieldError(null);
    setCreateSubmitError(null);
    setEditError(null);
    setDeleteError(null);
  }, [selectedDomainId]);

  const handleSelectDomain = (nextDomainId: string) => {
    setFallbackNotice(null);
    router.replace(
      `/dashboard/mailboxes?domainId=${encodeURIComponent(nextDomainId)}`,
      { scroll: false }
    );
  };

  const resetCreateForm = () => {
    setCreateName("");
    setCreateDisplayName("");
    setCreateType("shared");
    setCreateForwardTo("");
    setCreateFieldError(null);
    setCreateSubmitError(null);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDomain || creatingRef.current) return;

    const nameCheck = validateMailboxName(createName);
    if (!nameCheck.valid) {
      setCreateFieldError(nameCheck.error);
      return;
    }

    const dnCheck = validateDisplayName(createDisplayName);
    if (!dnCheck.valid) {
      setCreateFieldError(dnCheck.error);
      return;
    }

    const selfAddress = `${nameCheck.normalized}@${selectedDomain.name}`;
    const fwdCheck =
      createType === "alias"
        ? parseForwardToInput(createForwardTo, {
            required: true,
            selfAddress,
          })
        : { valid: true, addresses: [] as string[], error: null };
    if (!fwdCheck.valid) {
      setCreateFieldError(fwdCheck.error);
      return;
    }

    creatingRef.current = true;
    setIsCreating(true);
    setCreateFieldError(null);
    setCreateSubmitError(null);

    try {
      await createMailbox({
        domainId: selectedDomain._id,
        name: nameCheck.normalized,
        displayName: dnCheck.normalized,
        type: createType,
        forwardTo: fwdCheck.addresses.length > 0 ? fwdCheck.addresses : undefined,
      });
      setCreateOpen(false);
      resetCreateForm();
      setStatusAnnouncement(`Created mailbox ${selfAddress}.`);
    } catch (err: unknown) {
      setCreateSubmitError(
        formatConvexError(err, "Could not create mailbox. Please try again.")
      );
    } finally {
      creatingRef.current = false;
      setIsCreating(false);
    }
  };

  const handleEditSave = async (payload: {
    displayName: string;
    type: MailboxType;
    forwardTo: string[];
  }) => {
    if (!editingMailbox || savingEditRef.current) return;
    savingEditRef.current = true;
    setIsSavingEdit(true);
    setEditError(null);
    const targetAddr = `${editingMailbox.name}@${editingMailbox.domain.name}`;
    try {
      await updateMailbox({
        id: editingMailbox._id,
        displayName: payload.displayName,
        type: payload.type,
        forwardTo: payload.forwardTo,
      });
      setEditingMailbox(null);
      setStatusAnnouncement(`Updated settings for ${targetAddr}.`);
    } catch (err: unknown) {
      setEditError(
        formatConvexError(
          err,
          `Could not update ${targetAddr}. Please try again.`
        )
      );
    } finally {
      savingEditRef.current = false;
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingMailbox || deletingRef.current) return;
    deletingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    const targetAddr = `${deletingMailbox.name}@${deletingMailbox.domain.name}`;
    try {
      await removeMailbox({ id: deletingMailbox._id });
      setDeletingMailbox(null);
      setStatusAnnouncement(`Deleted mailbox ${targetAddr}.`);
    } catch (err: unknown) {
      setDeleteError(
        formatConvexError(
          err,
          `Could not delete ${targetAddr}. Please try again.`
        )
      );
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  };

  if (isAuthLoading || (isAuthenticated && domains === undefined)) {
    return <MailboxesLoadingSkeleton />;
  }

  if (!isAuthenticated) {
    const redirectPath = requestedDomainId
      ? `/dashboard/mailboxes?domainId=${encodeURIComponent(requestedDomainId)}`
      : "/dashboard/mailboxes";
    return (
      <DashboardUnauthenticatedState
        redirectPath={redirectPath}
        resourceLabel="mailbox"
        testId="mailboxes-unauthenticated-state"
      />
    );
  }

  const domainList = domains ?? [];
  if (domainList.length === 0 || !selectedDomain) {
    return (
      <DashboardNoDomainsState
        description="Add a domain first to create personal, shared, or forwarding alias mailboxes."
        testId="mailboxes-no-domains-state"
      />
    );
  }

  const mailboxList = mailboxes ?? [];
  const normalizedSearch = search.trim().toLowerCase();
  const filteredMailboxes = normalizedSearch
    ? mailboxList.filter(
        (mb) =>
          mb.name.toLowerCase().includes(normalizedSearch) ||
          (mb.displayName ?? "").toLowerCase().includes(normalizedSearch) ||
          mb.domain.name.toLowerCase().includes(normalizedSearch) ||
          mb.type.toLowerCase().includes(normalizedSearch)
      )
    : mailboxList;

  return (
    <div className="space-y-6">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Header actions bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <DomainSelectorBar
          id="mailboxes-domain-selector"
          domains={domainList}
          selectedDomainId={selectedDomain._id}
          onSelectDomain={handleSelectDomain}
          disabled={isAnyMutationBusy}
        />
        <Button
          type="button"
          onClick={() => {
            resetCreateForm();
            setCreateOpen(true);
          }}
          className="bg-indigo-600 text-white hover:bg-indigo-500"
        >
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          New Mailbox
        </Button>
      </div>

      {fallbackNotice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{fallbackNotice}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setFallbackNotice(null)}
            className="text-amber-200 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <label htmlFor="mailboxes-search" className="sr-only">
          Search mailboxes
        </label>
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
          aria-hidden="true"
        />
        <Input
          id="mailboxes-search"
          type="search"
          placeholder={`Search mailboxes on ${selectedDomain.name}…`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="border-zinc-800 bg-zinc-900 pl-10 text-white placeholder:text-zinc-400"
        />
      </div>

      {/* Mailbox table or empty/loading states */}
      {mailboxes === undefined ? (
        <MailboxesLoadingSkeleton />
      ) : mailboxList.length === 0 ? (
        <div
          data-testid="mailboxes-empty-state"
          className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-14 text-center"
        >
          <Mail className="h-10 w-10 text-zinc-400" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-medium text-white">
            No mailboxes on {selectedDomain.name} yet
          </h2>
          <p className="mt-1 max-w-md text-sm text-zinc-400">
            Create your first email address, shared inbox, or forwarding alias
            for this domain.
          </p>
          <Button
            type="button"
            onClick={() => {
              resetCreateForm();
              setCreateOpen(true);
            }}
            className="mt-5 bg-indigo-600 text-white hover:bg-indigo-500"
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Create Mailbox
          </Button>
        </div>
      ) : filteredMailboxes.length === 0 ? (
        <div
          data-testid="mailboxes-search-empty"
          className="flex flex-col items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/30 px-6 py-12 text-center"
        >
          <Search className="h-8 w-8 text-zinc-400" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-white">
            No mailboxes match &ldquo;{search}&rdquo;
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSearch("")}
            className="mt-4 border-zinc-600 text-zinc-100 hover:bg-zinc-800"
          >
            Clear search
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/30">
          <table
            aria-label={`Mailboxes for ${selectedDomain.name}`}
            className="w-full min-w-[640px]"
          >
            <thead>
              <tr className="border-b border-zinc-800 text-left text-sm text-zinc-300">
                <th scope="col" className="px-4 py-3 font-medium">
                  Email
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Type
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Members / Forward
                </th>
                <th scope="col" className="px-4 py-3 font-medium text-right">
                  This Week
                </th>
                <th scope="col" className="px-4 py-3 font-medium text-right">
                  Unread
                </th>
                <th scope="col" className="w-12 px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredMailboxes.map((mb) => {
                const fullAddress = `${mb.name}@${mb.domain.name}`;
                return (
                  <tr
                    key={mb._id}
                    className="border-b border-zinc-800/60 last:border-b-0 transition-colors hover:bg-zinc-900/60"
                  >
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-800">
                          <Mail
                            className="h-4 w-4 text-zinc-300"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-white">
                            {fullAddress}
                          </p>
                          {mb.displayName && (
                            <p className="truncate text-xs text-zinc-400">
                              {mb.displayName}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <TypeBadge type={mb.type} />
                    </td>
                    <td className="px-4 py-4 text-sm text-zinc-300">
                      {mb.type === "alias"
                        ? mb.forwardTo && mb.forwardTo.length > 0
                          ? `→ ${mb.forwardTo.join(", ")}`
                          : "No forwarding target"
                        : `${mb.members.length} member${mb.members.length !== 1 ? "s" : ""}`}
                    </td>
                    <td className="px-4 py-4 text-right text-sm text-zinc-300">
                      {mb.messagesThisWeek}
                    </td>
                    <td className="px-4 py-4 text-right">
                      {mb.unreadCount > 0 ? (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-xs font-medium text-white">
                          {mb.unreadCount}
                        </span>
                      ) : (
                        <span className="text-sm text-zinc-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Actions for ${fullAddress}`}
                            className="text-zinc-300 hover:text-white"
                          >
                            <MoreVertical className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          {mb.type !== "alias" && (
                            <DropdownMenuItem asChild>
                              <Link
                                href={`/mail/inbox?mailboxId=${encodeURIComponent(mb._id)}`}
                              >
                                <Mail
                                  className="mr-2 h-4 w-4"
                                  aria-hidden="true"
                                />
                                Open Inbox
                              </Link>
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onSelect={() => {
                              setEditError(null);
                              setEditingMailbox(mb);
                            }}
                          >
                            <Settings
                              className="mr-2 h-4 w-4"
                              aria-hidden="true"
                            />
                            Edit Settings
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-red-400 focus:text-red-300"
                            onSelect={() => {
                              setDeleteError(null);
                              setDeletingMailbox(mb);
                            }}
                          >
                            <Trash className="mr-2 h-4 w-4" aria-hidden="true" />
                            Delete Mailbox
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Mailbox Dialog (mounted outside DropdownMenu) */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!isCreating) {
            setCreateOpen(open);
            if (!open) resetCreateForm();
          }
        }}
      >
        <DialogContent
          disableClose={isCreating}
          className="border-zinc-800 bg-zinc-900 text-zinc-100"
        >
          <DialogHeader>
            <DialogTitle className="text-white">
              Create mailbox on {selectedDomain.name}
            </DialogTitle>
            <DialogDescription className="text-zinc-300">
              Add a new email address, shared inbox, or forwarding alias.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="space-y-4"
            noValidate
          >
            <div className="space-y-1.5">
              <label
                htmlFor="create-mailbox-name"
                className="block text-sm font-medium text-zinc-200"
              >
                Mailbox name
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id="create-mailbox-name"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="support"
                  value={createName}
                  disabled={isCreating}
                  aria-invalid={Boolean(createFieldError)}
                  aria-describedby="create-mailbox-name-hint"
                  onChange={(e) => {
                    setCreateName(normalizeMailboxInput(e.target.value));
                    if (createFieldError) setCreateFieldError(null);
                  }}
                  className="bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-400"
                />
                <span className="text-sm text-zinc-300 shrink-0">
                  @{selectedDomain.name}
                </span>
              </div>
              <p id="create-mailbox-name-hint" className="text-xs text-zinc-400">
                Lowercase letters, numbers, dots, hyphens, or underscores.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-mailbox-display-name"
                className="block text-sm font-medium text-zinc-200"
              >
                Display name{" "}
                <span className="text-zinc-400 font-normal">(optional)</span>
              </label>
              <Input
                id="create-mailbox-display-name"
                type="text"
                placeholder="Support Team"
                value={createDisplayName}
                disabled={isCreating}
                onChange={(e) => {
                  setCreateDisplayName(e.target.value);
                  if (createFieldError) setCreateFieldError(null);
                }}
                className="bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-400"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-mailbox-type"
                className="block text-sm font-medium text-zinc-200"
              >
                Mailbox type
              </label>
              <select
                id="create-mailbox-type"
                value={createType}
                disabled={isCreating}
                onChange={(e) => {
                  setCreateType(e.target.value as MailboxType);
                  if (createFieldError) setCreateFieldError(null);
                }}
                className="flex h-9 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                <option value="shared">Shared inbox (multiple team members)</option>
                <option value="personal">Personal mailbox</option>
                <option value="alias">Forwarding alias</option>
              </select>
            </div>

            {createType === "alias" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="create-mailbox-forward-to"
                  className="block text-sm font-medium text-zinc-200"
                >
                  Forward to
                </label>
                <Input
                  id="create-mailbox-forward-to"
                  type="text"
                  placeholder="team@example.com, ops@example.com"
                  value={createForwardTo}
                  disabled={isCreating}
                  aria-invalid={Boolean(createFieldError)}
                  aria-describedby="create-mailbox-forward-hint"
                  onChange={(e) => {
                    setCreateForwardTo(e.target.value);
                    if (createFieldError) setCreateFieldError(null);
                  }}
                  className="bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-400"
                />
                <p
                  id="create-mailbox-forward-hint"
                  className="text-xs text-zinc-400"
                >
                  Separate multiple destination addresses with commas (max 10).
                </p>
              </div>
            )}

            {(createFieldError || createSubmitError) && (
              <div
                role="alert"
                className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
              >
                {createFieldError ?? createSubmitError}
              </div>
            )}

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isCreating}
                className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
                onClick={() => {
                  setCreateOpen(false);
                  resetCreateForm();
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isCreating}
                className="bg-indigo-600 text-white hover:bg-indigo-500"
              >
                {isCreating ? (
                  <>
                    <Loader2
                      className="mr-2 h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    Creating…
                  </>
                ) : (
                  "Create Mailbox"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Mailbox Settings Dialog */}
      <Dialog
        open={editingMailbox !== null}
        onOpenChange={(open) => {
          if (!open && !isSavingEdit) {
            setEditingMailbox(null);
            setEditError(null);
          }
        }}
      >
        <DialogContent
          disableClose={isSavingEdit}
          className="border-zinc-800 bg-zinc-900 text-zinc-100"
        >
          <DialogHeader>
            <DialogTitle className="text-white">Edit mailbox settings</DialogTitle>
            <DialogDescription className="text-zinc-300">
              Update display name, mailbox type, or forwarding targets.
            </DialogDescription>
          </DialogHeader>
          {editingMailbox && (
            <EditMailboxFormBody
              key={editingMailbox._id}
              mailbox={editingMailbox}
              isSaving={isSavingEdit}
              submitError={editError}
              onSave={handleEditSave}
              onCancel={() => {
                setEditingMailbox(null);
                setEditError(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Mailbox Confirmation Dialog */}
      <Dialog
        open={deletingMailbox !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setDeletingMailbox(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent
          disableClose={isDeleting}
          className="border-zinc-800 bg-zinc-900 text-zinc-100"
        >
          <DialogHeader>
            <DialogTitle className="text-white">
              Delete {deletingMailbox?.name}@{deletingMailbox?.domain.name}?
            </DialogTitle>
            <DialogDescription className="text-zinc-300">
              This permanently deletes{" "}
              <strong className="text-white">
                {deletingMailbox?.name}@{deletingMailbox?.domain.name}
              </strong>{" "}
              and schedules permanent removal of its messages, access
              permissions, and pending invitations. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          {deleteError && (
            <div
              role="alert"
              className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
            >
              {deleteError}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
              onClick={() => {
                setDeletingMailbox(null);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isDeleting}
              className="bg-red-600 text-white hover:bg-red-500"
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
                "Delete Mailbox"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MailboxesLiveShell() {
  const searchParams = useSearchParams();
  const rawDomainId = searchParams.get("domainId")?.trim() || null;

  return (
    <DashboardErrorBoundary
      resetKey={`mailboxes:${rawDomainId ?? ""}`}
      title="Unable to load mailboxes"
      fallbackMessage="We could not load your mailboxes right now. Please try again."
      testId="mailboxes-error-state"
    >
      <MailboxesLiveContent requestedDomainId={rawDomainId} />
    </DashboardErrorBoundary>
  );
}

export default function MailboxesPage() {
  const convexEnabled = useConvexEnabled();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Mailboxes</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Manage email addresses, shared inboxes, and forwarding aliases across
          your domains
        </p>
      </div>

      {convexEnabled ? (
        <Suspense fallback={<MailboxesLoadingSkeleton />}>
          <MailboxesLiveShell />
        </Suspense>
      ) : (
        <DashboardUnavailableState
          title="Live mailbox management is unavailable"
          testId="mailboxes-backend-unavailable"
        />
      )}
    </div>
  );
}
