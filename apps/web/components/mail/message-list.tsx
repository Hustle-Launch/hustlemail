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
  MailFolder,
  MailAddress,
} from "@/lib/convex-api";
import { buildMailRouteHref, getDeliveryStatusMeta } from "@/lib/mail";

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
  attachments: { filename: string }[];
}

export interface MessageListProps {
  messages: MessageListItem[];
  mailboxId?: string | null;
  folder?: MailFolder;
  showRecipients?: boolean;
  density?: "comfortable" | "compact";
  canMutate?: boolean;
  focusResetKey?: string;
  selectedId?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  onSelect?: (id: string) => void;
  onStar?: (id: string) => void;
  onArchive?: (id: string) => void;
  onUnarchive?: (id: string) => void;
  onNotSpam?: (id: string) => void;
  onTrash?: (id: string) => void;
  onRestore?: (id: string) => void;
  onDeletePermanent?: (id: string) => void;
  onMarkRead?: (id: string, read: boolean) => void;
  onCompose?: () => void;
  onSearch?: () => void;
}

const labelColors: Record<string, string> = {
  work: "bg-blue-500/20 text-blue-300 border-blue-500/40",
  personal: "bg-green-500/20 text-green-300 border-green-500/40",
  important: "bg-red-500/20 text-red-300 border-red-500/40",
  updates: "bg-yellow-500/20 text-yellow-300 border-yellow-500/40",
};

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
  showRecipients = false,
  density = "comfortable",
  canMutate = true,
  focusResetKey,
  selectedId,
  emptyTitle = "No messages",
  emptyDescription = "This folder is empty.",
  emptyAction,
  onSelect,
  onStar,
  onArchive,
  onUnarchive,
  onNotSpam,
  onTrash,
  onRestore,
  onDeletePermanent,
  onMarkRead,
  onCompose,
  onSearch,
}: MessageListProps) {
  const [focusedIndex, setFocusedIndex] = useState(0);
  const linkRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());

  useEffect(() => {
    setFocusedIndex(0);
  }, [focusResetKey]);

  const safeFocusedIndex =
    messages.length === 0
      ? -1
      : Math.min(Math.max(0, focusedIndex), messages.length - 1);

  const focusRowAtIndex = useCallback(
    (nextIndex: number) => {
      setFocusedIndex(nextIndex);
      const target = messages[nextIndex];
      if (!target) return;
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
    const base = Math.min(Math.max(0, focusedIndex), messages.length - 1);
    focusRowAtIndex(Math.max(0, base - 1));
  }, [focusedIndex, messages.length, focusRowAtIndex]);

  const handleNavigateDown = useCallback(() => {
    if (messages.length === 0) return;
    const base = Math.min(Math.max(0, focusedIndex), messages.length - 1);
    focusRowAtIndex(Math.min(messages.length - 1, base + 1));
  }, [focusedIndex, messages.length, focusRowAtIndex]);

  const handleOpen = useCallback(() => {
    if (safeFocusedIndex >= 0 && messages[safeFocusedIndex]) {
      onSelect?.(messages[safeFocusedIndex]._id);
    }
  }, [messages, safeFocusedIndex, onSelect]);

  const handleArchiveShortcut = useCallback(() => {
    if (!canMutate || safeFocusedIndex < 0) return;
    const target = messages[safeFocusedIndex];
    if (!target || target.isTrashed || target.isSent || target.isSpam) return;
    if (folder === "sent" || folder === "spam" || folder === "trash") return;
    if (folder === "archive" || target.isArchived) {
      onUnarchive?.(target._id);
    } else {
      onArchive?.(target._id);
    }
  }, [canMutate, folder, messages, safeFocusedIndex, onArchive, onUnarchive]);

  const handleStarShortcut = useCallback(() => {
    if (!canMutate || safeFocusedIndex < 0) return;
    const target = messages[safeFocusedIndex];
    if (target) onStar?.(target._id);
  }, [canMutate, messages, safeFocusedIndex, onStar]);

  const handleDeleteShortcut = useCallback(() => {
    if (!canMutate || safeFocusedIndex < 0) return;
    const target = messages[safeFocusedIndex];
    if (!target) return;
    if (folder === "trash" || target.isTrashed) {
      onDeletePermanent?.(target._id);
    } else {
      onTrash?.(target._id);
    }
  }, [
    canMutate,
    folder,
    messages,
    safeFocusedIndex,
    onTrash,
    onDeletePermanent,
  ]);

  const handleMarkReadShortcut = useCallback(() => {
    if (!canMutate || safeFocusedIndex < 0) return;
    const target = messages[safeFocusedIndex];
    if (target) onMarkRead?.(target._id, !target.isRead);
  }, [canMutate, messages, safeFocusedIndex, onMarkRead]);

  const allowArchiveShortcut =
    canMutate &&
    messages.length > 0 &&
    folder !== "sent" &&
    folder !== "spam" &&
    folder !== "trash" &&
    Boolean(onArchive || onUnarchive);

  useMailShortcuts({
    onNavigateUp: messages.length > 0 ? handleNavigateUp : undefined,
    onNavigateDown: messages.length > 0 ? handleNavigateDown : undefined,
    onOpen: messages.length > 0 && onSelect ? handleOpen : undefined,
    onArchive: allowArchiveShortcut ? handleArchiveShortcut : undefined,
    onStar:
      canMutate && messages.length > 0 && onStar
        ? handleStarShortcut
        : undefined,
    onDelete:
      canMutate && messages.length > 0 && (onTrash || onDeletePermanent)
        ? handleDeleteShortcut
        : undefined,
    onMarkRead:
      canMutate && messages.length > 0 && onMarkRead
        ? handleMarkReadShortcut
        : undefined,
    onCompose,
    onSearch,
  });

  if (messages.length === 0) {
    return (
      <div
        data-testid={`mail-empty-${folder}`}
        className="flex flex-col items-center justify-center min-h-[320px] h-full text-center p-8"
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
            className={cn(
              "message-row group flex items-start gap-2 transition-colors hover:bg-muted/40",
              isCompact ? "px-3 py-2" : "px-4 py-3.5",
              !message.isRead && "bg-accent/30",
              isFocused && "ring-2 ring-inset ring-primary/40",
              isSelected && "selected"
            )}
          >
            {/* Primary navigation link (native <Link> preserves Cmd/Ctrl+Click; sibling to row actions) */}
            <Link
              ref={(el) => {
                if (el) {
                  linkRefs.current.set(message._id, el);
                } else {
                  linkRefs.current.delete(message._id);
                }
              }}
              href={messageHref}
              onFocus={() => setFocusedIndex(index)}
              className="flex flex-1 items-start gap-3 min-w-0 focus-visible:outline-none focus-visible:underline"
            >
              {!message.isRead && <span className="sr-only">Unread: </span>}
              <Avatar
                className={cn("shrink-0", isCompact ? "h-7 w-7" : "h-9 w-9")}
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

                  {message.labels.slice(0, 2).map((label) => (
                    <Badge
                      key={label}
                      variant="outline"
                      className={cn(
                        "text-[10px] px-1.5 py-0 h-4 shrink-0",
                        labelColors[label.toLowerCase()] || "border-border"
                      )}
                    >
                      {label}
                    </Badge>
                  ))}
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
