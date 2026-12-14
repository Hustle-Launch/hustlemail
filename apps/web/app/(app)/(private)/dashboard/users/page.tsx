/**
 * Live Users & Invitations management page backed by auth-scoped Convex queries & mutations
 * (`domains:listBasic`, `queries:listUsers`, `mailboxes:listByDomain`,
 * `queries:listDomainInvitations`, `queries:listMyInvitations`,
 * `mutations:inviteUserToMailbox`, `mutations:cancelMailboxInvitation`,
 * `mutations:acceptMailboxInvitation`, `mailboxes:grantAccess`, `mailboxes:revokeAccess`,
 * `mutations:revokeDomainUserAccess`).
 * @module app/(app)/(private)/dashboard/users/page
 */

"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Users,
  Plus,
  MoreVertical,
  Mail,
  Shield,
  Trash,
  Settings,
  Search,
  Crown,
  Eye,
  Loader2,
  AlertCircle,
  CheckCircle2,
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
  formatShortDate,
} from "@/components/dashboard/dashboard-convex-states";
import {
  DomainUserItem,
  MailboxRole,
  MailboxSummary,
  MyInvitationItem,
  domainsListBasicRef,
  mailboxesGrantAccessRef,
  mailboxesListByDomainRef,
  mailboxesRevokeAccessRef,
  mutationsAcceptMailboxInvitationRef,
  mutationsCancelMailboxInvitationRef,
  mutationsInviteUserToMailboxRef,
  mutationsRevokeDomainUserAccessRef,
  queriesListDomainInvitationsRef,
  queriesListMyInvitationsRef,
  queriesListUsersRef,
} from "@/lib/convex-api";
import {
  formatConvexError,
  resolveSelectedDomainId,
  validateEmailAddress,
} from "@/lib/domains";

type PermissionChoice = "none" | MailboxRole;

