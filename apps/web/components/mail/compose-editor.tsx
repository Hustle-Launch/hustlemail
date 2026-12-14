/**
 * Accessible email compose editor built on TipTap (`immediatelyRender: false`).
 * - Configures `@tiptap/extension-link` with strict `http:`/`https:`/`mailto:` protocol
 *   allowlist (`isAllowedUri`) and an accessible inline link popover (zero `window.prompt`).
 * - Supports writable mailbox selection, comma-separated To/Cc/Bcc (`type="text"`),
 *   keyboard-accessible attachment upload (<= 10 files, <= 3 MB total), `Cmd/Ctrl+Enter`,
 *   synchronous `useRef` send lock, discard confirmation, and frozen recovery mode when
 *   `/api/send` succeeded but `recordSentMessage` needs retry.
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
  getMailboxEmailAddress,
  isSafeMailHref,
  toSafeMailHref,
  validateAttachmentFiles,
  validateComposeDraft,
} from "@/lib/mail";

export interface ComposeSubmitPayload {
  mailboxId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyText: string;
  bodyHtml: string;
  attachments: File[];
}

export interface ComposeErrorBanner {
  message: string;
  upgradeUrl?: string;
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
  onRetrySaveToSent?: () => Promise<void>;
  onDismissRecovery?: () => void;
  onSend: (data: ComposeSubmitPayload) => Promise<void>;
  onDiscard: () => void;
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
  const [attachments, setAttachments] = useState<File[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const sendingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const linkTriggerButtonRef = useRef<HTMLButtonElement | null>(null);

  // Inline accessible link popover state (replaces window.prompt)
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [linkUrlError, setLinkUrlError] = useState<string | null>(null);

  // Discard confirmation dialog
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

  const isLocked = isSending || isRedirecting || Boolean(deliveredRecovery);
  const selectedMailbox =
    mailboxes.find((mb) => mb._id === mailboxId) ?? mailboxes[0] ?? null;
  const effectiveMailboxId = selectedMailbox?._id ?? "";
  const isDomainInactive = Boolean(
    selectedMailbox && selectedMailbox.domain.status !== "active"
  );

  const prevInitialMailboxIdRef = useRef(initialMailboxId);

  // Sync sidebar mailbox switches into From <select> ONLY when initialMailboxId itself changes
  // (never resetting the user's chosen From mailbox on failed-send retries or reactive updates)
  useEffect(() => {
    if (isLocked) return;
    if (initialMailboxId === prevInitialMailboxIdRef.current) return;
    prevInitialMailboxIdRef.current = initialMailboxId;
    if (
      initialMailboxId &&
      mailboxes.some((mb) => mb._id === initialMailboxId)
    ) {
      setMailboxId(initialMailboxId);
    }
  }, [initialMailboxId, isLocked, mailboxes]);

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

  const handleSend = useCallback(async () => {
    if (sendingRef.current || isRedirecting || deliveredRecovery) return;

    if (!effectiveMailboxId) {
      setValidationError("Select a writable mailbox to send from.");
      return;
    }

    if (isDomainInactive) {
      setValidationError(
        "Verify your domain DNS records before sending email from this mailbox."
      );
      return;
    }

    const bodyText = editor?.getText() ?? "";
    const bodyHtml = editor?.getHTML() ?? "";

    const check = validateComposeDraft({
      toRaw: to,
      ccRaw: cc,
      bccRaw: bcc,
      subject,
      bodyText,
      bodyHtml,
      attachments: attachments.map((f) => ({
        name: f.name,
        size: f.size,
        type: f.type,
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
        to: check.value.to,
        cc: check.value.cc,
        bcc: check.value.bcc,
        subject: check.value.subject,
        bodyText: check.value.bodyText,
        bodyHtml: check.value.bodyHtml,
        attachments,
      });
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  }, [
    isRedirecting,
    isDomainInactive,
    deliveredRecovery,
    effectiveMailboxId,
    editor,
    to,
    cc,
    bcc,
    subject,
    attachments,
    onSend,
  ]);

  // Wire advertised Cmd/Ctrl + Enter shortcut to send
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        if (discardDialogOpen || linkPopoverOpen || isLocked || isDomainInactive) {
          return;
        }
        event.preventDefault();
        void handleSend();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [discardDialogOpen, linkPopoverOpen, isLocked, isDomainInactive, handleSend]);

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

  const handleAttachmentChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const incoming = Array.from(e.target.files || []);
      e.target.value = "";
      if (incoming.length === 0) return;

      const combined = [...attachments, ...incoming];
      const check = validateAttachmentFiles(
        combined.map((f) => ({ name: f.name, size: f.size, type: f.type }))
      );
      if (!check.valid) {
        setValidationError(check.error);
        return;
      }
      setValidationError(null);
      setAttachments(combined);
    },
    [attachments]
  );

  const removeAttachment = useCallback((index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
    setValidationError(null);
  }, []);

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

  const activeError = validationError
    ? { message: validationError }
    : submitError;

  return (
    <div className="flex flex-col h-full bg-background">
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
            <span>{activeError.message}</span>
          </div>
          {activeError.upgradeUrl && (
            <Button asChild size="sm" variant="default" className="shrink-0">
              <Link href={activeError.upgradeUrl}>Upgrade to Pro</Link>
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
              {selectedMailbox.domain.status === "suspended"
                ? `${selectedMailbox.domain.name} is suspended and cannot send email.`
                : selectedMailbox.role === "owner"
                  ? `Verify DNS records for ${selectedMailbox.domain.name} before sending from this mailbox.`
                  : `${selectedMailbox.domain.name} is pending DNS verification. Ask the domain owner to verify DNS before sending.`}
            </span>
          </div>
          {selectedMailbox.role === "owner" &&
            selectedMailbox.domain.status !== "suspended" && (
              <Button
                asChild
                size="sm"
                variant="outline"
                className="shrink-0 border-amber-400/50 text-amber-100 hover:bg-amber-900/40"
              >
                <Link
                  href={`/dashboard/domains/new?domainId=${encodeURIComponent(selectedMailbox.domain._id)}`}
                >
                  Complete DNS Setup
                </Link>
              </Button>
            )}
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
            disabled={isLocked || mailboxes.length <= 1}
            onChange={(e) => {
              setMailboxId(e.target.value);
              if (validationError) setValidationError(null);
            }}
            className="flex h-8 min-w-[12rem] flex-1 sm:flex-none rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-75"
          >
            {mailboxes.map((mb) => (
              <option key={mb._id} value={mb._id}>
                {getMailboxEmailAddress(mb)}
                {mb.domain.status !== "active" ? ` (${mb.domain.status})` : ""}
              </option>
            ))}
          </select>
          {selectedMailbox && (
            <span className="text-xs text-muted-foreground">
              Delivered via HustleMail managed relay · Reply-To:{" "}
              {getMailboxEmailAddress(selectedMailbox)}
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
              disabled={isLocked}
              aria-label="Attach files (up to 10 files, 3 MB total)"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Attach (max 3 MB)</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Attach files (up to 10 files, 3 MB total)</TooltipContent>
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
              requestAnimationFrame(() => linkTriggerButtonRef.current?.focus());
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
              requestAnimationFrame(() => linkTriggerButtonRef.current?.focus());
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

      {/* Attachments list */}
      {attachments.length > 0 && (
        <div className="border-t p-3 shrink-0">
          <div className="flex flex-wrap gap-2">
            {attachments.map((file, i) => (
              <div
                key={`${file.name}-${file.size}-${i}`}
                className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted text-sm"
              >
                <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[160px]">{file.name}</span>
                <span className="text-xs text-muted-foreground shrink-0">
                  ({formatFileSize(file.size)})
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isLocked}
                  aria-label={`Remove attachment ${file.name}`}
                  className="h-5 w-5"
                  onClick={() => removeAttachment(i)}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t shrink-0">
        <Button
          type="button"
          onClick={() => void handleSend()}
          disabled={!to.trim() || isLocked || isDomainInactive}
        >
          {isSending || isRedirecting ? (
            <>
              <Loader2
                className="mr-2 h-4 w-4 animate-spin"
                aria-hidden="true"
              />
              {isRedirecting ? "Opening Sent…" : "Sending…"}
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
              Your unsent message and attachments will be lost.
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
