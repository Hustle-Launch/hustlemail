/**
 * Accessible message list component for displaying email message summaries.
 * - Sibling `<Link>` + action controls (zero nested interactive elements, preserves Cmd/Ctrl+Click).
 * - `j`/`k` moves real DOM focus & scrolls the active row `<Link>` into view so native Enter
 *   opens the highlighted row and screen readers announce unread/subject state.
 * - Persistent starred indicator on desktop rows, readonly mailboxes, and search results.
 * - Spam-folder "Not spam" rescue action, Sent/Spam archive guards, and AA dark-surface badge contrast.
 * @module components/mail/message-list
 */

"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Star,
  Paperclip,
  MoreHorizontal,
  Archive,
  ArchiveRestore,
  RotateCcw,
  ShieldCheck,
  Trash,
  Mail,
  MailOpen,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ShieldAlert,
  Send,
  Tag,
  Reply,
} from "lucide-react";
import { cn, formatDate, truncate, getInitials } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  DeliveryBounceType,
  DeliveryStatus,
  LabelItem,
  MailFolder,
  MailAddress,
} from "@/lib/convex-api";
import { resolveMessageDisplayLabels } from "@/lib/labels";
import { buildMailRouteHref, getDeliveryStatusMeta } from "@/lib/mail";
import { hasBlockingOverlay } from "@/lib/shortcuts";

export interface MessageListItem {
  _id: string;
  from: MailAddress;
  to?: MailAddress[];
  subject: string;
  snippet: string;
  date: number;
  isRead: boolean;
  isStarred: boolean;
  isArchived?: boolean;
  isTrashed?: boolean;
  isSent?: boolean;
  isSpam?: boolean;
  deliveryStatus?: DeliveryStatus;
  deliveryBounceType?: DeliveryBounceType;
  deliveryUpdatedAt?: number;
  labels: string[];
  labelIds?: string[];
  attachments: { filename: string }[];
}