function RoleBadge({ role }: { role: MailboxRole }) {
  const config = {
    owner: {
      icon: Crown,
      label: "Owner",
      color: "text-amber-300 bg-amber-500/15",
    },
    member: {
      icon: Shield,
      label: "Member",
      color: "text-indigo-300 bg-indigo-500/15",
    },
    readonly: {
      icon: Eye,
      label: "Read-only",
      color: "text-zinc-200 bg-zinc-700/60",
    },
  };
  const { icon: Icon, label, color } = config[role];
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

function Avatar({ name, email }: { name: string; email: string }) {
  const source = name.trim() || email.trim() || "?";
  const initials = source
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  return (
    <div
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 text-sm font-medium text-white"
    >
      {initials || "?"}
    </div>
  );
}

function UsersLoadingSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div role="status" className="sr-only">
        Loading users and invitations…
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

function EditPermissionsDialogBody({
  user,
  domainName,
  mailboxes,
  isSaving,
  submitError,
  onSave,
  onCancel,
}: {
  user: DomainUserItem;
  domainName: string;
  mailboxes: readonly MailboxSummary[];
  isSaving: boolean;
  submitError: string | null;
  onSave: (desired: Record<string, PermissionChoice>) => Promise<void>;
  onCancel: () => void;
}) {
  const initialMap = useMemo(() => {
    const map: Record<string, PermissionChoice> = {};
    for (const mb of mailboxes) {
      map[mb._id] = "none";
    }
    for (const acc of user.mailboxAccess) {
      map[acc.mailboxId] = acc.role;
    }
    return map;
  }, [mailboxes, user.mailboxAccess]);

  const [choices, setChoices] =
    useState<Record<string, PermissionChoice>>(initialMap);

  const selectedCount = useMemo(
    () =>
      mailboxes.filter((mb) => (choices[mb._id] ?? "none") !== "none").length,
    [mailboxes, choices]
  );

  const hasChanges = useMemo(
    () =>
      mailboxes.some(
        (mb) => (choices[mb._id] ?? "none") !== (initialMap[mb._id] ?? "none")
      ),
    [mailboxes, choices, initialMap]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCount === 0 || !hasChanges) return;
    await onSave(choices);
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
        {mailboxes.map((mb) => {
          const selectId = `perm-${mb._id}`;
          return (
            <div
              key={mb._id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2.5"
            >
              <label
                htmlFor={selectId}
                className="text-sm font-medium text-white truncate min-w-0 flex-1"
              >
                {mb.name}@{domainName}
              </label>
              <select
                id={selectId}
                value={choices[mb._id] ?? "none"}
                disabled={isSaving}
                onChange={(e) =>
                  setChoices((prev) => ({
                    ...prev,
                    [mb._id]: e.target.value as PermissionChoice,
                  }))
                }
                className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                <option value="none">No access</option>
                <option value="readonly">Read-only</option>
                <option value="member">Member</option>
                <option value="owner">Owner</option>
              </select>
            </div>
          );
        })}
      </div>

      {selectedCount === 0 && (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-sm text-amber-200"
        >
          Keep access on at least one mailbox, or close this dialog and choose
          &ldquo;Remove from Domain&rdquo; to revoke all access for this user.
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
        >
          {submitError}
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
          disabled={isSaving || selectedCount === 0 || !hasChanges}
          className="bg-indigo-600 text-white hover:bg-indigo-500"
        >
          {isSaving ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Saving…
            </>
          ) : (
            "Save Permissions"
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

function UsersLiveContent({
  requestedDomainId,
}: {
  requestedDomainId: string | null;
}) {
  const router = useRouter();
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();

  const domains = useQuery(
    domainsListBasicRef,
    isAuthenticated ? {} : "skip"
  );
  const myInvitations = useQuery(
    queriesListMyInvitationsRef,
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

  const users = useQuery(
    queriesListUsersRef,
    isAuthenticated && selectedDomainId
      ? { domainId: selectedDomainId }
      : "skip"
  );
  const mailboxes = useQuery(
    mailboxesListByDomainRef,
    isAuthenticated && selectedDomainId
      ? { domainId: selectedDomainId }
      : "skip"
  );
  const domainInvitations = useQuery(
    queriesListDomainInvitationsRef,
    isAuthenticated && selectedDomainId
      ? { domainId: selectedDomainId }
      : "skip"
  );

  const inviteUser = useMutation(mutationsInviteUserToMailboxRef);
  const cancelInvitation = useMutation(mutationsCancelMailboxInvitationRef);
  const acceptInvitation = useMutation(mutationsAcceptMailboxInvitationRef);
  const grantAccess = useMutation(mailboxesGrantAccessRef);
  const revokeAccess = useMutation(mailboxesRevokeAccessRef);
  const revokeDomainUser = useMutation(mutationsRevokeDomainUserAccessRef);

  const [search, setSearch] = useState("");
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");

  // Inbound invitations ("Invitations for You") state
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const acceptingRef = useRef(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [acceptedBanner, setAcceptedBanner] = useState<string | null>(null);

  // Outbound pending invitation cancellation state
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const cancellingRef = useRef(false);
  const [cancelInviteError, setCancelInviteError] = useState<string | null>(
    null
  );

  // Invite User dialog state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMailboxId, setInviteMailboxId] = useState("");
  const [inviteRole, setInviteRole] = useState<"member" | "readonly">("member");
  const [inviteFieldError, setInviteFieldError] = useState<string | null>(null);
  const [inviteSubmitError, setInviteSubmitError] = useState<string | null>(
    null
  );
  const [isInviting, setIsInviting] = useState(false);
  const invitingRef = useRef(false);

  // Edit Permissions dialog state (track user ID so dialog reconciles with live Convex updates)
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editPermError, setEditPermError] = useState<string | null>(null);
  const [isSavingPerms, setIsSavingPerms] = useState(false);
  const savingPermsRef = useRef(false);

  // Remove user dialog state
  const [removingUser, setRemovingUser] = useState<DomainUserItem | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const removingRef = useRef(false);

  const editingUser = useMemo(
    () => (users ?? []).find((u) => u._id === editingUserId) ?? null,
    [users, editingUserId]
  );

  const isAnyMutationBusy =
    isInviting ||
    isSavingPerms ||
    isRemoving ||
    acceptingId !== null ||
    cancellingId !== null;

  useEffect(() => {
    if (!domains || !wasInvalidRequest) return;
    if (selectedDomainId) {
      setFallbackNotice(
        "The requested domain was not found under your account. Showing your available domain instead."
      );
      router.replace(
        `/dashboard/users?domainId=${encodeURIComponent(selectedDomainId)}`,
        { scroll: false }
      );
    } else {
      router.replace("/dashboard/users", { scroll: false });
    }
  }, [domains, wasInvalidRequest, selectedDomainId, router]);

  // Reset open domain dialogs on domain switch
  useEffect(() => {
    setInviteOpen(false);
    setEditingUserId(null);
    setRemovingUser(null);
    setInviteFieldError(null);
    setInviteSubmitError(null);
    setEditPermError(null);
    setRemoveError(null);
    setCancelInviteError(null);
  }, [selectedDomainId]);

  const handleSelectDomain = (nextDomainId: string) => {
    setFallbackNotice(null);
    router.replace(
      `/dashboard/users?domainId=${encodeURIComponent(nextDomainId)}`,
      { scroll: false }
    );
  };

  const openInviteDialog = () => {
    const firstMailboxId = mailboxes?.[0]?._id ?? "";
    setInviteEmail("");
    setInviteMailboxId(firstMailboxId);
    setInviteRole("member");
    setInviteFieldError(null);
    setInviteSubmitError(null);
    setInviteOpen(true);
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDomain || invitingRef.current) return;

    const emailCheck = validateEmailAddress(inviteEmail);
    if (!emailCheck.valid) {
      setInviteFieldError(emailCheck.error);
      return;
    }

    const targetMailboxId = inviteMailboxId || mailboxes?.[0]?._id || "";
    if (!targetMailboxId) {
      setInviteFieldError("Select a mailbox for this invitation.");
      return;
    }

    invitingRef.current = true;
    setIsInviting(true);
    setInviteFieldError(null);
    setInviteSubmitError(null);

    try {
      await inviteUser({
        mailboxId: targetMailboxId,
        email: emailCheck.normalized,
        role: inviteRole,
      });
      setInviteOpen(false);
      setInviteEmail("");
      setStatusAnnouncement(
        `Recorded pending invitation for ${emailCheck.normalized}.`
      );
    } catch (err: unknown) {
      setInviteSubmitError(
        formatConvexError(err, "Could not create invitation. Please try again.")
      );
    } finally {
      invitingRef.current = false;
      setIsInviting(false);
    }
  };

  const handleAcceptMyInvitation = async (inv: MyInvitationItem) => {
    if (acceptingRef.current) return;
    acceptingRef.current = true;
    setAcceptingId(inv._id);
    setAcceptError(null);
    try {
      await acceptInvitation({ invitationId: inv._id });
      const msg = `You joined ${inv.mailboxName}@${inv.domainName} as ${inv.role === "readonly" ? "Read-only" : "Member"}.`;
      setAcceptedBanner(msg);
      setStatusAnnouncement(msg);
    } catch (err: unknown) {
      setAcceptError(
        formatConvexError(
          err,
          "Could not accept this invitation. It may have been cancelled."
        )
      );
    } finally {
      acceptingRef.current = false;
      setAcceptingId(null);
    }
  };

  const handleCancelDomainInvitation = async (
    invitationId: string,
    email: string
  ) => {
    if (cancellingRef.current) return;
    cancellingRef.current = true;
    setCancellingId(invitationId);
    setCancelInviteError(null);
    try {
      await cancelInvitation({ invitationId });
      setStatusAnnouncement(`Cancelled invitation for ${email}.`);
    } catch (err: unknown) {
      setCancelInviteError(
        formatConvexError(
          err,
          `Could not cancel invitation for ${email}. Please try again.`
        )
      );
    } finally {
      cancellingRef.current = false;
      setCancellingId(null);
    }
  };

  const handleSavePermissions = async (
    desired: Record<string, PermissionChoice>
  ) => {
    if (!editingUser || !mailboxes || savingPermsRef.current) return;
    savingPermsRef.current = true;
    setIsSavingPerms(true);
    setEditPermError(null);

    // Compute diff against live user.mailboxAccess so retries after partial failure are idempotent
    const currentByMailbox = new Map<string, MailboxRole>(
      editingUser.mailboxAccess.map((acc) => [acc.mailboxId, acc.role])
    );

    const grants: { mailboxId: string; mailboxName: string; role: MailboxRole }[] =
      [];
    const revokes: { mailboxId: string; mailboxName: string }[] = [];

    for (const mb of mailboxes) {
      const target = desired[mb._id] ?? "none";
      const current = currentByMailbox.get(mb._id);
      if (target !== "none") {
        if (current !== target) {
          grants.push({
            mailboxId: mb._id,
            mailboxName: mb.name,
            role: target,
          });
        }
      } else if (current !== undefined) {
        revokes.push({ mailboxId: mb._id, mailboxName: mb.name });
      }
    }

    const failedMailboxes: string[] = [];
    let lastErr: unknown = null;
    let skippedRevokesBecauseGrantFailed = false;

    try {
      // Always run grantAccess BEFORE revokeAccess, and NEVER run revokes if any grant failed
      // so moving a user from their only mailbox A -> B cannot eject them on partial failure.
      for (const op of grants) {
        try {
          await grantAccess({
            mailboxId: op.mailboxId,
            userId: editingUser._id,
            role: op.role,
          });
        } catch (err: unknown) {
          failedMailboxes.push(op.mailboxName);
          lastErr = err;
        }
      }

      skippedRevokesBecauseGrantFailed =
        failedMailboxes.length > 0 && revokes.length > 0;

      if (failedMailboxes.length === 0) {
        for (const op of revokes) {
          try {
            await revokeAccess({
              mailboxId: op.mailboxId,
              userId: editingUser._id,
            });
          } catch (err: unknown) {
            failedMailboxes.push(op.mailboxName);
            lastErr = err;
          }
        }
      }
    } finally {
      savingPermsRef.current = false;
      setIsSavingPerms(false);
    }

    if (failedMailboxes.length > 0) {
      const reason = formatConvexError(
        lastErr,
        "Please retry the remaining updates."
      );
      setEditPermError(
        skippedRevokesBecauseGrantFailed
          ? `Could not grant access to ${failedMailboxes.join(", ")}: ${reason} Existing mailbox removals were skipped to preserve membership.`
          : `Could not update access for ${failedMailboxes.join(", ")}: ${reason}`
      );
      return;
    }

    const updatedName = editingUser.name || editingUser.email;
    setEditingUserId(null);
    setStatusAnnouncement(`Updated mailbox permissions for ${updatedName}.`);
  };

  const handleConfirmRemoveUser = async () => {
    if (!removingUser || !selectedDomain || removingRef.current) return;
    removingRef.current = true;
    setIsRemoving(true);
    setRemoveError(null);
    const label = removingUser.name || removingUser.email;
    try {
      await revokeDomainUser({
        domainId: selectedDomain._id,
        userId: removingUser._id,
      });
      setRemovingUser(null);
      setStatusAnnouncement(`Removed ${label} from ${selectedDomain.name}.`);
    } catch (err: unknown) {
      setRemoveError(
        formatConvexError(
          err,
          `Could not remove ${label}. Please try again.`
        )
      );
    } finally {
      removingRef.current = false;
      setIsRemoving(false);
    }
  };

  if (
    isAuthLoading ||
    (isAuthenticated && (domains === undefined || myInvitations === undefined))
  ) {
    return <UsersLoadingSkeleton />;
  }

  if (!isAuthenticated) {
    const redirectPath = requestedDomainId
      ? `/dashboard/users?domainId=${encodeURIComponent(requestedDomainId)}`
      : "/dashboard/users";
    return (
      <DashboardUnauthenticatedState
        redirectPath={redirectPath}
        resourceLabel="user management"
        testId="users-unauthenticated-state"
      />
    );
  }

  const domainList = domains ?? [];
  const incomingInvites = myInvitations ?? [];
  const userList = users ?? [];
  const mailboxList = mailboxes ?? [];
  const outboundInvites = domainInvitations ?? [];

  const normalizedSearch = search.trim().toLowerCase();
  const filteredUsers = normalizedSearch
    ? userList.filter(
        (u) =>
          u.name.toLowerCase().includes(normalizedSearch) ||
          u.email.toLowerCase().includes(normalizedSearch) ||
          u.mailboxes.some((mb) => mb.toLowerCase().includes(normalizedSearch))
      )
    : userList;

  return (
    <div className="space-y-6">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Post-accept confirmation banner (especially helpful for 0-domain collaborators) */}
      {acceptedBanner && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4"
        >
          <div className="flex items-center gap-2.5 text-sm text-emerald-200">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <span>{acceptedBanner}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              asChild
              size="sm"
              className="bg-indigo-600 text-white hover:bg-indigo-500"
            >
              <Link href="/mail/inbox">
                <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
                Open Web Mail
              </Link>
            </Button>
            <button
              type="button"
              aria-label="Dismiss confirmation"
              onClick={() => setAcceptedBanner(null)}
              className="p-1 text-emerald-200 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* User-global inbound invitations (always visible when present, even with 0 owned domains) */}
      {incomingInvites.length > 0 && (
        <section
          aria-labelledby="my-invitations-heading"
          className="rounded-xl border border-indigo-500/40 bg-indigo-950/20 p-6 space-y-4"
        >
          <div>
            <h2
              id="my-invitations-heading"
              className="text-lg font-medium text-white"
            >
              Invitations for You
            </h2>
            <p className="mt-1 text-sm text-zinc-300">
              Accept a mailbox invitation below to access it in Web Mail.
            </p>
          </div>

          {acceptError && (
            <div
              role="alert"
              className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
            >
              {acceptError}
            </div>
          )}

          <div className="space-y-3">
            {incomingInvites.map((inv) => {
              const isAcceptingThis = acceptingId === inv._id;
              return (
                <div
                  key={inv._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/70 px-4 py-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-medium text-white truncate">
                      {inv.mailboxName}@{inv.domainName}
                    </p>
                    <p className="text-xs text-zinc-400">
                      Role:{" "}
                      <span className="text-zinc-200">
                        {inv.role === "readonly" ? "Read-only" : "Member"}
                      </span>{" "}
                      · Invited {formatShortDate(inv.createdAt)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={acceptingId !== null}
                    onClick={() => void handleAcceptMyInvitation(inv)}
                    className="bg-indigo-600 text-white hover:bg-indigo-500"
                  >
                    {isAcceptingThis ? (
                      <>
                        <Loader2
                          className="mr-2 h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        Accepting…
                      </>
                    ) : (
                      "Accept Invitation"
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Domain-scoped team management */}
      {domainList.length === 0 || !selectedDomain ? (
        <DashboardNoDomainsState
          description="Add a domain first to manage team members and invite collaborators to your mailboxes."
          testId="users-no-domains-state"
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <DomainSelectorBar
              id="users-domain-selector"
              domains={domainList}
              selectedDomainId={selectedDomain._id}
              onSelectDomain={handleSelectDomain}
              disabled={isAnyMutationBusy}
            />
            <Button
              type="button"
              disabled={mailboxes === undefined || mailboxList.length === 0}
              onClick={openInviteDialog}
              className="bg-indigo-600 text-white hover:bg-indigo-500"
            >
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Invite User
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
                className="text-amber-200 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {mailboxes !== undefined && mailboxList.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 text-sm text-zinc-300">
              <span>
                Create at least one mailbox on{" "}
                <strong className="text-white">{selectedDomain.name}</strong>{" "}
                before inviting team members.
              </span>
              <Button
                asChild
                size="sm"
                variant="outline"
                className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
              >
                <Link
                  href={`/dashboard/mailboxes?domainId=${encodeURIComponent(selectedDomain._id)}`}
                >
                  Go to Mailboxes
                </Link>
              </Button>
            </div>
          )}

          {/* Search */}
          <div className="relative">
            <label htmlFor="users-search" className="sr-only">
              Search users
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <Input
              id="users-search"
              type="search"
              placeholder={`Search users on ${selectedDomain.name}…`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="border-zinc-800 bg-zinc-900 pl-10 text-white placeholder:text-zinc-400"
            />
          </div>

          {/* Users table */}
          {users === undefined || mailboxes === undefined ? (
            <UsersLoadingSkeleton />
          ) : userList.length === 0 ? (
            <div
              data-testid="users-empty-state"
              className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-14 text-center"
            >
              <Users className="h-10 w-10 text-zinc-400" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-medium text-white">
                No mailbox members yet
              </h2>
              <p className="mt-1 max-w-md text-sm text-zinc-400">
                Create a mailbox or invite a collaborator to grant team access
                on {selectedDomain.name}.
              </p>
              {mailboxList.length > 0 && (
                <Button
                  type="button"
                  onClick={openInviteDialog}
                  className="mt-5 bg-indigo-600 text-white hover:bg-indigo-500"
                >
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                  Invite User
                </Button>
              )}
            </div>
          ) : filteredUsers.length === 0 ? (
            <div
              data-testid="users-search-empty"
              className="flex flex-col items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/30 px-6 py-12 text-center"
            >
              <Search className="h-8 w-8 text-zinc-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-white">
                No users match &ldquo;{search}&rdquo;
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
                aria-label={`Users with access to ${selectedDomain.name}`}
                className="w-full min-w-[640px]"
              >
                <thead>
                  <tr className="border-b border-zinc-800 text-left text-sm text-zinc-300">
                    <th scope="col" className="px-4 py-3 font-medium">
                      User
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Role
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Mailboxes
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Added
                    </th>
                    <th scope="col" className="w-12 px-4 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user) => (
                    <tr
                      key={user._id}
                      className="border-b border-zinc-800/60 last:border-b-0 transition-colors hover:bg-zinc-900/60"
                    >
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar name={user.name} email={user.email} />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">
                              {user.name || user.email}
                            </p>
                            <p className="truncate text-sm text-zinc-400">
                              {user.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <RoleBadge role={user.role} />
                      </td>
                      <td className="px-4 py-4">
                        {user.mailboxAccess.length === 0 ? (
                          <span className="text-xs text-zinc-400">
                            {user.isDomainOwner
                              ? "All domain mailboxes"
                              : "None"}
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {user.mailboxAccess.slice(0, 3).map((acc) => (
                              <span
                                key={acc.mailboxId}
                                title={`${acc.mailboxName}@${selectedDomain.name} (${acc.role})`}
                                className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-200"
                              >
                                {acc.mailboxName}
                              </span>
                            ))}
                            {user.mailboxAccess.length > 3 && (
                              <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300">
                                +{user.mailboxAccess.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-4 text-sm text-zinc-300">
                        {formatShortDate(user.createdAt)}
                      </td>
                      <td className="px-4 py-4">
                        {user.isDomainOwner ? (
                          <span className="text-xs text-zinc-400">Owner</span>
                        ) : (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Actions for ${user.name || user.email}`}
                                className="text-zinc-300 hover:text-white"
                              >
                                <MoreVertical
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              <DropdownMenuItem
                                disabled={mailboxList.length === 0}
                                onSelect={() => {
                                  setEditPermError(null);
                                  setEditingUserId(user._id);
                                }}
                              >
                                <Settings
                                  className="mr-2 h-4 w-4"
                                  aria-hidden="true"
                                />
                                Edit Permissions
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-red-400 focus:text-red-300"
                                onSelect={() => {
                                  setRemoveError(null);
                                  setRemovingUser(user);
                                }}
                              >
                                <Trash
                                  className="mr-2 h-4 w-4"
                                  aria-hidden="true"
                                />
                                Remove from Domain
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Outbound Pending Invitations */}
          <section
            aria-labelledby="pending-invitations-heading"
            className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-4"
          >
            <div>
              <h2
                id="pending-invitations-heading"
                className="text-lg font-medium text-white"
              >
                Pending Invitations
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Consent-based invitations for {selectedDomain.name}. Invited
                users accept their invite once signed in with their verified
                email address.
              </p>
            </div>

            {cancelInviteError && (
              <div
                role="alert"
                className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
              >
                {cancelInviteError}
              </div>
            )}

            {domainInvitations === undefined ? (
              <div
                aria-busy="true"
                className="h-20 rounded-lg bg-zinc-800/40 animate-pulse"
              />
            ) : outboundInvites.length === 0 ? (
              <div
                data-testid="pending-invitations-empty"
                className="flex items-center justify-center py-8 text-center"
              >
                <div>
                  <Users
                    className="mx-auto h-8 w-8 text-zinc-400"
                    aria-hidden="true"
                  />
                  <p className="mt-2 text-sm text-zinc-400">
                    No pending invitations for {selectedDomain.name}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {outboundInvites.map((inv) => {
                  const isCancellingThis = cancellingId === inv._id;
                  return (
                    <div
                      key={inv._id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 px-4 py-3"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-medium text-white truncate">
                          {inv.email}
                        </p>
                        <p className="text-xs text-zinc-400">
                          Mailbox:{" "}
                          <span className="text-zinc-200">
                            {inv.mailboxName}@{selectedDomain.name}
                          </span>{" "}
                          · Role:{" "}
                          <span className="text-zinc-200">
                            {inv.role === "readonly" ? "Read-only" : "Member"}
                          </span>{" "}
                          · Invited {formatShortDate(inv.createdAt)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={cancellingId !== null}
                        aria-label={`Cancel invitation for ${inv.email}`}
                        onClick={() =>
                          void handleCancelDomainInvitation(inv._id, inv.email)
                        }
                        className="border-zinc-600 text-zinc-200 hover:border-red-800 hover:bg-red-950/50 hover:text-red-200"
                      >
                        {isCancellingThis ? (
                          <>
                            <Loader2
                              className="mr-2 h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                            Cancelling…
                          </>
                        ) : (
                          "Cancel"
                        )}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Invite User Dialog (mounted outside DropdownMenu) */}
          <Dialog
            open={inviteOpen}
            onOpenChange={(open) => {
              if (!isInviting) {
                setInviteOpen(open);
                if (!open) {
                  setInviteFieldError(null);
                  setInviteSubmitError(null);
                }
              }
            }}
          >
            <DialogContent
              disableClose={isInviting}
              className="border-zinc-800 bg-zinc-900 text-zinc-100"
            >
              <DialogHeader>
                <DialogTitle className="text-white">
                  Invite user to {selectedDomain.name}
                </DialogTitle>
                <DialogDescription className="text-zinc-300">
                  Records a consent-based invitation for this email address.
                  Share your HustleMail dashboard link so they can sign in with
                  that verified email and accept access.
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={(e) => void handleInviteSubmit(e)}
                className="space-y-4"
                noValidate
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="invite-user-email"
                    className="block text-sm font-medium text-zinc-200"
                  >
                    Email address
                  </label>
                  <Input
                    id="invite-user-email"
                    type="email"
                    autoComplete="off"
                    placeholder="teammate@example.com"
                    value={inviteEmail}
                    disabled={isInviting}
                    aria-invalid={Boolean(inviteFieldError)}
                    onChange={(e) => {
                      setInviteEmail(e.target.value);
                      if (inviteFieldError) setInviteFieldError(null);
                    }}
                    className="bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="invite-user-mailbox"
                    className="block text-sm font-medium text-zinc-200"
                  >
                    Mailbox
                  </label>
                  <select
                    id="invite-user-mailbox"
                    value={inviteMailboxId || mailboxList[0]?._id || ""}
                    disabled={isInviting}
                    onChange={(e) => setInviteMailboxId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    {mailboxList.map((mb) => (
                      <option key={mb._id} value={mb._id}>
                        {mb.name}@{selectedDomain.name} ({mb.type})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="invite-user-role"
                    className="block text-sm font-medium text-zinc-200"
                  >
                    Access role
                  </label>
                  <select
                    id="invite-user-role"
                    value={inviteRole}
                    disabled={isInviting}
                    onChange={(e) =>
                      setInviteRole(e.target.value as "member" | "readonly")
                    }
                    className="flex h-9 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    <option value="member">
                      Member (read, send, and organize mail)
                    </option>
                    <option value="readonly">
                      Read-only (view messages only)
                    </option>
                  </select>
                </div>

                {(inviteFieldError || inviteSubmitError) && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
                  >
                    {inviteFieldError ?? inviteSubmitError}
                  </div>
                )}

                <DialogFooter className="gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isInviting}
                    className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
                    onClick={() => setInviteOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isInviting}
                    className="bg-indigo-600 text-white hover:bg-indigo-500"
                  >
                    {isInviting ? (
                      <>
                        <Loader2
                          className="mr-2 h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        Saving invite…
                      </>
                    ) : (
                      "Create Invitation"
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          {/* Edit Permissions Dialog */}
          <Dialog
            open={editingUser !== null}
            onOpenChange={(open) => {
              if (!open && !isSavingPerms) {
                setEditingUserId(null);
                setEditPermError(null);
              }
            }}
          >
            <DialogContent
              disableClose={isSavingPerms}
              className="border-zinc-800 bg-zinc-900 text-zinc-100"
            >
              <DialogHeader>
                <DialogTitle className="text-white">
                  Edit permissions for {editingUser?.name || editingUser?.email}
                </DialogTitle>
                <DialogDescription className="text-zinc-300">
                  Choose this member&apos;s access role on each mailbox under{" "}
                  {selectedDomain.name}.
                </DialogDescription>
              </DialogHeader>
              {editingUser && (
                <EditPermissionsDialogBody
                  key={`${editingUser._id}:${selectedDomain._id}`}
                  user={editingUser}
                  domainName={selectedDomain.name}
                  mailboxes={mailboxList}
                  isSaving={isSavingPerms}
                  submitError={editPermError}
                  onSave={handleSavePermissions}
                  onCancel={() => {
                    setEditingUserId(null);
                    setEditPermError(null);
                  }}
                />
              )}
            </DialogContent>
          </Dialog>

          {/* Remove User Confirmation Dialog */}
          <Dialog
            open={removingUser !== null}
            onOpenChange={(open) => {
              if (!open && !isRemoving) {
                setRemovingUser(null);
                setRemoveError(null);
              }
            }}
          >
            <DialogContent
              disableClose={isRemoving}
              className="border-zinc-800 bg-zinc-900 text-zinc-100"
            >
              <DialogHeader>
                <DialogTitle className="text-white">
                  Remove {removingUser?.name || removingUser?.email}?
                </DialogTitle>
                <DialogDescription className="text-zinc-300">
                  This revokes{" "}
                  <strong className="text-white">
                    {removingUser?.email}
                  </strong>
                  &apos;s access to all mailboxes on{" "}
                  <strong className="text-white">{selectedDomain.name}</strong>{" "}
                  and cancels any pending invitations for them on this domain.
                </DialogDescription>
              </DialogHeader>

              {removeError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
                >
                  {removeError}
                </div>
              )}

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isRemoving}
                  className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
                  onClick={() => {
                    setRemovingUser(null);
                    setRemoveError(null);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={isRemoving}
                  className="bg-red-600 text-white hover:bg-red-500"
                  onClick={() => void handleConfirmRemoveUser()}
                >
                  {isRemoving ? (
                    <>
                      <Loader2
                        className="mr-2 h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      Removing…
                    </>
                  ) : (
                    "Remove User"
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}

function UsersLiveShell() {
  const searchParams = useSearchParams();
  const rawDomainId = searchParams.get("domainId")?.trim() || null;

  return (
    <DashboardErrorBoundary
      resetKey={`users:${rawDomainId ?? ""}`}
      title="Unable to load users"
      fallbackMessage="We could not load team members and invitations right now. Please try again."
      testId="users-error-state"
    >
      <UsersLiveContent requestedDomainId={rawDomainId} />
    </DashboardErrorBoundary>
  );
}

export default function UsersPage() {
  const convexEnabled = useConvexEnabled();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Users</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Manage team members, mailbox access roles, and pending invitations
        </p>
      </div>

      {convexEnabled ? (
        <Suspense fallback={<UsersLoadingSkeleton />}>
          <UsersLiveShell />
        </Suspense>
      ) : (
        <DashboardUnavailableState
          title="Live user management is unavailable"
          testId="users-backend-unavailable"
        />
      )}
    </div>
  );
}
