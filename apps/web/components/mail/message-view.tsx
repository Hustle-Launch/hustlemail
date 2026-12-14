/**
 * Secure, accessible message/thread detail view component.
 * - Renders untrusted email HTML exclusively via `buildSafeEmailSrcDoc` inside
 *   a sandboxed `<iframe>` (zero `dangerouslySetInnerHTML`, no `allow-scripts`,
 *   no `allow-same-origin`, hardened CSP) with a plain-text toggle and clean print fallback.
 * - Memoizes plain-text fallback & srcDoc sanitization so collapsed messages and toolbar clicks
 *   never re-parse HTML unnecessarily.
 * - Hydrates primary message bodies onto matching deduplicated thread items and renders
 *   a clear truncation notice + direct link for budget-trimmed older thread messages.
 * - Gates write actions cleanly for readonly mailboxes and enforces folder state guards
 *   (no Archive on Sent/Spam/Trash; prominent toolbar "Not spam" on Spam).
 * @module components/mail/message-view
 */

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Star,
  Archive,
  ArchiveRestore,
  RotateCcw,
  Trash,
  Reply,
  ReplyAll,
  Forward,
  MoreHorizontal,
  Paperclip,
  Download,
  ChevronDown,
  ChevronUp,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Printer,
  FileText,
  Eye,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Send,
  Tag,
} from "lucide-react";
import { cn, formatDate, formatFileSize, getInitials } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMailShortcuts } from "@/hooks/use-keyboard-shortcuts";
import type {
  DeliveryStatus,
  LabelItem,
  MessageAttachment,
  MessageFullItem,
} from "@/lib/convex-api";
import {
  formatAttachmentSkippedReason,
  toSafeAttachmentDownloadPath,
} from "@/lib/attachments";
import { resolveMessageDisplayLabels } from "@/lib/labels";
import {
  buildMailRouteHref,
  buildSafeEmailSrcDoc,
  getDeliveryStatusMeta,
  stripHtmlToPlainText,
} from "@/lib/mail";

export interface MessageViewProps {
  message: MessageFullItem;
  threadMessages?: MessageFullItem[];
  labelsById?: ReadonlyMap<string, LabelItem>;
  backHref: string;
  canMutate: boolean;
  canReply: boolean;
  isDomainOwner?: boolean;
  isBusy?: boolean;
  labelButtonRef?: React.RefObject<HTMLButtonElement | null>;
  onStar?: () => void;
  onLabel?: () => void;
  onArchive?: () => void;
  onUnarchive?: () => void;
  onTrash?: () => void;
  onRestore?: () => void;
  onDeletePermanent?: () => void;
  onMarkUnread?: () => void;
  onToggleSpam?: () => void;
  onReply?: () => void;
  onReplyAll?: () => void;
  onForward?: () => void;
}

function DeliveryStatusIcon({
  status,
  className,
}: {
  status: DeliveryStatus;
  className?: string;
}) {
  switch (status) {
    case "delivered":
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case "delayed":
      return <Clock className={className} aria-hidden="true" />;
    case "bounced":
      return <AlertTriangle className={className} aria-hidden="true" />;
    case "complained":
      return <ShieldAlert className={className} aria-hidden="true" />;
    case "sent":
    default:
      return <Send className={className} aria-hidden="true" />;
  }
}

