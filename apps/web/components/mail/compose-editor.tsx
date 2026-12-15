/**
 * Accessible email compose editor built on TipTap (`immediatelyRender: false`).
 * - Debounced (1000ms) server-side draft autosave with single-flight coalescing,
 *   fast-throttled (150ms) + `visibilitychange`/`pagehide` `localStorage` offline backup
 *   (strictly excluding BCC), automatic reconnect flush, multi-device conflict resolution,
 *   and visible AA-contrast `Saving…` / `Saved` / `Offline` / `Save failed` status indicator.
 * - Direct Convex File Storage uploads per attachment (up to 10 files, 5 MB/file, 10 MB total)
 *   with restored server draft attachment support (optional `file?: File`, missing-ref warning
 *   without broken Retry button, revision sync on remove, and immediate autosave on ready).
 * - Differentiates header Close (keeps saved draft) from footer Discard (hardened async dialog
 *   cleaning up server draft, attachments, and local backup).
 * - Payload-scoped `idempotencyKey` reused across unchanged send retries and rotated on edit.
 * @module components/mail/compose-editor
 */

"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TiptapLink from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import {
  X,
  Send,
  Paperclip,
  Bold,
  Italic,
  List,
  ListOrdered,
  LinkIcon,
  Trash,
  ChevronDown,
  AlertCircle,
  Loader2,
  RefreshCw,
  CheckCircle2,
  CloudOff,
  AlertTriangle,
  Shield,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
import { formatFileSize } from "@/lib/utils";
import type {
  AccessibleMailboxItem,
  DraftAttachmentItem,
  DraftComposeMode,
  SaveDraftResult,
} from "@/lib/convex-api";
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  clampEffectiveSingleAttachmentMax,
} from "@/lib/attachments";
import {
  formatConvexError,
  getComposeSenderIndicatorState,
  getDomainStatusMeta,
  getEffectiveDomainStatus,
  isDomainSendReady,
  type ComposeSenderIndicatorState,
} from "@/lib/domains";
import {
  DRAFT_AUTOSAVE_DEBOUNCE_MS,
  DRAFT_LOCAL_MIRROR_THROTTLE_MS,
  buildDraftContentSignature,
  buildDraftSlotKey,
  clearLocalDraftBackup,
  formatDraftRelativeTime,
  generateClientDraftKey,
  generateSendIdempotencyKey,
  isDraftEffectivelyEmpty,
  normalizeDraftBodyHtml,
  sanitizeRestoredDraftHtml,
  saveLocalDraftBackup,
  type DraftSaveVisualState,
  type SanitizedRestoredDraft,
} from "@/lib/draft-autosave";
import {
  getMailboxEmailAddress,
  isSafeMailHref,
  stripHtmlToPlainText,
  toSafeMailHref,
  validateAttachmentFiles,
  validateComposeDraft,
} from "@/lib/mail";

export interface UploadedComposeAttachment {
  storageId: string;
  filename: string;
  contentType: string;
  size: number;
}

export interface ComposeAttachmentItem {
  clientId: string;
  file?: File;
  filename: string;
  size: number;
  contentType: string;
  status: "uploading" | "ready" | "error" | "missing";
  storageId?: string;
  error?: string;
}

export interface ComposeSubmitPayload {
  mailboxId: string;
  domainId: string;
  mailboxRole: AccessibleMailboxItem["role"];
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyText: string;
  bodyHtml: string;
  attachments: UploadedComposeAttachment[];
  idempotencyKey: string;
  draftId?: string;
  composeKey: string;
  inReplyTo?: string;
  references?: string[];
}

export interface ComposeErrorBanner {
  message: string;
  upgradeUrl?: string;
  actionUrl?: string;
  actionLabel?: string;
}

export interface DeliveredRecoveryState {
  recipientSummary: string;
  subject: string;
  errorMessage: string;
}

export interface SaveDraftCallbackArgs {
  draftId?: string;
  mailboxId: string;
  composeKey: string;
  mode: DraftComposeMode;
  sourceMessageId?: string;
  inReplyTo?: string;
  references?: string[];
  to: string;
  cc: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  attachmentStorageIds: string[];
  expectedRevision?: number;
  forceOverwrite?: boolean;
}

export interface ComposeEditorProps {
  modeTitle?: string;
  mailboxes: readonly AccessibleMailboxItem[];
  initialMailboxId: string;
  initialTo?: string;
  initialCc?: string;
  initialSubject?: string;
  initialBodyHtml?: string;
  initialBodyText?: string;
  initialAttachments?: readonly DraftAttachmentItem[];
  initialDraftId?: string | null;
  initialDraftRevision?: number;
  initialComposeKey?: string;
  initialDraftMode?: DraftComposeMode;
  initialSourceMessageId?: string;
  initialInReplyTo?: string;
  initialReferences?: string[];
  initialAutoFlush?: boolean;
  initialConflictDraft?: SanitizedRestoredDraft | null;
  currentUserId?: string | null;
  hasManagedOutbound?: boolean;
  isProLoading?: boolean;
  submitError?: ComposeErrorBanner | null;
  deliveredRecovery?: DeliveredRecoveryState | null;
  isRetryingSave?: boolean;
  isRedirecting?: boolean;
  onUploadAttachment: (
    mailboxId: string,
    file: File,
    signal: AbortSignal
  ) => Promise<UploadedComposeAttachment>;
  onDeletePendingAttachment: (
    storageId: string
  ) => Promise<{ success?: boolean; draftRevision?: number } | void>;
  onSaveDraft?: (args: SaveDraftCallbackArgs) => Promise<SaveDraftResult>;
  onDraftAdopted?: (draftId: string) => void;
  onDiscardDraft?: (args: {
    draftId?: string;
    mailboxId: string;
    composeKey: string;
  }) => Promise<void>;
  onClose?: (hasSavedDraft: boolean) => void;
  onRetrySaveToSent?: () => Promise<void>;
  onDismissRecovery?: () => void;
  onSend: (data: ComposeSubmitPayload) => Promise<boolean | void>;
  onDiscard: () => void;
}

let attachmentIdSeq = 0;
function nextAttachmentClientId(): string {
  attachmentIdSeq += 1;
  return `att_${Date.now()}_${attachmentIdSeq}`;
}

/**
 * Pure, SSR-testable compose draft save status pill (rendered in Compose header).
 * Retry button is kept outside live text nodes so focus/screen readers stay stable.
 */
export function DraftStatusIndicator({
  state,
  onRetrySave,
  disabled = false,
  nowMs,
}: {
  state: DraftSaveVisualState;
  onRetrySave?: () => void;
  disabled?: boolean;
  nowMs?: number;
}) {
  if (state.kind === "idle") return null;

  if (state.kind === "saving") {
    return (
      <span
        data-testid="compose-draft-status"
        data-draft-state="saving"
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
      >
        <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden="true" />
        <span>Saving…</span>
      </span>
    );
  }

  if (state.kind === "saved") {
    return (
      <span
        data-testid="compose-draft-status"
        data-draft-state="saved"
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300"
      >
        <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Saved {formatDraftRelativeTime(state.savedAt, nowMs)}</span>
      </span>
    );
  }

  if (state.kind === "offline") {
    return (
      <span
        data-testid="compose-draft-status"
        data-draft-state="offline"
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200"
      >
        <CloudOff className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Offline — saved locally</span>
      </span>
    );
  }

  if (state.kind === "conflict") {
    return (
      <span
        data-testid="compose-draft-status"
        data-draft-state="conflict"
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200"
      >
        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Updated on another device</span>
      </span>
    );
  }

  return (
    <div
      data-testid="compose-draft-status"
      data-draft-state="error"
      className="inline-flex items-center gap-1.5"
    >
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-xs font-medium text-red-200">
        <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Save failed</span>
      </span>
      {onRetrySave && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={onRetrySave}
          className="h-6 px-2 text-xs"
        >
          Retry
        </Button>
      )}
    </div>
  );
}

/**
 * Pure, SSR-testable multi-device draft conflict banner.
 */
export function DraftConflictBanner({
  onKeepMine,
  onLoadLatest,
  disabled = false,
}: {
  onKeepMine: () => void;
  onLoadLatest: () => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="alert"
      data-testid="compose-draft-conflict-banner"
      className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-sm text-amber-200"
    >
      <div className="flex items-start gap-2 min-w-0">
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0"
          aria-hidden="true"
        />
        <span>
          This draft was updated on another device while you were editing.
          Choose which version to keep.
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Button
          type="button"
          size="sm"
          variant="default"
          disabled={disabled}
          onClick={onKeepMine}
        >
          Keep my version
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={onLoadLatest}
          className="border-amber-400/50 text-amber-100 hover:bg-amber-900/40"
        >
          Load latest
        </Button>
      </div>
    </div>
  );
}

/**
 * Pure, SSR-testable Webmail Compose sender indicator rendered directly beneath the From selector.
 * Reads `getComposeSenderIndicatorState` (zero duplicated domain verification predicates) and
 * uses `font-mono` spans (avoiding global `code` box backgrounds) with WCAG AA dark-surface tokens.
 */
