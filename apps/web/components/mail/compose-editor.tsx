/**
 * Accessible email compose editor built on TipTap (`immediatelyRender: false`).
 * - Configures `@tiptap/extension-link` with strict `http:`/`https:`/`mailto:` protocol
 *   allowlist (`isAllowedUri`) and an accessible inline link popover (zero `window.prompt`).
 * - Direct Convex File Storage uploads per attachment (up to 10 files, 5 MB/file, 10 MB total)
 *   with stable `clientId` keys, `AbortController`, `uploading|ready|error` states, Retry/Remove,
 *   24px+ remove target, `From` mailbox lock while files are attached, polite live announcements,
 *   Send & `Cmd/Ctrl+Enter` locks while uploads are in flight or failed, and discard cleanup.
 * - Generalized `ComposeErrorBanner` supporting Pro upgrade and HTTP 422 suppressed-recipient CTAs.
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
import type { AccessibleMailboxItem } from "@/lib/convex-api";
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  clampEffectiveSingleAttachmentMax,
} from "@/lib/attachments";
import {
  getDomainStatusMeta,
  getEffectiveDomainStatus,
  isDomainSendReady,
} from "@/lib/domains";
import {
  getMailboxEmailAddress,
  isSafeMailHref,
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
  file: File;
  filename: string;
  size: number;
  contentType: string;
  status: "uploading" | "ready" | "error";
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

export interface ComposeEditorProps {
  modeTitle?: string;
  mailboxes: readonly AccessibleMailboxItem[];
  initialMailboxId: string;
  initialTo?: string;
  initialCc?: string;
  initialSubject?: string;
  initialBodyHtml?: string;
  submitError?: ComposeErrorBanner | null;
  deliveredRecovery?: DeliveredRecoveryState | null;
  isRetryingSave?: boolean;
  isRedirecting?: boolean;
  onUploadAttachment: (
    mailboxId: string,
    file: File,
    signal: AbortSignal
  ) => Promise<UploadedComposeAttachment>;
  onDeletePendingAttachment: (storageId: string) => Promise<void>;
  onRetrySaveToSent?: () => Promise<void>;
  onDismissRecovery?: () => void;
  onSend: (data: ComposeSubmitPayload) => Promise<void>;
  onDiscard: () => void;
}

let attachmentIdSeq = 0;
function nextAttachmentClientId(): string {
  attachmentIdSeq += 1;
  return `att_${Date.now()}_${attachmentIdSeq}`;
}

export function ComposeEditor({
  modeTitle = "New Message",
  mailboxes,
  initialMailboxId,
  initialTo = "",
  initialCc = "",
  initialSubject = "",
  initialBodyHtml = "",
  submitError = null,
  deliveredRecovery = null,
  isRetryingSave = false,
  isRedirecting = false,
  onUploadAttachment,
  onDeletePendingAttachment,
  onRetrySaveToSent,
  onDismissRecovery,
  onSend,
  onDiscard,
}: ComposeEditorProps) {
  const [mailboxId, setMailboxId] = useState(
    initialMailboxId || mailboxes[0]?._id || ""
  );
  const [to, setTo] = useState(initialTo);
  const [cc, setCc] = useState(initialCc);
  const [bcc, setBcc] = useState("");
  const [subject, setSubject] = useState(initialSubject);
  const [showCc, setShowCc] = useState(Boolean(initialCc.trim()));
  const [showBcc, setShowBcc] = useState(false);
  const [attachments, setAttachments] = useState<ComposeAttachmentItem[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const [isSending, setIsSending] = useState(false);
  const sendingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const linkTriggerButtonRef = useRef<HTMLButtonElement | null>(null);
  const uploadControllersRef = useRef<Map<string, AbortController>>(new Map());
  const removedIdsRef = useRef<Set<string>>(new Set());
  const attachmentsRef = useRef<ComposeAttachmentItem[]>([]);
  attachmentsRef.current = attachments;

  // Inline accessible link popover state (replaces window.prompt)
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [linkUrlError, setLinkUrlError] = useState<string | null>(null);

  // Discard confirmation dialog
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

  const isLocked = isSending || isRedirecting || Boolean(deliveredRecovery);
  const hasUploadingAttachments = attachments.some(
    (a) => a.status === "uploading"
  );
  const hasFailedAttachments = attachments.some((a) => a.status === "error");
  const hasAnyAttachments = attachments.length > 0;

  const selectedMailbox =
    mailboxes.find((mb) => mb._id === mailboxId) ?? mailboxes[0] ?? null;
  const effectiveMailboxId = selectedMailbox?._id ?? "";
  const isDomainInactive = Boolean(
    selectedMailbox && !isDomainSendReady(selectedMailbox.domain)
  );
  const effectiveSingleMaxBytes = clampEffectiveSingleAttachmentMax(
    selectedMailbox?.domain.config?.maxAttachmentSize
  );

  const prevInitialMailboxIdRef = useRef(initialMailboxId);

  // Sync sidebar mailbox switches into From <select> ONLY when initialMailboxId changes
  // and no attachments are bound to the current mailbox
  useEffect(() => {
    if (isLocked || hasAnyAttachments) return;
    if (initialMailboxId === prevInitialMailboxIdRef.current) return;
    prevInitialMailboxIdRef.current = initialMailboxId;
    if (
      initialMailboxId &&
      mailboxes.some((mb) => mb._id === initialMailboxId)
    ) {
      setMailboxId(initialMailboxId);
    }
  }, [initialMailboxId, isLocked, hasAnyAttachments, mailboxes]);

  // Abort any in-flight uploads on unmount
  useEffect(() => {
    const controllers = uploadControllersRef.current;
    return () => {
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
    content: initialBodyHtml,
    editable: !isLocked,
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
          setAttachments((prev) =>
            prev.map((a) =>
              a.clientId === item.clientId
                ? {
                    ...a,
                    filename: uploaded.filename,
                    contentType: uploaded.contentType,
                    size: uploaded.size,
                    storageId: uploaded.storageId,
                    status: "ready",
                    error: undefined,
                  }
                : a
            )
          );
          setStatusAnnouncement(`Uploaded ${uploaded.filename}.`);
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
    [onDeletePendingAttachment, onUploadAttachment]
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
      if (!target || target.status !== "error") return;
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
      setAttachments((prev) => prev.filter((a) => a.clientId !== clientId));
      setValidationError(null);
      if (target) {
        setStatusAnnouncement(`Removed attachment ${target.filename}.`);
        if (target.storageId) {
          void onDeletePendingAttachment(target.storageId).catch(() => {
            // Best-effort cleanup; expired pending rows are also reclaimed by hourly cron
          });
        }
      }
    },
    [isLocked, onDeletePendingAttachment]
  );

  const cleanupAllPendingAttachments = useCallback(() => {
    for (const item of attachmentsRef.current) {
      removedIdsRef.current.add(item.clientId);
      const ctrl = uploadControllersRef.current.get(item.clientId);
      if (ctrl) {
        ctrl.abort();
        uploadControllersRef.current.delete(item.clientId);
      }
      if (item.storageId) {
        void onDeletePendingAttachment(item.storageId).catch(() => {
          // Best-effort cleanup
        });
      }
    }
  }, [onDeletePendingAttachment]);

  const handleSend = useCallback(async () => {
    if (sendingRef.current || isRedirecting || deliveredRecovery) return;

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
        "Retry or remove failed attachments before sending your message."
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

    sendingRef.current = true;
    setIsSending(true);
    setValidationError(null);
    try {
      await onSend({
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
      });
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
    Boolean(to.trim()) ||
    Boolean(cc.trim()) ||
    Boolean(bcc.trim()) ||
    Boolean(subject.trim()) ||
    Boolean(editor?.getText().trim()) ||
    attachments.length > 0;

  const handleRequestDiscard = useCallback(() => {
    if (isSending || isRedirecting) return;
    if (deliveredRecovery) {
      onDismissRecovery?.();
      return;
    }
    if (hasUnsavedContent) {
      setDiscardDialogOpen(true);
    } else {
      onDiscard();
    }
  }, [
    isSending,
    isRedirecting,
    deliveredRecovery,
    onDismissRecovery,
    hasUnsavedContent,
    onDiscard,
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
        <div className="flex-1" />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={isSending || isRedirecting}
              aria-label="Discard draft"
              onClick={handleRequestDiscard}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Discard</TooltipContent>
        </Tooltip>
      </div>

      {/* Frozen Recovery Banner (if /api/send delivered 200 but recordSentMessage failed) */}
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
        <div className="flex flex-wrap items-center px-4 py-2 gap-2">
          <label
            htmlFor="compose-from"
            className="text-sm text-muted-foreground w-14 shrink-0"
          >
            From
          </label>
          <select
            id="compose-from"
            value={effectiveMailboxId}
            disabled={isLocked || mailboxes.length <= 1 || hasAnyAttachments}
            aria-describedby={
              hasAnyAttachments && mailboxes.length > 1
                ? "compose-from-locked-hint"
                : undefined
            }
            onChange={(e) => {
              setMailboxId(e.target.value);
              if (validationError) setValidationError(null);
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
          {selectedMailbox && (
            <span className="text-xs text-muted-foreground">
              Delivered via HustleMail managed relay · Reply-To:{" "}
              {getMailboxEmailAddress(selectedMailbox)}
            </span>
          )}
          {hasAnyAttachments && mailboxes.length > 1 && (
            <span
              id="compose-from-locked-hint"
              className="text-xs text-muted-foreground"
            >
              (Remove attachments to switch sender mailbox)
            </span>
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
              }}
              className="border-0 shadow-none focus-visible:ring-0 px-0 h-auto py-1"
            />
          </div>
        )}

        {showBcc && (
          <div className="flex items-center px-4 py-2 gap-2 border-t focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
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
              onChange={(e) => {
                setBcc(e.target.value);
                if (validationError) setValidationError(null);
              }}
              className="border-0 shadow-none focus-visible:ring-0 px-0 h-auto py-1"
            />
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
            id="compose-subject"
            type="text"
            placeholder="Subject"
            value={subject}
            disabled={isLocked}
            onChange={(e) => {
              setSubject(e.target.value);
              if (validationError) setValidationError(null);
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

      {/* Uploaded / Uploading Attachments list */}
      {attachments.length > 0 && (
        <div className="border-t p-3 shrink-0 space-y-2">
          <div className="flex flex-wrap gap-2">
            {attachments.map((item) => (
              <div
                key={item.clientId}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm border ${
                  item.status === "error"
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
                    : `(${formatFileSize(item.size)})`}
                </span>
                {item.status === "error" && (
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
          {attachments.some((a) => a.status === "error" && a.error) && (
            <div role="alert" className="text-xs text-destructive space-y-0.5">
              {attachments
                .filter((a) => a.status === "error" && a.error)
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
          disabled={isSending || isRedirecting}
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

      {/* Discard Confirmation Dialog */}
      <Dialog open={discardDialogOpen} onOpenChange={setDiscardDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard this draft?</DialogTitle>
            <DialogDescription>
              Your unsent message and uploaded attachments will be removed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDiscardDialogOpen(false)}
            >
              Keep editing
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setDiscardDialogOpen(false);
                cleanupAllPendingAttachments();
                onDiscard();
              }}
            >
              Discard Draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