function AttachmentItem({ attachment }: { attachment: MessageAttachment }) {
  const isImage = attachment.contentType.startsWith("image/");
  // Strictly allow auth-scoped relative `/api/attachments/<messageId>/<index>` paths ONLY (zero public URLs)
  const safeDownloadPath = toSafeAttachmentDownloadPath(attachment.downloadPath);
  const nonStoredLabel = !safeDownloadPath
    ? formatAttachmentSkippedReason(attachment.skippedReason)
    : null;

  return (
    <div className="flex items-center gap-3 p-3 rounded-md border bg-muted/30 hover:bg-muted/50 transition-colors">
      <div className="h-10 w-10 rounded bg-muted flex items-center justify-center shrink-0">
        {isImage ? (
          <div
            className="h-10 w-10 rounded bg-gradient-to-br from-blue-500/20 to-purple-500/20 flex items-center justify-center"
            aria-hidden="true"
          >
            <Paperclip className="h-4 w-4 text-muted-foreground" />
          </div>
        ) : (
          <Paperclip
            className="h-5 w-5 text-muted-foreground"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium truncate">
          {attachment.filename}
        </div>
        <div className="text-xs text-muted-foreground">
          {formatFileSize(attachment.size)}
          {nonStoredLabel && ` · ${nonStoredLabel}`}
        </div>
      </div>
      {safeDownloadPath && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 opacity-100 print:hidden"
            >
              <a
                href={safeDownloadPath}
                download={attachment.filename}
                aria-label={`Download ${attachment.filename}`}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </a>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Download</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}

function SentDeliveryDetailsPanel({
  message,
  isDomainOwner,
}: {
  message: MessageFullItem;
  isDomainOwner: boolean;
}) {
  if (!message.isSent) return null;
  const meta = getDeliveryStatusMeta(
    message.deliveryStatus,
    message.deliveryBounceType
  );
  const hasPerRecipient =
    Array.isArray(message.recipientDeliveries) &&
    message.recipientDeliveries.length > 0;
  const securityHref = message.domainId
    ? `/dashboard/security?domainId=${encodeURIComponent(message.domainId)}`
    : "/dashboard/security";

  return (
    <div
      data-testid="message-delivery-status-panel"
      className="rounded-md border border-border bg-muted/20 px-3 py-2.5 text-xs space-y-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className={cn(
            "inline-flex items-center gap-1 text-xs font-medium",
            meta.badgeClassName
          )}
        >
          <DeliveryStatusIcon status={meta.status} className="h-3.5 w-3.5" />
          <span>{meta.label}</span>
        </Badge>
        <span className="text-muted-foreground">{meta.description}</span>
        {message.deliveryUpdatedAt && (
          <span className="text-muted-foreground font-mono sm:ml-auto">
            Updated {formatDate(message.deliveryUpdatedAt)}
          </span>
        )}
      </div>

      {message.deliveryDetails && (
        <p className="text-muted-foreground break-words">
          <span className="font-medium text-foreground">Detail: </span>
          {message.deliveryDetails}
        </p>
      )}

      {meta.isAutoSuppressed && (
        <p className="text-muted-foreground">
          {isDomainOwner ? (
            <>
              Future sends to suppressed recipients are blocked automatically.{" "}
              <Link
                href={securityHref}
                className="underline font-medium text-foreground hover:text-primary"
              >
                Manage suppressions in Security
              </Link>
              .
            </>
          ) : (
            "Future sends to affected recipients are automatically suppressed for this domain. Ask the domain owner to review Security suppressions if needed."
          )}
        </p>
      )}

      {hasPerRecipient && (
        <ul className="space-y-1 border-t border-border/60 pt-2">
          {message.recipientDeliveries!.map((entry) => {
            const entryMeta = getDeliveryStatusMeta(
              entry.status,
              entry.bounceType
            );
            return (
              <li
                key={entry.address}
                className="flex flex-wrap items-center gap-x-2 gap-y-1"
              >
                <span className="font-mono text-foreground break-all">
                  {entry.address}
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    "inline-flex items-center gap-1 text-[11px] h-5 px-1.5 py-0",
                    entryMeta.badgeClassName
                  )}
                >
                  <DeliveryStatusIcon
                    status={entryMeta.status}
                    className="h-3 w-3"
                  />
                  <span>{entryMeta.label}</span>
                </Badge>
                {entry.reason && (
                  <span className="text-muted-foreground break-words">
                    {entry.reason}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ThreadMessageItem({
  message,
  isExpanded,
  isDomainOwner,
  onToggle,
}: {
  message: MessageFullItem;
  isExpanded: boolean;
  isDomainOwner: boolean;
  onToggle: () => void;
}) {
  const [preferPlainText, setPreferPlainText] = useState(false);
  const senderName =
    message.from.name ||
    message.from.address.split("@")[0] ||
    message.from.address;
  const hasHtml = Boolean(message.bodyHtml?.trim());

  // Memoize HTML->plain conversion and skip it entirely for collapsed items with a snippet
  const plainFallback = useMemo(() => {
    if (!isExpanded && message.snippet) {
      return message.snippet;
    }
    return (
      message.bodyText?.trim() ||
      (message.bodyHtml ? stripHtmlToPlainText(message.bodyHtml) : "") ||
      message.snippet ||
      "(No message body)"
    );
  }, [isExpanded, message.bodyText, message.bodyHtml, message.snippet]);

  const safeSrcDoc = useMemo(() => {
    if (!isExpanded || preferPlainText || !message.bodyHtml?.trim()) {
      return null;
    }
    return buildSafeEmailSrcDoc(message.bodyHtml);
  }, [isExpanded, preferPlainText, message.bodyHtml]);

  const collapsedPreview =
    message.snippet || plainFallback.slice(0, 120) || "No preview available";

  return (
    <div className="border-b border-border last:border-0">
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={onToggle}
        className="w-full flex items-center gap-3 p-4 hover:bg-muted/30 transition-colors text-left"
      >
        <Avatar className="h-8 w-8 shrink-0">
          <AvatarFallback className="text-xs">
            {getInitials(senderName) || "?"}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-sm truncate">{senderName}</span>
            <span className="text-xs text-muted-foreground truncate">
              &lt;{message.from.address}&gt;
            </span>
            <span className="text-xs text-muted-foreground ml-auto shrink-0">
              {formatDate(message.date)}
            </span>
          </div>
          {!isExpanded && (
            <div className="text-xs text-muted-foreground truncate mt-0.5">
              {collapsedPreview}
            </div>
          )}
        </div>
        {isExpanded ? (
          <ChevronUp
            className="h-4 w-4 text-muted-foreground shrink-0 print:hidden"
            aria-hidden="true"
          />
        ) : (
          <ChevronDown
            className="h-4 w-4 text-muted-foreground shrink-0 print:hidden"
            aria-hidden="true"
          />
        )}
      </button>

      {isExpanded && (
        <div className="px-4 pb-4">
          <div className="sm:pl-11 space-y-3">
            {/* Recipients + plain-text toggle */}
            <div className="flex flex-wrap items-start justify-between gap-2 text-xs text-muted-foreground">
              <div className="space-y-0.5 min-w-0">
                <div>
                  <span className="font-medium">To: </span>
                  {message.to.map((r, i) => (
                    <span key={`${r.address}-${i}`}>
                      {r.name ? `${r.name} <${r.address}>` : r.address}
                      {i < message.to.length - 1 && ", "}
                    </span>
                  ))}
                </div>
                {message.cc && message.cc.length > 0 && (
                  <div>
                    <span className="font-medium">Cc: </span>
                    {message.cc.map((r, i) => (
                      <span key={`${r.address}-${i}`}>
                        {r.name ? `${r.name} <${r.address}>` : r.address}
                        {i < message.cc!.length - 1 && ", "}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {hasHtml && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground print:hidden"
                  onClick={() => setPreferPlainText((v) => !v)}
                >
                  <FileText className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {preferPlainText ? "View formatted" : "View plain text"}
                </Button>
              )}
            </div>

            {/* Outbound delivery status & per-recipient details */}
            <SentDeliveryDetailsPanel
              message={message}
              isDomainOwner={isDomainOwner}
            />

            {/* Budget-truncated older thread sibling notice + full-message link */}
            {message.bodyTruncated ? (
              <div className="rounded-md border border-border bg-muted/20 p-4 space-y-2">
                <p className="text-sm text-foreground whitespace-pre-wrap">
                  {message.snippet || "(Preview unavailable)"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Full message body was omitted to keep this long thread fast.{" "}
                  <Link
                    href={buildMailRouteHref(
                      `/mail/${encodeURIComponent(message._id)}`,
                      message.mailboxId
                    )}
                    className="underline font-medium text-foreground hover:text-primary"
                  >
                    Open full message
                  </Link>
                </p>
              </div>
            ) : safeSrcDoc ? (
              <>
                <iframe
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  referrerPolicy="no-referrer"
                  title={`Email content: ${message.subject || "(no subject)"}`}
                  srcDoc={safeSrcDoc}
                  className="w-full min-h-[280px] h-[440px] rounded-md border border-border bg-white print:hidden"
                />
                <pre className="hidden print:block text-sm whitespace-pre-wrap font-sans leading-relaxed">
                  {plainFallback}
                </pre>
              </>
            ) : (
              <pre className="text-sm whitespace-pre-wrap font-sans leading-relaxed rounded-md border border-border bg-muted/20 p-4">
                {plainFallback}
              </pre>
            )}

            {/* Attachments */}
            {message.attachments.length > 0 && (
              <div className="pt-2 space-y-2">
                {message.attachments.map((attachment, i) => (
                  <AttachmentItem
                    key={`${attachment.filename}-${i}`}
                    attachment={attachment}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Hydrates primary `message` body fields back onto the matching entry in `threadMessages`
 * (which omits duplicate primary body bytes over the wire to cut Convex egress in half).
 */
export function mergeThreadWithPrimaryMessage(
  message: MessageFullItem,
  threadMessages: readonly MessageFullItem[]
): MessageFullItem[] {
  if (threadMessages.length === 0) return [message];
  let matched = false;
  const hydrated = threadMessages.map((item) => {
    if (item._id !== message._id) return item;
    matched = true;
    return {
      ...item,
      bodyText: item.bodyText ?? message.bodyText,
      bodyHtml: item.bodyHtml ?? message.bodyHtml,
      deliveryStatus: item.deliveryStatus ?? message.deliveryStatus,
      deliveryBounceType: item.deliveryBounceType ?? message.deliveryBounceType,
      deliveryUpdatedAt: item.deliveryUpdatedAt ?? message.deliveryUpdatedAt,
      deliveryDetails: item.deliveryDetails ?? message.deliveryDetails,
      recipientDeliveries:
        item.recipientDeliveries ?? message.recipientDeliveries,
      bodyTruncated: false,
    };
  });
  return matched ? hydrated : [message, ...hydrated];
}

export function MessageView({
  message,
  threadMessages = [],
  labelsById,
  backHref,
  canMutate,
  canReply,
  isDomainOwner = false,
  isBusy = false,
  labelButtonRef,
  onStar,
  onLabel,
  onArchive,
  onUnarchive,
  onTrash,
  onRestore,
  onDeletePermanent,
  onMarkUnread,
  onToggleSpam,
  onReply,
  onReplyAll,
  onForward,
}: MessageViewProps) {
  const [expandedMessages, setExpandedMessages] = useState<Set<string>>(
    () => new Set([message._id])
  );

  // Ensure the active message is expanded when switching between messages
  useEffect(() => {
    setExpandedMessages((prev) => {
      if (prev.has(message._id)) return prev;
      const next = new Set(prev);
      next.add(message._id);
      return next;
    });
  }, [message._id]);

  const allMessages = useMemo(
    () => mergeThreadWithPrimaryMessage(message, threadMessages),
    [message, threadMessages]
  );

  const toggleMessage = (id: string) => {
    setExpandedMessages((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const canArchiveOrUnarchive =
    canMutate && !message.isTrashed && !message.isSent && !message.isSpam;
  const canToggleSpam = canMutate && !message.isTrashed && !message.isSent;

  useMailShortcuts({
    onArchive: canArchiveOrUnarchive
      ? message.isArchived
        ? onUnarchive
        : onArchive
      : undefined,
    onLabel: canMutate && onLabel ? onLabel : undefined,
    onStar: canMutate ? onStar : undefined,
    onDelete: canMutate
      ? message.isTrashed
        ? onDeletePermanent
        : onTrash
      : undefined,
    onMarkRead: canMutate ? onMarkUnread : undefined,
    onReply: canReply ? onReply : undefined,
  });

  const resolvedLabels = useMemo(
    () => resolveMessageDisplayLabels(message, labelsById),
    [message, labelsById]
  );

  return (
    <div className="flex flex-col h-full print:block print:h-auto">
      {/* Toolbar (wraps cleanly at 320px-375px WCAG 1.4.10 viewports) */}
      <div className="flex flex-wrap items-center gap-1.5 px-3 py-2.5 sm:px-4 border-b shrink-0 print:hidden">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              asChild
              aria-label="Back to folder"
            >
              <Link href={backHref}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Back</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="h-6 mx-0.5" />

        {canArchiveOrUnarchive && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={isBusy}
                aria-label={
                  message.isArchived ? "Move to Inbox" : "Archive message"
                }
                onClick={message.isArchived ? onUnarchive : onArchive}
              >
                {message.isArchived ? (
                  <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Archive className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {message.isArchived ? "Move to Inbox (e)" : "Archive (e)"}
            </TooltipContent>
          </Tooltip>
        )}

        {canToggleSpam && message.isSpam && onToggleSpam && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={onToggleSpam}
                className="h-8 gap-1.5 px-2.5 text-xs"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Not spam
              </Button>
            </TooltipTrigger>
            <TooltipContent>Move out of Spam to Inbox</TooltipContent>
          </Tooltip>
        )}

        {canMutate && message.isTrashed && onRestore && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={isBusy}
                aria-label="Restore from Trash"
                onClick={onRestore}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Restore from Trash</TooltipContent>
          </Tooltip>
        )}

        {canMutate && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={isBusy}
                aria-label={
                  message.isTrashed ? "Delete permanently" : "Move to Trash"
                }
                onClick={message.isTrashed ? onDeletePermanent : onTrash}
              >
                <Trash className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {message.isTrashed ? "Delete permanently (#)" : "Move to Trash (#)"}
            </TooltipContent>
          </Tooltip>
        )}

        {canMutate && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={isBusy}
                aria-label={
                  message.isStarred ? "Remove star" : "Star message"
                }
                aria-pressed={message.isStarred}
                onClick={onStar}
              >
                <Star
                  className={cn(
                    "h-4 w-4",
                    message.isStarred ? "fill-yellow-400 text-yellow-400" : ""
                  )}
                  aria-hidden="true"
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {message.isStarred ? "Unstar (s)" : "Star (s)"}
            </TooltipContent>
          </Tooltip>
        )}

        {canMutate && onLabel && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                ref={labelButtonRef}
                type="button"
                variant="ghost"
                size="icon"
                disabled={isBusy}
                aria-label="Manage labels"
                onClick={onLabel}
              >
                <Tag className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Labels (l)</TooltipContent>
          </Tooltip>
        )}

        {!canMutate && (
          <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            <Eye className="h-3 w-3" aria-hidden="true" />
            Read-only
          </span>
        )}

        <div className="flex-1" />

        {canReply && (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Reply"
                  onClick={onReply}
                >
                  <Reply className="h-4 w-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Reply (r)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Reply all"
                  onClick={onReplyAll}
                >
                  <ReplyAll className="h-4 w-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Reply all</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Forward"
                  onClick={onForward}
                >
                  <Forward className="h-4 w-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Forward</TooltipContent>
            </Tooltip>
          </>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="More message actions"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canMutate && onLabel && (
              <DropdownMenuItem onSelect={onLabel}>
                <Tag className="mr-2 h-4 w-4" aria-hidden="true" />
                Labels…
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => window.print()}>
              <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
              Print
            </DropdownMenuItem>
            {canMutate && onMarkUnread && (
              <DropdownMenuItem onSelect={onMarkUnread}>
                <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
                Mark as unread
              </DropdownMenuItem>
            )}
            {canToggleSpam && onToggleSpam && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onToggleSpam}>
                  <ShieldAlert className="mr-2 h-4 w-4" aria-hidden="true" />
                  {message.isSpam ? "Not spam" : "Mark as spam"}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Subject */}
      <div className="p-4 border-b shrink-0">
        <h1 className="text-xl font-semibold break-words">
          {message.subject || "(no subject)"}
        </h1>
        <div className="flex flex-wrap items-center gap-2 mt-2">
          {message.isSent &&
            (() => {
              const deliveryMeta = getDeliveryStatusMeta(
                message.deliveryStatus,
                message.deliveryBounceType
              );
              return (
                <Badge
                  variant="outline"
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-medium",
                    deliveryMeta.badgeClassName
                  )}
                >
                  <DeliveryStatusIcon
                    status={deliveryMeta.status}
                    className="h-3.5 w-3.5"
                  />
                  <span>{deliveryMeta.label}</span>
                </Badge>
              );
            })()}
          {message.isArchived && (
            <Badge variant="outline" className="text-xs">
              Archived
            </Badge>
          )}
          {message.isTrashed && (
            <Badge variant="destructive" className="text-xs">
              Trash
            </Badge>
          )}
          {message.isSpam && (
            <Badge variant="destructive" className="text-xs">
              Spam
            </Badge>
          )}
          {resolvedLabels.map((label) => (
            <Badge
              key={label.key}
              variant="outline"
              className={cn(
                "inline-flex items-center gap-1 text-xs",
                label.badgeClass
              )}
            >
              <span
                className={cn("h-1.5 w-1.5 rounded-full shrink-0", label.dotClass)}
                aria-hidden="true"
              />
              {label.name}
            </Badge>
          ))}
          {allMessages.length > 1 && (
            <span className="text-xs text-muted-foreground">
              {allMessages.length} messages in thread
            </span>
          )}
        </div>
      </div>

      {/* Thread / Messages — plain overflow container so window.print() never clips inside Radix ScrollArea Viewport */}
      <div className="flex-1 overflow-y-auto print:overflow-visible print:h-auto">
        <div className="divide-y divide-border">
          {allMessages.map((msg) => (
            <ThreadMessageItem
              key={msg._id}
              message={msg}
              isExpanded={expandedMessages.has(msg._id)}
              isDomainOwner={isDomainOwner}
              onToggle={() => toggleMessage(msg._id)}
            />
          ))}
        </div>
      </div>

      {/* Quick reply */}
      {canReply && (
        <div className="p-4 border-t shrink-0 print:hidden">
          <Button
            type="button"
            onClick={onReply}
            className="w-full"
            variant="outline"
          >
            <Reply className="mr-2 h-4 w-4" aria-hidden="true" />
            Reply
          </Button>
        </div>
      )}
    </div>
  );
}