export function ComposeSenderIndicator({
  id = "compose-sender-indicator",
  state,
}: {
  id?: string;
  state: ComposeSenderIndicatorState;
}) {
  if (state.kind === "loading") {
    return (
      <div
        id={id}
        data-testid="compose-sender-indicator"
        data-sender-mode="loading"
        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground min-w-0"
      >
        <span>
          Reply-To:{" "}
          <span className="font-mono break-all">{state.mailboxAddress}</span>
        </span>
      </div>
    );
  }

  if (state.kind === "pro_required") {
    return (
      <div
        id={id}
        data-testid="compose-sender-indicator"
        data-sender-mode="pro_required"
        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs min-w-0"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-950/25 px-2.5 py-0.5 font-medium text-indigo-200">
          <Shield className="h-3 w-3 shrink-0 text-indigo-300" aria-hidden="true" />
          <span>Pro required</span>
        </span>
        <span className="text-muted-foreground break-words">
          Managed outbound email requires HustleMail Pro.
        </span>
        <Link
          href={state.upgradeHref}
          className="font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
        >
          View Pro plan
        </Link>
      </div>
    );
  }

  if (state.kind === "blocked") {
    const pillClass =
      state.reason === "suspended" || state.reason === "failed"
        ? "border-red-500/40 bg-red-500/15 text-red-200"
        : state.reason === "verifying"
          ? "border-indigo-500/40 bg-indigo-500/15 text-indigo-200"
          : "border-amber-500/40 bg-amber-500/15 text-amber-200";
    return (
      <div
        id={id}
        data-testid="compose-sender-indicator"
        data-sender-mode="blocked"
        data-blocked-reason={state.reason}
        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs min-w-0"
      >
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium ${pillClass}`}
        >
          {state.reason === "verifying" ? (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          )}
          <span>{state.label}</span>
        </span>
        <span className="text-muted-foreground break-words">{state.detail}</span>
      </div>
    );
  }

  if (state.kind === "custom") {
    return (
      <div
        id={id}
        data-testid="compose-sender-indicator"
        data-sender-mode="custom"
        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs min-w-0"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-300">
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Custom domain</span>
        </span>
        <span className="text-muted-foreground break-words">
          Sends from{" "}
          <span className="font-mono text-foreground break-all">
            {state.fromAddress}
          </span>
        </span>
      </div>
    );
  }

  return (
    <div
      id={id}
      data-testid="compose-sender-indicator"
      data-sender-mode="fallback"
      data-fallback-reason={state.reason}
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs min-w-0"
    >
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-200">
        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Fallback sender</span>
      </span>
      <span className="text-muted-foreground break-words">
        Sends from{" "}
        <span className="font-mono text-foreground break-all">
          {state.fromAddress}
        </span>{" "}
        · Reply-To:{" "}
        <span className="font-mono break-all">{state.replyTo}</span> ·{" "}
        {state.detail}
      </span>
      {state.actionHref && state.actionLabel ? (
        <Link
          href={state.actionHref}
          className="font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded shrink-0"
        >
          {state.actionLabel}
        </Link>
      ) : (
        <span className="text-muted-foreground">
          Ask the domain owner to verify Resend DNS in Domain Settings.
        </span>
      )}
    </div>
  );
}

function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /network|offline|failed to fetch|disconnected|timeout|socket|connection/i.test(
    msg
  );
}

export function ComposeEditor({
  modeTitle = "New Message",
  mailboxes,
  initialMailboxId,
  initialTo = "",
  initialCc = "",
  initialSubject = "",
  initialBodyHtml = "",
  initialBodyText,
  initialAttachments = [],
  initialDraftId = null,
  initialDraftRevision = 0,
  initialComposeKey,
  initialDraftMode = "new",
  initialSourceMessageId,
  initialInReplyTo,
  initialReferences,
  initialAutoFlush = false,
  initialConflictDraft = null,
  currentUserId = null,
  hasManagedOutbound = false,
  isProLoading = false,
  submitError = null,
  deliveredRecovery = null,
  isRetryingSave = false,
  isRedirecting = false,
  onUploadAttachment,
  onDeletePendingAttachment,
  onSaveDraft,
  onDraftAdopted,
  onDiscardDraft,
  onClose,
  onRetrySaveToSent,
  onDismissRecovery,
  onSend,
  onDiscard,
}: ComposeEditorProps) {
  const safeInitialBodyHtml = sanitizeRestoredDraftHtml(initialBodyHtml);

  const [mailboxId, setMailboxId] = useState(
    initialMailboxId || mailboxes[0]?._id || ""
  );
  const [to, setTo] = useState(initialTo);
  const [cc, setCc] = useState(initialCc);
  const [bcc, setBcc] = useState("");
  const [subject, setSubject] = useState(initialSubject);
  const [showCc, setShowCc] = useState(Boolean(initialCc.trim()));
  const [showBcc, setShowBcc] = useState(false);
  const [attachments, setAttachments] = useState<ComposeAttachmentItem[]>(() =>
    initialAttachments.map((att) => ({
      clientId: nextAttachmentClientId(),
      filename: att.filename,
      size: att.size,
      contentType: att.contentType,
      storageId: att.storageId,
      status: att.missing ? "missing" : "ready",
      error: att.missing
        ? "This attachment expired or is missing. Remove it and re-attach."
        : undefined,
    }))
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);

  // Draft auto-save & offline state
  const [activeDraftId, setActiveDraftId] = useState<string | null>(
    initialDraftId
  );
  const [conflictDraft, setConflictDraft] =
    useState<SanitizedRestoredDraft | null>(initialConflictDraft);
  const conflictDraftRef = useRef<SanitizedRestoredDraft | null>(
    initialConflictDraft
  );
  conflictDraftRef.current = conflictDraft;
  const [draftVisualState, setDraftVisualState] =
    useState<DraftSaveVisualState>(() => {
      if (initialConflictDraft) {
        return {
          kind: "conflict",
          serverDraft: {
            _id: initialConflictDraft.draftId ?? initialDraftId ?? "",
            domainId: "",
            mailboxId: initialMailboxId || mailboxes[0]?._id || "",
            composeKey: initialConflictDraft.composeKey,
            mode: initialConflictDraft.mode,
            to: initialConflictDraft.to,
            cc: initialConflictDraft.cc,
            subject: initialConflictDraft.subject,
            bodyHtml: initialConflictDraft.bodyHtml,
            bodyText: initialConflictDraft.bodyText,
            snippet: initialConflictDraft.bodyText.slice(0, 140),
            attachments: initialConflictDraft.attachments,
            revision: initialConflictDraft.revision,
            createdAt: initialConflictDraft.updatedAt,
            updatedAt: initialConflictDraft.updatedAt,
          },
        };
      }
      if (initialAutoFlush) {
        const offlineNow =
          typeof navigator !== "undefined" && navigator.onLine === false;
        return offlineNow
          ? { kind: "offline", savedAt: Date.now() }
          : { kind: "saving" };
      }
      if (initialDraftId) {
        return { kind: "saved", savedAt: Date.now() };
      }
      return { kind: "idle" };
    });
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [relativeTick, setRelativeTick] = useState(() => Date.now());

  // Refs for synchronous single-flight autosave & send/discard race prevention
  const composeKeyRef = useRef<string>(
    initialComposeKey?.trim() || generateClientDraftKey()
  );
  const draftIdRef = useRef<string | null>(initialDraftId);
  const revisionRef = useRef<number>(initialDraftRevision);
  const dirtyRef = useRef<boolean>(initialAutoFlush);
  const hasUserEditedRef = useRef<boolean>(initialAutoFlush);
  const sessionCancelledRef = useRef<boolean>(false);
  const saveInFlightRef = useRef<Promise<void> | null>(null);
  const pendingResaveRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);
  const localMirrorTimerRef = useRef<number | null>(null);
  const lastSavedSigRef = useRef<string>("");
  const sendingRef = useRef(false);
  const discardingRef = useRef(false);
  const idempotencyRef = useRef<{ sig: string; key: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const linkTriggerButtonRef = useRef<HTMLButtonElement | null>(null);
  const subjectInputRef = useRef<HTMLInputElement | null>(null);
  const uploadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const removedIdsRef = useRef<Set<string>>(new Set());
  const attachmentsRef = useRef<ComposeAttachmentItem[]>(attachments);
  attachmentsRef.current = attachments;
  const bodyHtmlRef = useRef<string>(safeInitialBodyHtml);
  const bodyTextRef = useRef<string>(
    typeof initialBodyText === "string"
      ? initialBodyText
      : stripHtmlToPlainText(safeInitialBodyHtml)
  );

  // Inline accessible link popover state (replaces window.prompt)
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [linkUrlError, setLinkUrlError] = useState<string | null>(null);

  // Discard confirmation dialog
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

  const isLocked =
    isSending || isDiscarding || isRedirecting || Boolean(deliveredRecovery);
  const hasUploadingAttachments = attachments.some(
    (a) => a.status === "uploading"
  );
  const hasFailedAttachments = attachments.some(
    (a) => a.status === "error" || a.status === "missing"
  );
  const hasAnyAttachments = attachments.length > 0;
  const isFromLocked =
    isLocked ||
    mailboxes.length <= 1 ||
    hasAnyAttachments ||
    Boolean(activeDraftId);

  const selectedMailbox =
    mailboxes.find((mb) => mb._id === mailboxId) ?? mailboxes[0] ?? null;
  const effectiveMailboxId = selectedMailbox?._id ?? "";
  const isDomainInactive = Boolean(
    selectedMailbox && !isDomainSendReady(selectedMailbox.domain)
  );
  const senderIndicatorState = selectedMailbox
    ? getComposeSenderIndicatorState({
        mailbox: selectedMailbox,
        hasManagedOutbound,
        isProLoading,
      })
    : null;
  const fromDescribedBy = [
    senderIndicatorState ? "compose-sender-indicator" : null,
    (hasAnyAttachments || Boolean(activeDraftId)) && mailboxes.length > 1
      ? "compose-from-locked-hint"
      : null,
  ]
    .filter((token): token is string => Boolean(token))
    .join(" ");
  const effectiveSingleMaxBytes = clampEffectiveSingleAttachmentMax(
    selectedMailbox?.domain.config?.maxAttachmentSize
  );

  // Keep latest field values in ref for single-flight async autosave / visibility flush
  const latestFieldsRef = useRef({
    mailboxId: effectiveMailboxId,
    to,
    cc,
    bcc,
    subject,
  });
  latestFieldsRef.current = {
    mailboxId: effectiveMailboxId,
    to,
    cc,
    bcc,
    subject,
  };

  const preSaveSlotKey = buildDraftSlotKey({
    mode: initialDraftMode,
    sourceMessageId: initialSourceMessageId,
  });

  const clearAllLocalSlots = useCallback(
    (targetMailboxId?: string) => {
      if (!currentUserId) return;
      const mbId = targetMailboxId || latestFieldsRef.current.mailboxId;
      if (!mbId) return;
      clearLocalDraftBackup(currentUserId, mbId, preSaveSlotKey);
      if (draftIdRef.current) {
        clearLocalDraftBackup(
          currentUserId,
          mbId,
          `id:${draftIdRef.current}`
        );
      }
      if (initialDraftId) {
        clearLocalDraftBackup(currentUserId, mbId, `id:${initialDraftId}`);
      }
    },
    [currentUserId, initialDraftId, preSaveSlotKey]
  );

  const writeLocalMirrorNow = useCallback(
    (isDirty: boolean) => {
      if (!currentUserId || sessionCancelledRef.current) return;
      const f = latestFieldsRef.current;
      if (!f.mailboxId) return;
      const readyAtts: DraftAttachmentItem[] = attachmentsRef.current
        .filter(
          (a): a is ComposeAttachmentItem & { storageId: string } =>
            (a.status === "ready" || a.status === "missing") &&
            Boolean(a.storageId)
        )
        .map((a) => ({
          storageId: a.storageId,
          filename: a.filename,
          contentType: a.contentType,
          size: a.size,
          ...(a.status === "missing" ? { missing: true } : {}),
        }));

      const normalizedHtml = normalizeDraftBodyHtml(bodyHtmlRef.current);
      const bodyText = bodyTextRef.current;

      if (
        !draftIdRef.current &&
        isDraftEffectivelyEmpty({
          to: f.to,
          cc: f.cc,
          subject: f.subject,
          bodyText,
          bodyHtml: normalizedHtml,
          attachments: readyAtts,
        })
      ) {
        clearAllLocalSlots(f.mailboxId);
        return;
      }

      const now = Date.now();
      const targetSlot = draftIdRef.current
        ? `id:${draftIdRef.current}`
        : preSaveSlotKey;

      saveLocalDraftBackup({
        userId: currentUserId,
        mailboxId: f.mailboxId,
        slotKey: targetSlot,
        composeKey: composeKeyRef.current,
        draftId: draftIdRef.current ?? undefined,
        mode: initialDraftMode,
        sourceMessageId: initialSourceMessageId,
        inReplyTo: initialInReplyTo,
        references: initialReferences,
        to: f.to,
        cc: f.cc,
        subject: f.subject,
        bodyHtml: normalizedHtml,
        bodyText,
        attachments: readyAtts,
        baseRevision: revisionRef.current,
        dirty: isDirty,
        updatedAt: now,
      });

      // Once promoted to a real draftId, clear the pre-save slot so /mail/drafts doesn't duplicate it
      if (draftIdRef.current && targetSlot !== preSaveSlotKey) {
        clearLocalDraftBackup(currentUserId, f.mailboxId, preSaveSlotKey);
      }
    },
    [
      clearAllLocalSlots,
      currentUserId,
      initialDraftMode,
      initialInReplyTo,
      initialReferences,
      initialSourceMessageId,
      preSaveSlotKey,
    ]
  );

  const scheduleLocalMirror = useCallback(() => {
    if (localMirrorTimerRef.current !== null || typeof window === "undefined") {
      return;
    }
    localMirrorTimerRef.current = window.setTimeout(() => {
      localMirrorTimerRef.current = null;
      writeLocalMirrorNow(dirtyRef.current);
    }, DRAFT_LOCAL_MIRROR_THROTTLE_MS);
  }, [writeLocalMirrorNow]);

  const executeServerSave = useCallback(
    async (options: { forceOverwrite?: boolean } = {}) => {
      if (
        !onSaveDraft ||
        sessionCancelledRef.current ||
        sendingRef.current ||
        discardingRef.current
      ) {
        return;
      }
      if (conflictDraftRef.current && !options.forceOverwrite) {
        return;
      }

      // Single-flight guard: coalesce overlapping saves cleanly
      if (saveInFlightRef.current) {
        pendingResaveRef.current = true;
        return;
      }

      const f = latestFieldsRef.current;
      if (!f.mailboxId) return;

      const normalizedHtml = normalizeDraftBodyHtml(bodyHtmlRef.current);
      const bodyText = bodyTextRef.current;
      const readyStorageIds = attachmentsRef.current
        .filter(
          (a): a is ComposeAttachmentItem & { storageId: string } =>
            a.status === "ready" && Boolean(a.storageId)
        )
        .map((a) => a.storageId);

      // Don't create a brand-new empty server draft
      if (
        !draftIdRef.current &&
        isDraftEffectivelyEmpty({
          to: f.to,
          cc: f.cc,
          subject: f.subject,
          bodyText,
          bodyHtml: normalizedHtml,
          attachments: readyStorageIds.map((storageId) => ({ storageId })),
        })
      ) {
        dirtyRef.current = false;
        setDraftVisualState({ kind: "idle" });
        return;
      }

      const sig = buildDraftContentSignature({
        mailboxId: f.mailboxId,
        to: f.to,
        cc: f.cc,
        subject: f.subject,
        bodyHtml: normalizedHtml,
        bodyText,
        attachmentStorageIds: readyStorageIds,
      });

      if (
        !options.forceOverwrite &&
        sig === lastSavedSigRef.current &&
        draftIdRef.current &&
        !dirtyRef.current
      ) {
        return;
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        dirtyRef.current = true;
        writeLocalMirrorNow(true);
        setDraftVisualState({ kind: "offline", savedAt: Date.now() });
        setStatusAnnouncement("Offline — draft saved locally.");
        return;
      }

      setDraftVisualState({ kind: "saving" });

      const run = (async () => {
        try {
          const result = await onSaveDraft({
            draftId: draftIdRef.current ?? undefined,
            mailboxId: f.mailboxId,
            composeKey: composeKeyRef.current,
            mode: initialDraftMode,
            sourceMessageId: initialSourceMessageId,
            inReplyTo: initialInReplyTo,
            references: initialReferences,
            to: f.to,
            cc: f.cc,
            subject: f.subject,
            bodyHtml: normalizedHtml,
            bodyText,
            attachmentStorageIds: readyStorageIds,
            expectedRevision:
              draftIdRef.current && revisionRef.current > 0
                ? revisionRef.current
                : undefined,
            forceOverwrite: options.forceOverwrite,
          });

          if (sessionCancelledRef.current) {
            return;
          }

          if (result.status === "deleted") {
            dirtyRef.current = false;
            clearAllLocalSlots(f.mailboxId);
            setDraftVisualState({ kind: "idle" });
            return;
          }

          if (result.status === "conflict") {
            const sanitizedServer: SanitizedRestoredDraft = {
              draftId: result.serverDraft._id,
              composeKey: result.serverDraft.composeKey,
              mode: result.serverDraft.mode,
              sourceMessageId: result.serverDraft.sourceMessageId,
              inReplyTo: result.serverDraft.inReplyTo,
              references: result.serverDraft.references,
              to: result.serverDraft.to,
              cc: result.serverDraft.cc,
              subject: result.serverDraft.subject,
              bodyHtml: sanitizeRestoredDraftHtml(result.serverDraft.bodyHtml),
              bodyText: result.serverDraft.bodyText,
              attachments: result.serverDraft.attachments,
              revision: result.serverDraft.revision,
              updatedAt: result.serverDraft.updatedAt,
            };
            revisionRef.current = result.revision;
            conflictDraftRef.current = sanitizedServer;
            setConflictDraft(sanitizedServer);
            setDraftVisualState({
              kind: "conflict",
              serverDraft: result.serverDraft,
            });
            setStatusAnnouncement(
              "This draft was updated on another device. Choose which version to keep."
            );
            return;
          }

          const isFirstAdoption = !draftIdRef.current;
          draftIdRef.current = result.draftId;
          revisionRef.current = result.revision;
          setActiveDraftId(result.draftId);
          conflictDraftRef.current = null;
          setConflictDraft(null);

          if (result.droppedStorageIds.length > 0) {
            const droppedSet = new Set(result.droppedStorageIds);
            setAttachments((prev) =>
              prev.map((a) =>
                a.storageId && droppedSet.has(a.storageId)
                  ? {
                      ...a,
                      status: "missing",
                      error:
                        "This attachment expired or is missing. Remove it and re-attach.",
                    }
                  : a
              )
            );
          }

          // Check whether fields changed again while RPC was in flight
          const postFields = latestFieldsRef.current;
          const postReadyIds = attachmentsRef.current
            .filter(
              (a): a is ComposeAttachmentItem & { storageId: string } =>
                a.status === "ready" && Boolean(a.storageId)
            )
            .map((a) => a.storageId);
          const postSig = buildDraftContentSignature({
            mailboxId: postFields.mailboxId,
            to: postFields.to,
            cc: postFields.cc,
            subject: postFields.subject,
            bodyHtml: normalizeDraftBodyHtml(bodyHtmlRef.current),
            bodyText: bodyTextRef.current,
            attachmentStorageIds: postReadyIds,
          });

          lastSavedSigRef.current = sig;
          const stillDirty = postSig !== sig;
          dirtyRef.current = stillDirty;
          if (!stillDirty) {
            // Clear dirty local backup once server has acknowledged latest content
            writeLocalMirrorNow(false);
            setDraftVisualState({ kind: "saved", savedAt: result.updatedAt });
            setStatusAnnouncement("Draft saved.");
          } else {
            pendingResaveRef.current = true;
          }

          if (isFirstAdoption) {
            onDraftAdopted?.(result.draftId);
          }
        } catch (err: unknown) {
          if (sessionCancelledRef.current) return;
          dirtyRef.current = true;
          writeLocalMirrorNow(true);
          if (isLikelyNetworkError(err)) {
            setDraftVisualState({ kind: "offline", savedAt: Date.now() });
            setStatusAnnouncement("Offline — draft saved locally.");
          } else {
            const msg = formatConvexError(
              err,
              "Could not save draft right now."
            );
            setDraftVisualState({ kind: "error", message: msg });
            setStatusAnnouncement(`Draft save failed: ${msg}`);
          }
        } finally {
          saveInFlightRef.current = null;
          if (
            pendingResaveRef.current &&
            !sessionCancelledRef.current &&
            !sendingRef.current &&
            !discardingRef.current
          ) {
            pendingResaveRef.current = false;
            void executeServerSave();
          }
        }
      })();

      saveInFlightRef.current = run;
      await run;
    },
    [
      clearAllLocalSlots,
      initialDraftMode,
      initialInReplyTo,
      initialReferences,
      initialSourceMessageId,
      onDraftAdopted,
      onSaveDraft,
      writeLocalMirrorNow,
    ]
  );

  const scheduleDebouncedAutosave = useCallback(
    (delayMs: number = DRAFT_AUTOSAVE_DEBOUNCE_MS) => {
      if (
        !onSaveDraft ||
        sessionCancelledRef.current ||
        sendingRef.current ||
        discardingRef.current
      ) {
        return;
      }

      hasUserEditedRef.current = true;
      dirtyRef.current = true;
      scheduleLocalMirror();

      if (conflictDraftRef.current) {
        // Pause debounced server autosaves while revision conflict is unresolved
        return;
      }

      if (debounceTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (!isOnline) {
        setDraftVisualState({ kind: "offline", savedAt: Date.now() });
        return;
      }

      setDraftVisualState((prev) =>
        prev.kind === "saving" ? prev : { kind: "saving" }
      );

      if (delayMs <= 0) {
        void executeServerSave();
        return;
      }

      if (typeof window !== "undefined") {
        debounceTimerRef.current = window.setTimeout(() => {
          debounceTimerRef.current = null;
          void executeServerSave();
        }, delayMs);
      }
    },
    [
      conflictDraft,
      executeServerSave,
      isOnline,
      onSaveDraft,
      scheduleLocalMirror,
    ]
  );

  // Listen for browser online/offline transitions and flush dirty drafts on reconnect
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOffline = () => {
      setIsOnline(false);
      if (dirtyRef.current || hasUserEditedRef.current) {
        writeLocalMirrorNow(true);
        setDraftVisualState({ kind: "offline", savedAt: Date.now() });
        setStatusAnnouncement("Offline — draft saved locally.");
      }
    };
    const handleOnline = () => {
      setIsOnline(true);
      if (
        dirtyRef.current &&
        !conflictDraftRef.current &&
        !sessionCancelledRef.current &&
        !sendingRef.current &&
        !discardingRef.current
      ) {
        void executeServerSave();
      }
    };
    const handleVisibilityOrPageHide = () => {
      if (
        document.visibilityState === "hidden" &&
        (dirtyRef.current || hasUserEditedRef.current) &&
        !sessionCancelledRef.current
      ) {
        writeLocalMirrorNow(dirtyRef.current);
      }
    };
    const handlePageHide = () => {
      if (
        (dirtyRef.current || hasUserEditedRef.current) &&
        !sessionCancelledRef.current
      ) {
        writeLocalMirrorNow(dirtyRef.current);
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityOrPageHide);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityOrPageHide
      );
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [executeServerSave, writeLocalMirrorNow]);

  // Subtle 30s refresh for "Saved Xm ago" relative timestamp (strictly outside aria-live)
  useEffect(() => {
    if (draftVisualState.kind !== "saved" || typeof window === "undefined") {
      return;
    }
    const id = window.setInterval(() => setRelativeTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [draftVisualState.kind]);

  // Flush restored dirty offline draft immediately on mount once online
  useEffect(() => {
    if (initialAutoFlush && !initialConflictDraft && isOnline && onSaveDraft) {
      void executeServerSave();
    }
    // Run once on mount for reconciled local offline backup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const prevInitialMailboxIdRef = useRef(initialMailboxId);

  // Sync sidebar mailbox switches into From <select> ONLY when no attachments and no saved draft
  useEffect(() => {
    if (isLocked || hasAnyAttachments || activeDraftId) return;
    if (initialMailboxId === prevInitialMailboxIdRef.current) return;
    prevInitialMailboxIdRef.current = initialMailboxId;
    if (
      initialMailboxId &&
      mailboxes.some((mb) => mb._id === initialMailboxId)
    ) {
      setMailboxId(initialMailboxId);
    }
  }, [initialMailboxId, isLocked, hasAnyAttachments, activeDraftId, mailboxes]);

  // Abort any in-flight uploads and clear timers on unmount (never deletes saved draft blobs)
  useEffect(() => {
    const controllers = uploadControllersRef.current;
    return () => {
      if (debounceTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(debounceTimerRef.current);
      }
      if (
        localMirrorTimerRef.current !== null &&
        typeof window !== "undefined"
      ) {
        window.clearTimeout(localMirrorTimerRef.current);
      }
      for (const ctrl of controllers.values()) {
        ctrl.abort();
      }
      controllers.clear();
    };
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      TiptapLink.configure({
        openOnClick: false,
        protocols: ["http", "https", "mailto"],
        isAllowedUri: (url, ctx) =>
          isSafeMailHref(url) && ctx.defaultValidate(url),
      }),
      Placeholder.configure({
        placeholder: "Write your message...",
      }),
    ],
    content: safeInitialBodyHtml,
    editable: !isLocked,
    onCreate: ({ editor: ed }) => {
      bodyHtmlRef.current = normalizeDraftBodyHtml(ed.getHTML());
      bodyTextRef.current = ed.getText();
    },
    onUpdate: ({ editor: ed }) => {
      bodyHtmlRef.current = normalizeDraftBodyHtml(ed.getHTML());
      bodyTextRef.current = ed.getText();
      scheduleDebouncedAutosave();
    },
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Message body",
        class: "tiptap-editor min-h-[220px] p-4 focus:outline-none",
      },
    },
  });

  useEffect(() => {
    editor?.setEditable(!isLocked);
  }, [editor, isLocked]);

  const startFileUpload = useCallback(
    (item: ComposeAttachmentItem, targetMailboxId: string) => {
      if (!item.file) return;
      const controller = new AbortController();
      uploadControllersRef.current.set(item.clientId, controller);
      setStatusAnnouncement(`Uploading ${item.filename}.`);

      void onUploadAttachment(targetMailboxId, item.file, controller.signal)
        .then((uploaded) => {
          uploadControllersRef.current.delete(item.clientId);
          // If removed/discarded mid-upload, immediately delete the newly created pending blob
          if (removedIdsRef.current.has(item.clientId)) {
            void onDeletePendingAttachment(uploaded.storageId).catch(() => {
              // ignore best-effort cleanup
            });
            return;
          }
          const nextAttachments = attachmentsRef.current.map((a) =>
            a.clientId === item.clientId
              ? {
                  ...a,
                  filename: uploaded.filename,
                  contentType: uploaded.contentType,
                  size: uploaded.size,
                  storageId: uploaded.storageId,
                  status: "ready" as const,
                  error: undefined,
                }
              : a
          );
          attachmentsRef.current = nextAttachments;
          setAttachments(nextAttachments);
          setStatusAnnouncement(`Uploaded ${uploaded.filename}.`);
          // Immediately promote ready upload to draft on server (0ms debounce)
          scheduleDebouncedAutosave(0);
        })
        .catch((err: unknown) => {
          uploadControllersRef.current.delete(item.clientId);
          if (
            controller.signal.aborted ||
            removedIdsRef.current.has(item.clientId)
          ) {
            return;
          }
          const message =
            err instanceof Error && err.message
              ? err.message
              : "Upload failed. Please retry or remove this file.";
          setAttachments((prev) =>
            prev.map((a) =>
              a.clientId === item.clientId
                ? { ...a, status: "error", error: message }
                : a
            )
          );
          setStatusAnnouncement(`Upload failed for ${item.filename}: ${message}`);
        });
    },
    [onDeletePendingAttachment, onUploadAttachment, scheduleDebouncedAutosave]
  );

  const handleAttachmentChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const incoming = Array.from(e.target.files || []);
      e.target.value = "";
      if (incoming.length === 0) return;

      if (!effectiveMailboxId || isDomainInactive) {
        setValidationError(
          "Select a mailbox on an active, DKIM-verified domain before attaching files."
        );
        return;
      }

      const existingFiles = attachmentsRef.current.map((a) => ({
        name: a.filename,
        size: a.size,
        type: a.contentType,
      }));
      const combined = [
        ...existingFiles,
        ...incoming.map((f) => ({ name: f.name, size: f.size, type: f.type })),
      ];
      const check = validateAttachmentFiles(combined, {
        maxSingleBytes: effectiveSingleMaxBytes,
      });
      if (!check.valid) {
        setValidationError(check.error);
        return;
      }

      setValidationError(null);
      const newItems: ComposeAttachmentItem[] = incoming.map((file) => ({
        clientId: nextAttachmentClientId(),
        file,
        filename: file.name.trim(),
        size: file.size,
        contentType: file.type || "",
        status: "uploading",
      }));

      setAttachments((prev) => [...prev, ...newItems]);
      for (const item of newItems) {
        startFileUpload(item, effectiveMailboxId);
      }
    },
    [
      effectiveMailboxId,
      effectiveSingleMaxBytes,
      isDomainInactive,
      startFileUpload,
    ]
  );

  const handleRetryAttachment = useCallback(
    (clientId: string) => {
      if (isLocked || !effectiveMailboxId || isDomainInactive) return;
      const target = attachmentsRef.current.find(
        (a) => a.clientId === clientId
      );
      if (!target || target.status !== "error" || !target.file) return;
      setAttachments((prev) =>
        prev.map((a) =>
          a.clientId === clientId
            ? { ...a, status: "uploading", error: undefined }
            : a
        )
      );
      startFileUpload(target, effectiveMailboxId);
    },
    [effectiveMailboxId, isDomainInactive, isLocked, startFileUpload]
  );

  const removeAttachment = useCallback(
    (clientId: string) => {
      if (isLocked) return;
      removedIdsRef.current.add(clientId);
      const ctrl = uploadControllersRef.current.get(clientId);
      if (ctrl) {
        ctrl.abort();
        uploadControllersRef.current.delete(clientId);
      }
      const target = attachmentsRef.current.find(
        (a) => a.clientId === clientId
      );
      const nextAttachments = attachmentsRef.current.filter(
        (a) => a.clientId !== clientId
      );
      attachmentsRef.current = nextAttachments;
      setAttachments(nextAttachments);
      setValidationError(null);
      if (target) {
        setStatusAnnouncement(`Removed attachment ${target.filename}.`);
        if (target.storageId && target.status !== "missing") {
          const storageIdToDelete = target.storageId;
          const runDeleteAndSync = async () => {
            // Serialize with any in-flight autosave so revisionRef never races on draftRevision bump
            if (saveInFlightRef.current) {
              await saveInFlightRef.current.catch(() => {});
            }
            const op = (async () => {
              try {
                const res = await onDeletePendingAttachment(storageIdToDelete);
                if (res && typeof res.draftRevision === "number") {
                  revisionRef.current = Math.max(
                    revisionRef.current,
                    res.draftRevision
                  );
                }
              } catch {
                // Best-effort cleanup; expired pending rows are also reclaimed by hourly cron
              }
            })();
            saveInFlightRef.current = op;
            try {
              await op;
            } finally {
              if (saveInFlightRef.current === op) {
                saveInFlightRef.current = null;
              }
            }
            if (
              !sessionCancelledRef.current &&
              draftIdRef.current &&
              (dirtyRef.current || pendingResaveRef.current)
            ) {
              pendingResaveRef.current = false;
              scheduleDebouncedAutosave(0);
            } else {
              writeLocalMirrorNow(dirtyRef.current);
            }
          };
          void runDeleteAndSync();
        } else if (draftIdRef.current) {
          scheduleDebouncedAutosave();
        }
      }
    },
    [
      isLocked,
      onDeletePendingAttachment,
      scheduleDebouncedAutosave,
      writeLocalMirrorNow,
    ]
  );

  const cleanupUnsavedPendingUploads = useCallback(() => {
    for (const item of attachmentsRef.current) {
      removedIdsRef.current.add(item.clientId);
      const ctrl = uploadControllersRef.current.get(item.clientId);
      if (ctrl) {
        ctrl.abort();
        uploadControllersRef.current.delete(item.clientId);
      }
      if (item.storageId && item.status !== "missing") {
        void onDeletePendingAttachment(item.storageId).catch(() => {
          // Best-effort cleanup
        });
      }
    }
  }, [onDeletePendingAttachment]);

  const handleKeepMyVersion = useCallback(() => {
    conflictDraftRef.current = null;
    setConflictDraft(null);
    void executeServerSave({ forceOverwrite: true });
    requestAnimationFrame(() => subjectInputRef.current?.focus());
  }, [executeServerSave]);

  const handleLoadLatest = useCallback(() => {
    const latest = conflictDraftRef.current;
    if (!latest) return;
    conflictDraftRef.current = null;
    setConflictDraft(null);
    const safeHtml = sanitizeRestoredDraftHtml(latest.bodyHtml);
    const nextAttachments: ComposeAttachmentItem[] = latest.attachments.map(
      (att) => ({
        clientId: nextAttachmentClientId(),
        filename: att.filename,
        size: att.size,
        contentType: att.contentType,
        storageId: att.storageId,
        status: att.missing ? "missing" : "ready",
        error: att.missing
          ? "This attachment expired or is missing. Remove it and re-attach."
          : undefined,
      })
    );
    // Sync refs synchronously BEFORE writeLocalMirrorNow so rejected local edits are never re-persisted
    latestFieldsRef.current = {
      ...latestFieldsRef.current,
      to: latest.to,
      cc: latest.cc,
      subject: latest.subject,
    };
    bodyHtmlRef.current = safeHtml;
    bodyTextRef.current = latest.bodyText;
    attachmentsRef.current = nextAttachments;

    setTo(latest.to);
    setCc(latest.cc);
    setShowCc(Boolean(latest.cc.trim()));
    setSubject(latest.subject);
    editor?.commands.setContent(safeHtml, false);
    setAttachments(nextAttachments);
    revisionRef.current = latest.revision;
    dirtyRef.current = false;
    lastSavedSigRef.current = buildDraftContentSignature({
      mailboxId: latestFieldsRef.current.mailboxId,
      to: latest.to,
      cc: latest.cc,
      subject: latest.subject,
      bodyHtml: safeHtml,
      bodyText: latest.bodyText,
      attachmentStorageIds: latest.attachments
        .filter((a) => !a.missing)
        .map((a) => a.storageId),
    });
    writeLocalMirrorNow(false);
    setDraftVisualState({ kind: "saved", savedAt: latest.updatedAt });
    setStatusAnnouncement("Loaded latest draft from server.");
    requestAnimationFrame(() => subjectInputRef.current?.focus());
  }, [editor, writeLocalMirrorNow]);

  const handleSend = useCallback(async () => {
    if (sendingRef.current || discardingRef.current || isRedirecting || deliveredRecovery) {
      return;
    }

    if (!effectiveMailboxId || !selectedMailbox) {
      setValidationError("Select a writable mailbox to send from.");
      return;
    }

    if (isDomainInactive) {
      setValidationError(
        "Verify your domain DNS records before sending email from this mailbox."
      );
      return;
    }

    if (hasUploadingAttachments) {
      setValidationError(
        "Wait for all attachments to finish uploading before sending."
      );
      return;
    }

    if (hasFailedAttachments) {
      setValidationError(
        "Retry or remove failed or missing attachments before sending your message."
      );
      return;
    }

    const bodyText = editor?.getText() ?? "";
    const bodyHtml = editor?.getHTML() ?? "";

    const readyAttachments: UploadedComposeAttachment[] = [];
    for (const item of attachments) {
      if (item.status !== "ready" || !item.storageId) {
        setValidationError(
          "One or more attachments are not ready. Please retry or remove them."
        );
        return;
      }
      readyAttachments.push({
        storageId: item.storageId,
        filename: item.filename,
        contentType: item.contentType,
        size: item.size,
      });
    }

    const check = validateComposeDraft({
      toRaw: to,
      ccRaw: cc,
      bccRaw: bcc,
      subject,
      bodyText,
      bodyHtml,
      attachments: readyAttachments.map((a) => ({
        name: a.filename,
        size: a.size,
        type: a.contentType,
      })),
    });

    if (!check.valid || !check.value) {
      setValidationError(check.error);
      return;
    }

    // Cancel pending debounced autosave and await any in-flight save (bounded <= 1.5s)
    // so `draftId` and attachment statuses are completely settled before enqueueing.
    if (debounceTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingResaveRef.current = false;

    sendingRef.current = true;
    setIsSending(true);
    setValidationError(null);

    try {
      if (saveInFlightRef.current) {
        await Promise.race([
          saveInFlightRef.current.catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);
      }

      // Compute payload-scoped idempotencyKey (reused on retry of unchanged send, rotated on edit)
      const sendSig = buildDraftContentSignature({
        mailboxId: effectiveMailboxId,
        to: check.value.to.join(","),
        cc: check.value.cc.join(","),
        bcc: check.value.bcc.join(","),
        subject: check.value.subject,
        bodyHtml: check.value.bodyHtml,
        bodyText: check.value.bodyText,
        attachmentStorageIds: readyAttachments.map((a) => a.storageId),
      });
      if (!idempotencyRef.current || idempotencyRef.current.sig !== sendSig) {
        idempotencyRef.current = {
          sig: sendSig,
          key: generateSendIdempotencyKey(),
        };
      }

      const succeeded = await onSend({
        mailboxId: effectiveMailboxId,
        domainId: selectedMailbox.domain._id,
        mailboxRole: selectedMailbox.role,
        to: check.value.to,
        cc: check.value.cc,
        bcc: check.value.bcc,
        subject: check.value.subject,
        bodyText: check.value.bodyText,
        bodyHtml: check.value.bodyHtml,
        attachments: readyAttachments,
        idempotencyKey: idempotencyRef.current.key,
        draftId: draftIdRef.current ?? undefined,
        composeKey: composeKeyRef.current,
        inReplyTo: initialInReplyTo,
        references: initialReferences,
      });

      if (succeeded !== false) {
        sessionCancelledRef.current = true;
        dirtyRef.current = false;
        clearAllLocalSlots(effectiveMailboxId);
      }
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  }, [
    isRedirecting,
    isDomainInactive,
    hasUploadingAttachments,
    hasFailedAttachments,
    deliveredRecovery,
    effectiveMailboxId,
    selectedMailbox,
    editor,
    to,
    cc,
    bcc,
    subject,
    attachments,
    initialInReplyTo,
    initialReferences,
    clearAllLocalSlots,
    onSend,
  ]);

  // Wire Cmd/Ctrl + Enter shortcut with full upload-in-flight and failed-upload guards
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        if (
          discardDialogOpen ||
          linkPopoverOpen ||
          isLocked ||
          isDomainInactive ||
          hasUploadingAttachments ||
          hasFailedAttachments
        ) {
          return;
        }
        event.preventDefault();
        void handleSend();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    discardDialogOpen,
    linkPopoverOpen,
    isLocked,
    isDomainInactive,
    hasUploadingAttachments,
    hasFailedAttachments,
    handleSend,
  ]);

  const hasUnsavedContent =
    Boolean(activeDraftId) ||
    Boolean(to.trim()) ||
    Boolean(cc.trim()) ||
    Boolean(bcc.trim()) ||
    Boolean(subject.trim()) ||
    Boolean(editor?.getText().trim()) ||
    attachments.length > 0;

  const handleCloseKeepDraft = useCallback(async () => {
    if (isSending || isDiscarding || isRedirecting) return;
    if (deliveredRecovery) {
      onDismissRecovery?.();
      return;
    }
    if (debounceTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (dirtyRef.current && isOnline && onSaveDraft && !conflictDraft) {
      await executeServerSave();
    } else if (dirtyRef.current) {
      writeLocalMirrorNow(true);
    }
    if (onClose) {
      onClose(Boolean(draftIdRef.current));
    } else {
      onDiscard();
    }
  }, [
    conflictDraft,
    deliveredRecovery,
    executeServerSave,
    isDiscarding,
    isOnline,
    isRedirecting,
    isSending,
    onClose,
    onDiscard,
    onDismissRecovery,
    onSaveDraft,
    writeLocalMirrorNow,
  ]);

  const handleRequestDiscard = useCallback(() => {
    if (isSending || isDiscarding || isRedirecting) return;
    if (deliveredRecovery) {
      onDismissRecovery?.();
      return;
    }
    if (hasUnsavedContent) {
      setDiscardError(null);
      setDiscardDialogOpen(true);
    } else {
      sessionCancelledRef.current = true;
      clearAllLocalSlots();
      onDiscard();
    }
  }, [
    isSending,
    isDiscarding,
    isRedirecting,
    deliveredRecovery,
    onDismissRecovery,
    hasUnsavedContent,
    clearAllLocalSlots,
    onDiscard,
  ]);

  const handleConfirmDiscard = useCallback(async () => {
    if (discardingRef.current) return;
    discardingRef.current = true;
    setIsDiscarding(true);
    setDiscardError(null);

    // Stop any pending debounce immediately
    if (debounceTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingResaveRef.current = false;

    try {
      if (saveInFlightRef.current) {
        await Promise.race([
          saveInFlightRef.current.catch(() => {}),
          new Promise<void>((resolve) => setTimeout(resolve, 1500)),
        ]);
      }

      if (onDiscardDraft && effectiveMailboxId) {
        await onDiscardDraft({
          draftId: draftIdRef.current ?? undefined,
          mailboxId: effectiveMailboxId,
          composeKey: composeKeyRef.current,
        });
      }

      sessionCancelledRef.current = true;
      dirtyRef.current = false;
      cleanupUnsavedPendingUploads();
      clearAllLocalSlots(effectiveMailboxId);
      setDiscardDialogOpen(false);
      onDiscard();
    } catch (err: unknown) {
      setDiscardError(
        formatConvexError(
          err,
          "Could not discard this draft right now. Please try again."
        )
      );
    } finally {
      discardingRef.current = false;
      setIsDiscarding(false);
    }
  }, [
    cleanupUnsavedPendingUploads,
    clearAllLocalSlots,
    effectiveMailboxId,
    onDiscard,
    onDiscardDraft,
  ]);

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const safeUrl = toSafeMailHref(linkUrlInput);
    if (!safeUrl) {
      setLinkUrlError("Enter a valid https://, http://, or mailto: URL.");
      return;
    }
    editor?.chain().focus().setLink({ href: safeUrl }).run();
    setLinkUrlInput("");
    setLinkUrlError(null);
    setLinkPopoverOpen(false);
  };

  const activeError: ComposeErrorBanner | null = validationError
    ? { message: validationError }
    : submitError;
  const activeErrorActionUrl =
    activeError?.actionUrl ?? activeError?.upgradeUrl;
  const activeErrorActionLabel =
    activeError?.actionLabel ??
    (activeError?.upgradeUrl ? "Upgrade to Pro" : "Review");

  const maxSingleMb = (effectiveSingleMaxBytes / (1024 * 1024)).toFixed(
    effectiveSingleMaxBytes % (1024 * 1024) === 0 ? 0 : 1
  );

  return (
    <div className="flex flex-col h-full bg-background">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b shrink-0">
        <h1 className="font-semibold text-base">{modeTitle}</h1>
        <DraftStatusIndicator
          state={draftVisualState}
          onRetrySave={() => void executeServerSave()}
          disabled={isLocked}
          nowMs={relativeTick}
        />
        <div className="flex-1" />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={isSending || isDiscarding || isRedirecting}
              aria-label="Close and keep draft"
              onClick={() => void handleCloseKeepDraft()}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Close &amp; keep draft</TooltipContent>
        </Tooltip>
      </div>

      {/* Multi-device conflict banner */}
      {conflictDraft && !deliveredRecovery && (
        <DraftConflictBanner
          onKeepMine={handleKeepMyVersion}
          onLoadLatest={handleLoadLatest}
          disabled={isLocked}
        />
      )}

      {/* Frozen Recovery Banner (if legacy direct /api/send delivered 200 but recordSentMessage failed) */}
      {deliveredRecovery && (
        <div
          role="alert"
          data-testid="compose-delivered-recovery"
          className="mx-4 mt-3 rounded-lg border border-amber-500/50 bg-amber-950/20 p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500"
              aria-hidden="true"
            />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                Email delivered — failed to save copy in Sent
              </p>
              <p className="text-muted-foreground">
                Your message &ldquo;{deliveredRecovery.subject}&rdquo; to{" "}
                {deliveredRecovery.recipientSummary} was delivered by the relay,
                but saving it to your Sent folder failed:{" "}
                {deliveredRecovery.errorMessage}
              </p>
              <p className="text-xs text-muted-foreground">
                Retrying below saves the exact sent copy without sending the
                email a second time.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isRetryingSave || isRedirecting}
              onClick={() => void onRetrySaveToSent?.()}
            >
              {isRetryingSave || isRedirecting ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Saving to Sent…
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                  Retry Save to Sent
                </>
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isRetryingSave || isRedirecting}
              onClick={() => onDismissRecovery?.()}
            >
              Dismiss &amp; Start New Message
            </Button>
          </div>
        </div>
      )}

      {/* Active error banner */}
      {activeError && !deliveredRecovery && (
        <div
          role="alert"
          data-testid="compose-error-banner"
          className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span className="break-words">{activeError.message}</span>
          </div>
          {activeErrorActionUrl &&
            activeErrorActionUrl.startsWith("/") &&
            !activeErrorActionUrl.startsWith("//") && (
              <Button asChild size="sm" variant="default" className="shrink-0">
                <Link href={activeErrorActionUrl}>{activeErrorActionLabel}</Link>
              </Button>
            )}
        </div>
      )}

      {/* Inactive domain DNS verification notice keyed to active From mailbox */}
      {isDomainInactive && selectedMailbox && !deliveredRecovery && (
        <div
          role="alert"
          data-testid="compose-domain-inactive-banner"
          className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-sm text-amber-200"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>
              {(() => {
                const status = getEffectiveDomainStatus(selectedMailbox.domain);
                if (status === "suspended") {
                  return `${selectedMailbox.domain.name} is suspended and cannot send email.`;
                }
                if (selectedMailbox.domain.dkimStatus === "generating") {
                  return `Generating the 2048-bit RSA DKIM key for ${selectedMailbox.domain.name}. Wait a moment and verify DNS before sending.`;
                }
                if (status === "verifying") {
                  return `Live DNS verification is currently running for ${selectedMailbox.domain.name}. Outbound sending unlocks as soon as verification passes.`;
                }
                if (status === "failed") {
                  return selectedMailbox.role === "owner"
                    ? `DNS or DKIM verification failed for ${selectedMailbox.domain.name}. Fix your DNS records in Domain Settings before sending.`
                    : `DNS or DKIM verification failed for ${selectedMailbox.domain.name}. Ask the domain owner to re-verify DNS before sending.`;
                }
                return selectedMailbox.role === "owner"
                  ? `Verify MX, SPF, and DKIM DNS records for ${selectedMailbox.domain.name} before sending from this mailbox.`
                  : `${selectedMailbox.domain.name} is pending DNS/DKIM verification. Ask the domain owner to verify DNS before sending.`;
              })()}
            </span>
          </div>
          {selectedMailbox.role === "owner" &&
            selectedMailbox.domain.status !== "suspended" && (() => {
              const status = getEffectiveDomainStatus(selectedMailbox.domain);
              const useWizard =
                selectedMailbox.domain.status === "pending" &&
                status === "pending";
              return (
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="shrink-0 border-amber-400/50 text-amber-100 hover:bg-amber-900/40"
                >
                  <Link
                    href={
                      useWizard
                        ? `/dashboard/domains/new?domainId=${encodeURIComponent(selectedMailbox.domain._id)}`
                        : `/dashboard/settings?domainId=${encodeURIComponent(selectedMailbox.domain._id)}#dns-dkim`
                    }
                  >
                    {useWizard ? "Complete DNS Setup" : "Manage DNS & DKIM"}
                  </Link>
                </Button>
              );
            })()}
        </div>
      )}

      {/* Envelope fields */}
      <div className="border-b shrink-0">
        {/* From / Reply-To Mailbox */}
        <div className="px-4 py-2 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="compose-from"
              className="text-sm text-muted-foreground w-14 shrink-0"
            >
              From
            </label>
            <select
              id="compose-from"
              value={effectiveMailboxId}
              disabled={isFromLocked}
              aria-describedby={fromDescribedBy || undefined}
              onChange={(e) => {
                const nextId = e.target.value;
                setMailboxId(nextId);
                if (validationError) setValidationError(null);
                const nextMb = mailboxes.find((mb) => mb._id === nextId);
                if (nextMb) {
                  const nextState = getComposeSenderIndicatorState({
                    mailbox: nextMb,
                    hasManagedOutbound,
                    isProLoading,
                  });
                  if (nextState.kind === "custom") {
                    setStatusAnnouncement(
                      `Sender updated: sends from verified custom domain ${nextState.fromAddress}.`
                    );
                  } else if (nextState.kind === "fallback") {
                    setStatusAnnouncement(
                      `Sender updated: sends from fallback ${nextState.fromAddress} with Reply-To ${nextState.replyTo}.`
                    );
                  } else if (nextState.kind === "blocked") {
                    setStatusAnnouncement(
                      `Sender updated: ${nextState.label}. ${nextState.detail}`
                    );
                  }
                }
              }}
              className="flex h-8 min-w-[12rem] flex-1 sm:flex-none rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-75"
            >
              {mailboxes.map((mb) => {
                const ready = isDomainSendReady(mb.domain);
                const suffix = ready
                  ? ""
                  : ` (${getDomainStatusMeta(getEffectiveDomainStatus(mb.domain)).label})`;
                return (
                  <option key={mb._id} value={mb._id}>
                    {getMailboxEmailAddress(mb)}
                    {suffix}
                  </option>
                );
              })}
            </select>
            {(hasAnyAttachments || Boolean(activeDraftId)) &&
              mailboxes.length > 1 && (
                <span
                  id="compose-from-locked-hint"
                  className="text-xs text-muted-foreground"
                >
                  {activeDraftId
                    ? "(Sender mailbox is locked once draft is saved)"
                    : "(Remove attachments to switch sender mailbox)"}
                </span>
              )}
          </div>
          {senderIndicatorState && (
            <div className="sm:pl-16 min-w-0">
              <ComposeSenderIndicator
                id="compose-sender-indicator"
                state={senderIndicatorState}
              />
            </div>
          )}
        </div>

        {/* To */}
        <div className="flex items-center px-4 py-2 gap-2 border-t focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
          <label
            htmlFor="compose-to"
            className="text-sm text-muted-foreground w-14 shrink-0"
          >
            To
          </label>
          <Input
            id="compose-to"
            type="text"
            inputMode="email"
            autoComplete="off"
            placeholder="recipient@example.com, second@example.com"
            value={to}
            disabled={isLocked}
            onChange={(e) => {
              setTo(e.target.value);
              if (validationError) setValidationError(null);
              scheduleDebouncedAutosave();
            }}
            className="border-0 shadow-none focus-visible:ring-0 px-0 h-auto py-1"
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isLocked}
                className="text-xs text-muted-foreground shrink-0"
              >
                Cc/Bcc
                <ChevronDown className="ml-1 h-3 w-3" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setShowCc((v) => !v)}>
                {showCc ? "Hide" : "Show"} Cc
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setShowBcc((v) => !v)}>
                {showBcc ? "Hide" : "Show"} Bcc
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {showCc && (
          <div className="flex items-center px-4 py-2 gap-2 border-t focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
            <label
              htmlFor="compose-cc"
              className="text-sm text-muted-foreground w-14 shrink-0"
            >
              Cc
            </label>
            <Input
              id="compose-cc"
              type="text"
              inputMode="email"
              autoComplete="off"
              placeholder="cc@example.com"
              value={cc}
              disabled={isLocked}
              onChange={(e) => {
                setCc(e.target.value);
                if (validationError) setValidationError(null);
                scheduleDebouncedAutosave();
              }}
              className="border-0 shadow-none focus-visible:ring-0 px-0 h-auto py-1"
            />
          </div>
        )}

        {showBcc && (
          <div className="border-t px-4 py-2 space-y-1 focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
            <div className="flex items-center gap-2">
              <label
                htmlFor="compose-bcc"
                className="text-sm text-muted-foreground w-14 shrink-0"
              >
                Bcc
              </label>
              <Input
                id="compose-bcc"
                type="text"
                inputMode="email"
                autoComplete="off"
                placeholder="bcc@example.com"
                value={bcc}
                disabled={isLocked}
                aria-describedby="compose-bcc-draft-hint"
                onChange={(e) => {
                  setBcc(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                className="border-0 shadow-none focus-visible:ring-0 px-0 h-auto py-1"
              />
            </div>
            <p
              id="compose-bcc-draft-hint"
              className="pl-16 text-[11px] text-muted-foreground"
            >
              For recipient privacy, Bcc addresses are not saved in drafts.
            </p>
          </div>
        )}

        <div className="flex items-center px-4 py-2 gap-2 border-t focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
          <label
            htmlFor="compose-subject"
            className="text-sm text-muted-foreground w-14 shrink-0"
          >
            Subject
          </label>
          <Input
            ref={subjectInputRef}
            id="compose-subject"
            type="text"
            placeholder="Subject"
            value={subject}
            disabled={isLocked}
            onChange={(e) => {
              setSubject(e.target.value);
              if (validationError) setValidationError(null);
              scheduleDebouncedAutosave();
            }}
            className="border-0 shadow-none focus-visible:ring-0 px-0 h-auto py-1"
          />
        </div>
      </div>

      {/* Editor toolbar */}
      <div className="flex flex-wrap items-center gap-1 px-4 py-2 border-b shrink-0">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={editor?.isActive("bold") ? "secondary" : "ghost"}
              size="icon"
              className="h-8 w-8"
              disabled={isLocked}
              aria-label="Bold"
              aria-pressed={Boolean(editor?.isActive("bold"))}
              onClick={() => editor?.chain().focus().toggleBold().run()}
            >
              <Bold className="h-4 w-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Bold</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={editor?.isActive("italic") ? "secondary" : "ghost"}
              size="icon"
              className="h-8 w-8"
              disabled={isLocked}
              aria-label="Italic"
              aria-pressed={Boolean(editor?.isActive("italic"))}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            >
              <Italic className="h-4 w-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Italic</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="h-5 mx-1" />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={editor?.isActive("bulletList") ? "secondary" : "ghost"}
              size="icon"
              className="h-8 w-8"
              disabled={isLocked}
              aria-label="Bullet list"
              aria-pressed={Boolean(editor?.isActive("bulletList"))}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <List className="h-4 w-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Bullet list</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={editor?.isActive("orderedList") ? "secondary" : "ghost"}
              size="icon"
              className="h-8 w-8"
              disabled={isLocked}
              aria-label="Numbered list"
              aria-pressed={Boolean(editor?.isActive("orderedList"))}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered className="h-4 w-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Numbered list</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="h-5 mx-1" />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              ref={linkTriggerButtonRef}
              type="button"
              variant={
                linkPopoverOpen || editor?.isActive("link")
                  ? "secondary"
                  : "ghost"
              }
              size="icon"
              className="h-8 w-8"
              disabled={isLocked}
              aria-label="Insert link"
              aria-expanded={linkPopoverOpen}
              onClick={() => {
                setLinkUrlError(null);
                setLinkUrlInput(
                  (editor?.getAttributes("link").href as string | undefined) ??
                    ""
                );
                setLinkPopoverOpen((v) => !v);
              }}
            >
              <LinkIcon className="h-4 w-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Insert link</TooltipContent>
        </Tooltip>

        <div className="flex-1" />

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ALLOWED_ATTACHMENT_ACCEPT}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
          onChange={handleAttachmentChange}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-xs text-muted-foreground"
              disabled={isLocked || isDomainInactive}
              aria-label={`Attach files (up to 10 files, ${maxSingleMb} MB per file, 10 MB total)`}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">
                Attach ({maxSingleMb} MB/file, 10 MB total)
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Attach files (up to 10 files, {maxSingleMb} MB per file, 10 MB total)
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Inline accessible link editor */}
      {linkPopoverOpen && !isLocked && (
        <form
          onSubmit={handleApplyLink}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setLinkPopoverOpen(false);
              setLinkUrlError(null);
              requestAnimationFrame(() =>
                linkTriggerButtonRef.current?.focus()
              );
            }
          }}
          noValidate
          className="flex flex-wrap items-center gap-2 border-b bg-muted/30 px-4 py-2"
        >
          <label htmlFor="compose-link-url" className="text-xs font-medium">
            Link URL
          </label>
          <Input
            id="compose-link-url"
            type="text"
            inputMode="url"
            placeholder="https://example.com"
            value={linkUrlInput}
            onChange={(e) => {
              setLinkUrlInput(e.target.value);
              if (linkUrlError) setLinkUrlError(null);
            }}
            className="h-8 flex-1 min-w-[12rem] text-sm"
            autoFocus
          />
          <Button type="submit" size="sm" className="h-8">
            Apply
          </Button>
          {editor?.isActive("link") && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8"
              onClick={() => {
                editor.chain().focus().unsetLink().run();
                setLinkPopoverOpen(false);
              }}
            >
              Remove
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8"
            onClick={() => {
              setLinkPopoverOpen(false);
              setLinkUrlError(null);
              requestAnimationFrame(() =>
                linkTriggerButtonRef.current?.focus()
              );
            }}
          >
            Cancel
          </Button>
          {linkUrlError && (
            <p role="alert" className="w-full text-xs text-destructive">
              {linkUrlError}
            </p>
          )}
        </form>
      )}

      {/* Editor body */}
      <div className="flex-1 overflow-auto focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
        <EditorContent editor={editor} />
      </div>

      {/* Uploaded / Restored / Missing Attachments list */}
      {attachments.length > 0 && (
        <div className="border-t p-3 shrink-0 space-y-2">
          <div className="flex flex-wrap gap-2">
            {attachments.map((item) => (
              <div
                key={item.clientId}
                data-testid={`compose-attachment-${item.status}`}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm border ${
                  item.status === "error" || item.status === "missing"
                    ? "bg-destructive/10 border-destructive/40 text-destructive"
                    : "bg-muted border-border"
                }`}
              >
                {item.status === "uploading" ? (
                  <Loader2
                    className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : item.status === "ready" ? (
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0 text-emerald-500"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className="h-3.5 w-3.5 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate max-w-[160px]">{item.filename}</span>
                <span className="text-xs text-muted-foreground shrink-0">
                  {item.status === "uploading"
                    ? "Uploading…"
                    : item.status === "missing"
                      ? "Missing — re-attach"
                      : `(${formatFileSize(item.size)})`}
                </span>
                {item.status === "error" && item.file && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isLocked}
                    className="h-6 px-1.5 text-xs"
                    onClick={() => handleRetryAttachment(item.clientId)}
                  >
                    Retry
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isLocked}
                  aria-label={`Remove attachment ${item.filename}`}
                  className="h-6 w-6 shrink-0"
                  onClick={() => removeAttachment(item.clientId)}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
          {attachments.some(
            (a) => (a.status === "error" || a.status === "missing") && a.error
          ) && (
            <div role="alert" className="text-xs text-destructive space-y-0.5">
              {attachments
                .filter(
                  (a) =>
                    (a.status === "error" || a.status === "missing") && a.error
                )
                .map((a) => (
                  <p key={a.clientId}>
                    {a.filename}: {a.error}
                  </p>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t shrink-0">
        <Button
          type="button"
          onClick={() => void handleSend()}
          disabled={
            !to.trim() ||
            isLocked ||
            isDomainInactive ||
            hasUploadingAttachments ||
            hasFailedAttachments
          }
        >
          {isSending || isRedirecting ? (
            <>
              <Loader2
                className="mr-2 h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              {isRedirecting ? "Opening Sent…" : "Sending…"}
            </>
          ) : hasUploadingAttachments ? (
            <>
              <Loader2
                className="mr-2 h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              Uploading…
            </>
          ) : (
            <>
              <Send className="mr-2 h-4 w-4" aria-hidden="true" />
              Send
            </>
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={isSending || isDiscarding || isRedirecting}
          onClick={handleRequestDiscard}
        >
          <Trash className="mr-2 h-4 w-4" aria-hidden="true" />
          Discard
        </Button>
        <div className="flex-1" />
        <span className="hidden sm:inline text-xs text-muted-foreground font-mono">
          ⌘/Ctrl + Enter to send
        </span>
      </div>

      {/* Hardened Async Discard Confirmation Dialog */}
      <Dialog
        open={discardDialogOpen}
        onOpenChange={(open) => {
          if (!open && !isDiscarding) {
            setDiscardDialogOpen(false);
            setDiscardError(null);
          }
        }}
      >
        <DialogContent disableClose={isDiscarding}>
          <DialogHeader>
            <DialogTitle>Discard this draft?</DialogTitle>
            <DialogDescription>
              Your saved draft and any uploaded attachments will be permanently
              removed.
            </DialogDescription>
          </DialogHeader>

          {discardError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {discardError}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDiscarding}
              onClick={() => {
                setDiscardDialogOpen(false);
                setDiscardError(null);
              }}
            >
              Keep editing
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDiscarding}
              onClick={() => void handleConfirmDiscard()}
            >
              {isDiscarding ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Discarding…
                </>
              ) : (
                "Discard Draft"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
