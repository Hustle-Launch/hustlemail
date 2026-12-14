/**
 * Accessible message list component for displaying email message summaries.
 * Uses sibling `<Link>` + action controls (zero nested interactive elements),
 * render-time focusedIndex clamping, mobile-visible touch targets, readonly gating,
 * and Sent-folder recipient formatting.
 * @module components/mail/message-list
 */

"use client";

import { useState, useCallback, useEffect } from "react";
import Link from "next/link";
import {
  Star,
  Paperclip,
  MoreHorizontal,
  Archive,
  ArchiveRestore,
  RotateCcw,
  Trash,
  Mail,
  MailOpen,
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
import type { MailFolder, MailAddress } from "@/lib/convex-api";
import { buildMailRouteHref } from "@/lib/mail";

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
  onTrash?: (id: string) => void;
  onRestore?: (id: string) => void;
  onDeletePermanent?: (id: string) => void;
  onMarkRead?: (id: string, read: boolean) => void;
  onCompose?: () => void;
  onSearch?: () => void;
}

const labelColors: Record<string, string> = {
  work: "bg-blue-500/20 text-blue-500 dark:text-blue-400 border-blue-500/30",
  personal:
    "bg-green-500/20 text-green-600 dark:text-green-400 border-green-500/30",
  important: "bg-red-500/20 text-red-600 dark:text-red-400 border-red-500/30",
  updates:
    "bg-yellow-500/20 text-yellow-600 dark:text-yellow-400 border-yellow-500/30",
};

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
    message.from.name || message.from.address.split("@")[0] || message.from.address;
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
  onTrash,
  onRestore,
  onDeletePermanent,
  onMarkRead,
  onCompose,
  onSearch,
}: MessageListProps) {
  const [focusedIndex, setFocusedIndex] = useState(0);

  useEffect(() => {
    setFocusedIndex(0);
  }, [focusResetKey]);

  const safeFocusedIndex =
    messages.length === 0
      ? -1
      : Math.min(Math.max(0, focusedIndex), messages.length - 1);

  const handleNavigateUp = useCallback(() => {
    setFocusedIndex((i) => Math.max(0, Math.min(i, messages.length - 1) - 1));
  }, [messages.length]);

  const handleNavigateDown = useCallback(() => {
    setFocusedIndex((i) =>
      messages.length === 0 ? 0 : Math.min(messages.length - 1, i + 1)
    );
  }, [messages.length]);

  const handleOpen = useCallback(() => {
    if (safeFocusedIndex >= 0 && messages[safeFocusedIndex]) {
      onSelect?.(messages[safeFocusedIndex]._id);
    }
  }, [messages, safeFocusedIndex, onSelect]);

  const handleArchiveShortcut = useCallback(() => {
    if (!canMutate || safeFocusedIndex < 0) return;
    const target = messages[safeFocusedIndex];
    if (!target) return;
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

  useMailShortcuts({
    onNavigateUp: messages.length > 0 ? handleNavigateUp : undefined,
    onNavigateDown: messages.length > 0 ? handleNavigateDown : undefined,
    onOpen: messages.length > 0 && onSelect ? handleOpen : undefined,
    onArchive:
      canMutate && messages.length > 0 && (onArchive || onUnarchive)
        ? handleArchiveShortcut
        : undefined,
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
            onMouseEnter={() => setFocusedIndex(index)}
          >
            {/* Primary navigation link (sibling to action buttons — never nested!) */}
            <Link
              href={messageHref}
              onClick={() => onSelect?.(message._id)}
              onFocus={() => setFocusedIndex(index)}
              className="flex flex-1 items-start gap-3 min-w-0 focus-visible:outline-none focus-visible:underline"
            >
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

                  <div className="flex-1" />

                  {message.attachments.length > 0 && (
                    <Paperclip
                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      aria-label="Has attachments"
                    />
                  )}

                  <span className="text-xs text-muted-foreground font-mono shrink-0">
                    {formatDate(message.date)}
                  </span>
                </div>

                <div
                  className={cn(
                    "text-sm truncate mt-0.5",
                    !message.isRead
                      ? "text-foreground font-medium"
                      : "text-muted-foreground"
                  )}
                >
                  {subjectText}
                </div>

                {!isCompact && (
                  <div className="text-xs text-muted-foreground truncate mt-0.5">
                    {truncate(message.snippet || "", 90)}
                  </div>
                )}
              </div>
            </Link>

            {/* Row actions: always visible on mobile touch, hover/focus-revealed on sm+ */}
            {canMutate && (
              <div className="flex items-center gap-1 shrink-0 pt-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                {onStar && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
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
                )}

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
                ) : isArchiveRow ? (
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
                        onSelect={() => onMarkRead(message._id, !message.isRead)}
                      >
                        {message.isRead ? (
                          <>
                            <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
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
        );
      })}
    </div>
  );
}