export interface MessageListProps {
  messages: MessageListItem[];
  mailboxId?: string | null;
  folder?: MailFolder | "label";
  labelsById?: ReadonlyMap<string, LabelItem>;
  showRecipients?: boolean;
  density?: "comfortable" | "compact";
  canMutate?: boolean;
  canReply?: boolean;
  focusResetKey?: string;
  focusCurrentRowRef?: React.MutableRefObject<(() => void) | null>;
  selectedId?: string;
  /** Set of currently bulk-selected message IDs on the visible page. */
  selectedIds?: ReadonlySet<string>;
  /** True while a bulk triage mutation is in flight. */
  isBulkBusy?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onSelect?: (id: string) => void;
  onToggleSelect?: (
    id: string,
    options?: { shiftKey?: boolean; fromKeyboard?: boolean }
  ) => void;
  onClearSelection?: () => void;
  onBulkArchiveOrUnarchive?: () => void;
  onBulkDelete?: () => void;
  onBulkMarkRead?: () => void;
  onBulkLabel?: (restoreFocusEl?: HTMLElement | null) => void;
  onStar?: (id: string) => void;
  onArchive?: (id: string) => void;
  onUnarchive?: (id: string) => void;
  onNotSpam?: (id: string) => void;
  onTrash?: (id: string) => void;
  onRestore?: (id: string) => void;
  onDeletePermanent?: (id: string) => void;
  onMarkRead?: (id: string, read: boolean) => void;
  onLabel?: (message: MessageListItem, restoreFocusEl?: HTMLElement | null) => void;
  onReply?: (id: string) => void;
  onCompose?: () => void;
  onSearch?: () => void;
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

function getRowDisplayName(
  message: MessageListItem,
  showRecipients: boolean
): { label: string; avatarSource: string } {
  if (showRecipients && message.to && message.to.length > 0) {
    const first = message.to[0];
    const firstName = first.name || first.address;
    const extra = message.to.length > 1 ? ` +${message.to.length - 1}` : "";
    return {
      label: `To: ${firstName}${extra}`,
      avatarSource: first.name || first.address.split("@")[0] || "T",
    };
  }
  const senderName =
    message.from.name ||
    message.from.address.split("@")[0] ||
    message.from.address;
  return { label: senderName, avatarSource: senderName };
}

export function MessageList({
  messages,
  mailboxId,
  folder = "inbox",
  labelsById,
  showRecipients = false,
  density = "comfortable",
  canMutate = true,
  canReply = false,
  focusResetKey,
  focusCurrentRowRef,
  selectedId,
  selectedIds,
  isBulkBusy = false,
  emptyTitle = "No messages",
  emptyDescription = "This folder is empty.",
  emptyAction,
  onSelect,
  onToggleSelect,
  onClearSelection,
  onBulkArchiveOrUnarchive,
  onBulkDelete,
  onBulkMarkRead,
  onBulkLabel,
  onStar,
  onArchive,
  onUnarchive,
  onNotSpam,
  onTrash,
  onRestore,
  onDeletePermanent,
  onMarkRead,
  onLabel,
  onReply,
  onCompose,
  onSearch,
}: MessageListProps) {
  const [focusedMessageId, setFocusedMessageId] = useState<string | null>(null);
  const [fallbackIndex, setFallbackIndex] = useState(0);
  const linkRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const emptyFallbackRef = useRef<HTMLDivElement | null>(null);
  const listFocusActiveRef = useRef(false);
  const prevStateRef = useRef<{ ids: string[]; focusedId: string | null; focusedIdx: number }>({
    ids: [],
    focusedId: null,
    focusedIdx: -1,
  });

  useEffect(() => {
    setFocusedMessageId(null);
    setFallbackIndex(0);
    listFocusActiveRef.current = false;
  }, [focusResetKey]);

  const safeFocusedIndex = (() => {
    if (messages.length === 0) return -1;
    if (focusedMessageId) {
      const idx = messages.findIndex((m) => m._id === focusedMessageId);
      if (idx >= 0) return idx;
    }
    return Math.min(Math.max(0, fallbackIndex), messages.length - 1);
  })();

  const focusedMessage =
    safeFocusedIndex >= 0 ? (messages[safeFocusedIndex] ?? null) : null;

  const focusCurrentRow = useCallback(() => {
    if (focusedMessage) {
      const el = linkRefs.current.get(focusedMessage._id);
      if (el && el.isConnected) {
        el.focus();
        el.scrollIntoView({ block: "nearest" });
        return;
      }
    }
    if (emptyFallbackRef.current?.isConnected) {
      emptyFallbackRef.current.focus();
    }
  }, [focusedMessage]);

  useEffect(() => {
    if (!focusCurrentRowRef) return;
    focusCurrentRowRef.current = focusCurrentRow;
    return () => {
      if (focusCurrentRowRef.current === focusCurrentRow) {
        focusCurrentRowRef.current = null;
      }
    };
  }, [focusCurrentRowRef, focusCurrentRow]);

  // Preserve real DOM focus when archiving, deleting, or unlabeling removes the focused row
  // (never steal focus while a dialog/menu such as LabelPickerDialog is open)
  useEffect(() => {
    const prev = prevStateRef.current;
    const currentIds = messages.map((m) => m._id);

    if (
      listFocusActiveRef.current &&
      prev.focusedId &&
      !currentIds.includes(prev.focusedId)
    ) {
      const overlayOpen =
        typeof document !== "undefined" && hasBlockingOverlay(document);
      if (messages.length > 0) {
        const nextIndex = Math.min(
          Math.max(0, prev.focusedIdx),
          messages.length - 1
        );
        const replacement = messages[nextIndex];
        if (replacement) {
          setFocusedMessageId(replacement._id);
          setFallbackIndex(nextIndex);
          if (!overlayOpen) {
            const el = linkRefs.current.get(replacement._id);
            if (el) {
              el.focus();
              el.scrollIntoView({ block: "nearest" });
            }
          }
        }
      } else {
        setFocusedMessageId(null);
        setFallbackIndex(0);
        if (!overlayOpen) {
          emptyFallbackRef.current?.focus();
        }
      }
    }

    prevStateRef.current = {
      ids: currentIds,
      focusedId: focusedMessage?._id ?? null,
      focusedIdx: safeFocusedIndex,
    };
  }, [messages, focusedMessage?._id, safeFocusedIndex]);

  const focusRowAtIndex = useCallback(
    (nextIndex: number) => {
      const target = messages[nextIndex];
      if (!target) return;
      setFocusedMessageId(target._id);
      setFallbackIndex(nextIndex);
      listFocusActiveRef.current = true;
      const el = linkRefs.current.get(target._id);
      if (el) {
        el.focus();
        el.scrollIntoView({ block: "nearest" });
      }
    },
    [messages]
  );

  const handleNavigateUp = useCallback(() => {
    if (messages.length === 0) return;
    const activeEl =
      typeof document !== "undefined" ? document.activeElement : null;
    const activeLink = focusedMessage
      ? linkRefs.current.get(focusedMessage._id)
      : null;
    if (activeLink && activeEl !== activeLink && !focusedMessageId) {
      focusRowAtIndex(0);
      return;
    }
    const base = safeFocusedIndex >= 0 ? safeFocusedIndex : 0;
    focusRowAtIndex(Math.max(0, base - 1));
  }, [messages.length, focusedMessage, focusedMessageId, safeFocusedIndex, focusRowAtIndex]);

  const handleNavigateDown = useCallback(() => {
    if (messages.length === 0) return;
    const activeEl =
      typeof document !== "undefined" ? document.activeElement : null;
    const activeLink = focusedMessage
      ? linkRefs.current.get(focusedMessage._id)
      : null;
    // First 'j' on entering a folder focuses row 0 instead of skipping straight to row 1
    if (!focusedMessageId && activeLink && activeEl !== activeLink) {
      focusRowAtIndex(0);
      return;
    }
    const base = safeFocusedIndex >= 0 ? safeFocusedIndex : 0;
    focusRowAtIndex(Math.min(messages.length - 1, base + 1));
  }, [messages.length, focusedMessage, focusedMessageId, safeFocusedIndex, focusRowAtIndex]);

  const handleOpen = useCallback(() => {
    if (focusedMessage) {
      onSelect?.(focusedMessage._id);
    }
  }, [focusedMessage, onSelect]);

  const selectedCount = selectedIds?.size ?? 0;
  const showSelectionCheckboxes = canMutate && Boolean(onToggleSelect);

  const handleToggleSelectShortcut = useCallback(() => {
    if (!showSelectionCheckboxes || !focusedMessage || isBulkBusy) return;
    listFocusActiveRef.current = true;
    onToggleSelect?.(focusedMessage._id, {
      shiftKey: false,
      fromKeyboard: true,
    });
  }, [showSelectionCheckboxes, focusedMessage, isBulkBusy, onToggleSelect]);

  const handleClearSelectionShortcut = useCallback(() => {
    if (!onClearSelection || selectedCount === 0 || isBulkBusy) return;
    onClearSelection();
  }, [onClearSelection, selectedCount, isBulkBusy]);

  const handleArchiveShortcut = useCallback(() => {
    if (!canMutate) return;
    if (selectedCount > 0) {
      if (isBulkBusy || !onBulkArchiveOrUnarchive) return;
      listFocusActiveRef.current = true;
      onBulkArchiveOrUnarchive();
      return;
    }
    if (!focusedMessage) return;
    const target = focusedMessage;
    if (target.isTrashed || target.isSent || target.isSpam) return;
    if (folder === "sent" || folder === "spam" || folder === "trash") return;
    listFocusActiveRef.current = true;
    if (folder === "archive" || target.isArchived) {
      onUnarchive?.(target._id);
    } else {
      onArchive?.(target._id);
    }
  }, [
    canMutate,
    selectedCount,
    isBulkBusy,
    onBulkArchiveOrUnarchive,
    folder,
    focusedMessage,
    onArchive,
    onUnarchive,
  ]);

  const handleStarShortcut = useCallback(() => {
    if (!canMutate || !focusedMessage) return;
    onStar?.(focusedMessage._id);
  }, [canMutate, focusedMessage, onStar]);

  const handleDeleteShortcut = useCallback(() => {
    if (!canMutate) return;
    if (selectedCount > 0) {
      if (isBulkBusy || !onBulkDelete) return;
      listFocusActiveRef.current = true;
      onBulkDelete();
      return;
    }
    if (!focusedMessage) return;
    listFocusActiveRef.current = true;
    if (folder === "trash" || focusedMessage.isTrashed) {
      onDeletePermanent?.(focusedMessage._id);
    } else {
      onTrash?.(focusedMessage._id);
    }
  }, [
    canMutate,
    selectedCount,
    isBulkBusy,
    onBulkDelete,
    folder,
    focusedMessage,
    onTrash,
    onDeletePermanent,
  ]);

  const handleMarkReadShortcut = useCallback(() => {
    if (!canMutate) return;
    if (selectedCount > 0) {
      if (isBulkBusy || !onBulkMarkRead) return;
      onBulkMarkRead();
      return;
    }
    if (!focusedMessage) return;
    onMarkRead?.(focusedMessage._id, !focusedMessage.isRead);
  }, [
    canMutate,
    selectedCount,
    isBulkBusy,
    onBulkMarkRead,
    focusedMessage,
    onMarkRead,
  ]);

  const handleLabelShortcut = useCallback(() => {
    if (!canMutate) return;
    if (selectedCount > 0) {
      if (isBulkBusy || !onBulkLabel) return;
      listFocusActiveRef.current = true;
      const rowLink = focusedMessage
        ? (linkRefs.current.get(focusedMessage._id) ?? null)
        : null;
      onBulkLabel(rowLink);
      return;
    }
    if (!focusedMessage || !onLabel) return;
    listFocusActiveRef.current = true;
    const rowLink = linkRefs.current.get(focusedMessage._id) ?? null;
    onLabel(focusedMessage, rowLink);
  }, [
    canMutate,
    selectedCount,
    isBulkBusy,
    onBulkLabel,
    focusedMessage,
    onLabel,
  ]);

  const handleReplyShortcut = useCallback(() => {
    if (!canReply || !focusedMessage || !onReply) return;
    if (
      folder === "spam" ||
      folder === "trash" ||
      focusedMessage.isSpam ||
      focusedMessage.isTrashed
    ) {
      return;
    }
    onReply(focusedMessage._id);
  }, [canReply, folder, focusedMessage, onReply]);

  const allowArchiveShortcut =
    canMutate &&
    messages.length > 0 &&
    folder !== "sent" &&
    folder !== "spam" &&
    folder !== "trash" &&
    (selectedCount > 0
      ? Boolean(onBulkArchiveOrUnarchive)
      : Boolean(onArchive || onUnarchive));

  const allowReplyShortcut =
    canReply &&
    messages.length > 0 &&
    folder !== "spam" &&
    folder !== "trash" &&
    Boolean(onReply);

  useMailShortcuts({
    onNavigateUp: messages.length > 0 ? handleNavigateUp : undefined,
    onNavigateDown: messages.length > 0 ? handleNavigateDown : undefined,
    onToggleSelect:
      showSelectionCheckboxes && messages.length > 0
        ? handleToggleSelectShortcut
        : undefined,
    onClearSelection:
      selectedCount > 0 && onClearSelection
        ? handleClearSelectionShortcut
        : undefined,
    onOpen: messages.length > 0 && onSelect ? handleOpen : undefined,
    onArchive: allowArchiveShortcut ? handleArchiveShortcut : undefined,
    onLabel:
      canMutate &&
      messages.length > 0 &&
      (selectedCount > 0 ? Boolean(onBulkLabel) : Boolean(onLabel))
        ? handleLabelShortcut
        : undefined,
    onStar:
      canMutate && messages.length > 0 && onStar
        ? handleStarShortcut
        : undefined,
    onReply: allowReplyShortcut ? handleReplyShortcut : undefined,
    onDelete:
      canMutate &&
      messages.length > 0 &&
      (selectedCount > 0
        ? Boolean(onBulkDelete)
        : Boolean(onTrash || onDeletePermanent))
        ? handleDeleteShortcut
        : undefined,
    onMarkRead:
      canMutate &&
      messages.length > 0 &&
      (selectedCount > 0 ? Boolean(onBulkMarkRead) : Boolean(onMarkRead))
        ? handleMarkReadShortcut
        : undefined,
    onCompose,
    onSearch,
  });

  if (messages.length === 0) {
    return (
      <div
        ref={emptyFallbackRef}
        tabIndex={-1}
        data-testid={`mail-empty-${folder}`}
        className="flex flex-col items-center justify-center min-h-[320px] h-full text-center p-8 focus:outline-none"
      >
        <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-4">
          <Mail className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-medium">{emptyTitle}</h2>
        <p className="text-muted-foreground text-sm mt-1 max-w-sm">
          {emptyDescription}
        </p>
        {emptyAction && <div className="mt-4">{emptyAction}</div>}
      </div>
    );
  }

  const isCompact = density === "compact";

  return (
    <div role="list" className="divide-y divide-border">
      {messages.map((message, index) => {
        const isFocused = index === safeFocusedIndex;
        const isSelected = message._id === selectedId;
        const isBulkChecked = Boolean(selectedIds?.has(message._id));
        const { label: displayName, avatarSource } = getRowDisplayName(
          message,
          showRecipients || Boolean(message.isSent)
        );
        const subjectText = message.subject || "(no subject)";
        const messageHref = buildMailRouteHref(
          `/mail/${encodeURIComponent(message._id)}`,
          mailboxId
        );
        const isTrashRow = folder === "trash" || Boolean(message.isTrashed);
        const isSpamRow = folder === "spam" || Boolean(message.isSpam);
        const isSentRow = folder === "sent" || Boolean(message.isSent);
        const isArchiveRow = folder === "archive" || Boolean(message.isArchived);

        return (
          <div
            key={message._id}
            role="listitem"
            data-bulk-selected={isBulkChecked ? "true" : undefined}
            className={cn(
              "message-row group flex items-start gap-2 transition-colors hover:bg-muted/40",
              isCompact
                ? "px-3 py-2"
                : showSelectionCheckboxes
                  ? "px-3 sm:px-4 py-3.5"
                  : "px-4 py-3.5",
              !message.isRead && !isBulkChecked && "bg-accent/30",
              isBulkChecked && "bg-primary/10",
              isFocused && "ring-2 ring-inset ring-primary/40",
              isSelected && "selected"
            )}
          >
            {/* Bulk selection checkbox (sibling BEFORE <Link>; zero nested interactive elements) */}
            {showSelectionCheckboxes && (
              <label
                onMouseDown={(e) => {
                  if (e.shiftKey) {
                    e.preventDefault();
                  }
                }}
                onClick={(e) => {
                  // When Shift+Clicking the outer <label> padding around the 16x16 checkbox,
                  // native label-to-input forwarding drops shiftKey on the synthetic input click.
                  if (e.target === e.currentTarget && e.shiftKey) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (isBulkBusy) return;
                    setFocusedMessageId(message._id);
                    setFallbackIndex(index);
                    listFocusActiveRef.current = true;
                    onToggleSelect?.(message._id, {
                      shiftKey: true,
                      fromKeyboard: false,
                    });
                  }
                }}
                className={cn(
                  "inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded p-1.5 -ml-1 cursor-pointer hover:bg-muted/60",
                  !isCompact && "mt-0.5"
                )}
              >
                <input
                  type="checkbox"
                  data-testid={`message-select-${message._id}`}
                  checked={isBulkChecked}
                  disabled={isBulkBusy}
                  aria-label={`Select ${subjectText}`}
                  onFocus={() => {
                    setFocusedMessageId(message._id);
                    setFallbackIndex(index);
                    listFocusActiveRef.current = true;
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setFocusedMessageId(message._id);
                    setFallbackIndex(index);
                    listFocusActiveRef.current = true;
                    onToggleSelect?.(message._id, {
                      shiftKey: e.shiftKey,
                      fromKeyboard: false,
                    });
                  }}
                  onChange={() => {}}
                  className="h-4 w-4 rounded border-border accent-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>
            )}

            {/* Primary navigation link (native <Link> preserves Cmd/Ctrl+Click; sibling to checkbox & row actions) */}
            <Link
              ref={(el) => {
                if (el) {
                  linkRefs.current.set(message._id, el);
                } else {
                  linkRefs.current.delete(message._id);
                }
              }}
              href={messageHref}
              onFocus={() => {
                setFocusedMessageId(message._id);
                setFallbackIndex(index);
                listFocusActiveRef.current = true;
              }}
              className="flex flex-1 items-start gap-3 min-w-0 focus-visible:outline-none focus-visible:underline"
            >
              {!message.isRead && <span className="sr-only">Unread: </span>}
              <Avatar
                className={cn(
                  "shrink-0",
                  isCompact ? "h-7 w-7" : "h-9 w-9",
                  showSelectionCheckboxes && "hidden sm:flex"
                )}
              >
                <AvatarFallback className="text-xs font-medium bg-muted">
                  {getInitials(avatarSource) || "?"}
                </AvatarFallback>
              </Avatar>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "text-sm truncate",
                      !message.isRead ? "font-semibold" : "font-medium"
                    )}
                  >
                    {displayName}
                  </span>

                  <div className="flex-1" />

                  {message.attachments.length > 0 && (
                    <span className="inline-flex items-center shrink-0 text-muted-foreground">
                      <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">Has attachments</span>
                    </span>
                  )}

                  <span className="text-xs text-muted-foreground font-mono shrink-0">
                    {formatDate(message.date)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  <span
                    className={cn(
                      "text-sm truncate min-w-0",
                      !message.isRead
                        ? "text-foreground font-medium"
                        : "text-muted-foreground"
                    )}
                  >
                    {subjectText}
                  </span>

                  {isSentRow &&
                    (() => {
                      const deliveryMeta = getDeliveryStatusMeta(
                        message.deliveryStatus,
                        message.deliveryBounceType
                      );
                      return (
                        <Badge
                          variant="outline"
                          data-testid={`delivery-badge-${deliveryMeta.status}`}
                          className={cn(
                            "inline-flex items-center gap-1 text-[11px] px-1.5 py-0 h-5 shrink-0 font-medium",
                            deliveryMeta.badgeClassName
                          )}
                        >
                          <DeliveryStatusIcon
                            status={deliveryMeta.status}
                            className="h-3 w-3 shrink-0"
                          />
                          <span className="sr-only">Delivery status: </span>
                          <span>{deliveryMeta.shortLabel}</span>
                        </Badge>
                      );
                    })()}

                  {(() => {
                    const resolvedLabels = resolveMessageDisplayLabels(
                      message,
                      labelsById
                    );
                    const visible = resolvedLabels.slice(0, 2);
                    const extraCount = resolvedLabels.length - visible.length;
                    return (
                      <>
                        {visible.map((label) => (
                          <Badge
                            key={label.key}
                            variant="outline"
                            className={cn(
                              "inline-flex items-center gap-1 text-[10px] px-1.5 py-0 h-4 shrink-0",
                              label.badgeClass
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 rounded-full shrink-0",
                                label.dotClass
                              )}
                              aria-hidden="true"
                            />
                            {label.name}
                          </Badge>
                        ))}
                        {extraCount > 0 && (
                          <Badge
                            variant="outline"
                            className="text-[10px] px-1.5 py-0 h-4 shrink-0 text-muted-foreground border-border"
                            aria-label={`${extraCount} more ${extraCount === 1 ? "label" : "labels"}`}
                          >
                            +{extraCount}
                          </Badge>
                        )}
                      </>
                    );
                  })()}
                </div>

                {!isCompact && (
                  <div className="text-xs text-muted-foreground truncate mt-0.5">
                    {truncate(message.snippet || "", 90)}
                  </div>
                )}
              </div>
            </Link>

            {/* Star control / indicator kept outside hover-only opacity wrapper so starred rows stay visible */}
            <div className="flex items-center gap-1 shrink-0 pt-0.5">
              {canMutate && onStar ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={cn(
                        "h-7 w-7 transition-opacity",
                        message.isStarred
                          ? "opacity-100"
                          : "sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                      )}
                      aria-label={
                        message.isStarred
                          ? `Unstar ${subjectText}`
                          : `Star ${subjectText}`
                      }
                      aria-pressed={message.isStarred}
                      onClick={() => onStar(message._id)}
                    >
                      <Star
                        className={cn(
                          "h-4 w-4",
                          message.isStarred
                            ? "fill-yellow-400 text-yellow-400"
                            : "text-muted-foreground"
                        )}
                        aria-hidden="true"
                      />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {message.isStarred ? "Unstar" : "Star"}
                  </TooltipContent>
                </Tooltip>
              ) : (
                message.isStarred && (
                  <span
                    className="inline-flex h-7 w-7 items-center justify-center"
                    aria-label="Starred"
                    role="img"
                  >
                    <Star
                      className="h-4 w-4 fill-yellow-400 text-yellow-400"
                      aria-hidden="true"
                    />
                  </span>
                )
              )}

              {/* Hover/focus-revealed secondary row actions (always visible on mobile touch) */}
              {canMutate && (
                <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                  {isTrashRow ? (
                    onRestore && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={`Restore ${subjectText}`}
                            onClick={() => onRestore(message._id)}
                          >
                            <RotateCcw
                              className="h-4 w-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Restore from Trash</TooltipContent>
                      </Tooltip>
                    )
                  ) : isSpamRow ? (
                    onNotSpam && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={`Mark ${subjectText} as not spam`}
                            onClick={() => onNotSpam(message._id)}
                          >
                            <ShieldCheck
                              className="h-4 w-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Not spam</TooltipContent>
                      </Tooltip>
                    )
                  ) : isSentRow ? null : isArchiveRow ? (
                    onUnarchive && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={`Move ${subjectText} to Inbox`}
                            onClick={() => onUnarchive(message._id)}
                          >
                            <ArchiveRestore
                              className="h-4 w-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Move to Inbox</TooltipContent>
                      </Tooltip>
                    )
                  ) : (
                    onArchive && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            aria-label={`Archive ${subjectText}`}
                            onClick={() => onArchive(message._id)}
                          >
                            <Archive
                              className="h-4 w-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Archive</TooltipContent>
                      </Tooltip>
                    )
                  )}

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`More actions for ${subjectText}`}
                      >
                        <MoreHorizontal
                          className="h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {onLabel && (
                        <DropdownMenuItem
                          onSelect={() => {
                            const rowLink =
                              linkRefs.current.get(message._id) ?? null;
                            onLabel(message, rowLink);
                          }}
                        >
                          <Tag
                            className="mr-2 h-4 w-4"
                            aria-hidden="true"
                          />
                          Labels…
                        </DropdownMenuItem>
                      )}
                      {canReply &&
                        onReply &&
                        !isTrashRow &&
                        !isSpamRow && (
                          <DropdownMenuItem
                            onSelect={() => onReply(message._id)}
                          >
                            <Reply
                              className="mr-2 h-4 w-4"
                              aria-hidden="true"
                            />
                            Reply
                          </DropdownMenuItem>
                        )}
                      {onMarkRead && (
                        <DropdownMenuItem
                          onSelect={() =>
                            onMarkRead(message._id, !message.isRead)
                          }
                        >
                          {message.isRead ? (
                            <>
                              <Mail
                                className="mr-2 h-4 w-4"
                                aria-hidden="true"
                              />
                              Mark as unread
                            </>
                          ) : (
                            <>
                              <MailOpen
                                className="mr-2 h-4 w-4"
                                aria-hidden="true"
                              />
                              Mark as read
                            </>
                          )}
                        </DropdownMenuItem>
                      )}
                      {isSpamRow && onNotSpam && (
                        <DropdownMenuItem
                          onSelect={() => onNotSpam(message._id)}
                        >
                          <ShieldCheck
                            className="mr-2 h-4 w-4"
                            aria-hidden="true"
                          />
                          Not spam
                        </DropdownMenuItem>
                      )}
                      {isTrashRow ? (
                        <>
                          {onRestore && (
                            <DropdownMenuItem
                              onSelect={() => onRestore(message._id)}
                            >
                              <RotateCcw
                                className="mr-2 h-4 w-4"
                                aria-hidden="true"
                              />
                              Restore from Trash
                            </DropdownMenuItem>
                          )}
                          {onDeletePermanent && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onSelect={() => onDeletePermanent(message._id)}
                                className="text-destructive focus:text-destructive"
                              >
                                <Trash
                                  className="mr-2 h-4 w-4"
                                  aria-hidden="true"
                                />
                                Delete permanently
                              </DropdownMenuItem>
                            </>
                          )}
                        </>
                      ) : (
                        onTrash && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() => onTrash(message._id)}
                              className="text-destructive focus:text-destructive"
                            >
                              <Trash
                                className="mr-2 h-4 w-4"
                                aria-hidden="true"
                              />
                              Move to Trash
                            </DropdownMenuItem>
                          </>
                        )
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
