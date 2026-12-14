/**
 * Pure, testable client draft auto-save, offline `localStorage` backup/reconciliation,
 * empty-HTML normalization, and global sign-out scrubbing helpers.
 *
 * Privacy & Safety invariants:
 * - `bcc` is NEVER stored in `localStorage` (consistent with server `drafts` and Sent BCC privacy).
 * - All `localStorage` operations are SSR-safe (`typeof window !== "undefined"`) and wrapped
 *   in `try/catch` to survive private browsing / storage quota errors without crashing compose.
 * - Restored HTML from either Convex or `localStorage` is always sanitized through
 *   `sanitizeEmailHtml()` before entering TipTap.
 */

import type {
  DraftAttachmentItem,
  DraftComposeMode,
  DraftDetailItem,
} from "@/lib/convex-api";
import { sanitizeEmailHtml } from "@/lib/mail";

export const DRAFT_STORAGE_PREFIX = "hustlemail:draft:v1:";
export const DRAFT_AUTOSAVE_DEBOUNCE_MS = 1000;
export const DRAFT_LOCAL_MIRROR_THROTTLE_MS = 150;
export const MAX_LOCAL_DRAFT_BACKUPS_SCAN = 100;

export interface LocalDraftBackup {
  version: 1;
  userId: string;
  mailboxId: string;
  slotKey: string;
  composeKey: string;
  draftId?: string;
  mode: DraftComposeMode;
  sourceMessageId?: string;
  inReplyTo?: string;
  references?: string[];
  to: string;
  cc: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  attachments: DraftAttachmentItem[];
  baseRevision: number;
  dirty: boolean;
  updatedAt: number;
}

export type DraftSaveVisualState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; savedAt: number }
  | { kind: "offline"; savedAt: number }
  | { kind: "error"; message: string }
  | { kind: "conflict"; serverDraft: DraftDetailItem };

/**
 * Normalizes TipTap's empty document markup (`<p></p>`, `<p><br></p>`, whitespace)
 * into `""` so opening a blank Compose window never creates an empty server draft.
 */
export function normalizeDraftBodyHtml(rawHtml: string): string {
  if (typeof rawHtml !== "string") return "";
  const trimmed = rawHtml.trim();
  if (!trimmed) return "";
  const collapsed = trimmed
    .replace(/<p>\s*(?:<br\s*\/?>\s*)*<\/p>/gi, "")
    .replace(/&nbsp;/gi, " ")
    .trim();
  return collapsed.length === 0 ? "" : rawHtml;
}

export function isDraftEffectivelyEmpty(fields: {
  to: string;
  cc: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  attachments: ReadonlyArray<{ storageId?: string }>;
}): boolean {
  return (
    !fields.to.trim() &&
    !fields.cc.trim() &&
    !fields.subject.trim() &&
    !fields.bodyText.trim() &&
    !normalizeDraftBodyHtml(fields.bodyHtml) &&
    fields.attachments.length === 0
  );
}

/**
 * Deterministic content signature (used for no-op autosave suppression and rotating
 * the outbound `idempotencyKey` whenever the user edits fields after a 4xx/422 failure).
 */
export function buildDraftContentSignature(fields: {
  mailboxId: string;
  to: string;
  cc: string;
  bcc?: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  attachmentStorageIds: readonly string[];
}): string {
  return JSON.stringify({
    mailboxId: fields.mailboxId,
    to: fields.to,
    cc: fields.cc,
    ...(fields.bcc !== undefined ? { bcc: fields.bcc } : {}),
    subject: fields.subject,
    bodyHtml: normalizeDraftBodyHtml(fields.bodyHtml),
    bodyText: fields.bodyText,
    attachmentStorageIds: fields.attachmentStorageIds,
  });
}

export function buildDraftSlotKey(params: {
  draftId?: string | null;
  mode: DraftComposeMode;
  sourceMessageId?: string | null;
}): string {
  if (params.draftId?.trim()) {
    return `id:${params.draftId.trim()}`;
  }
  if (params.mode !== "new" && params.sourceMessageId?.trim()) {
    return `${params.mode}:${params.sourceMessageId.trim()}`;
  }
  return "new";
}

export function buildLocalDraftStorageKey(
  userId: string,
  mailboxId: string,
  slotKey: string
): string {
  return `${DRAFT_STORAGE_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(mailboxId)}:${encodeURIComponent(slotKey)}`;
}

function getSafeStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function parseLocalDraftBackup(raw: string | null): LocalDraftBackup | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LocalDraftBackup> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.version !== 1 ||
      typeof parsed.userId !== "string" ||
      typeof parsed.mailboxId !== "string" ||
      typeof parsed.slotKey !== "string" ||
      typeof parsed.composeKey !== "string" ||
      typeof parsed.to !== "string" ||
      typeof parsed.cc !== "string" ||
      typeof parsed.subject !== "string" ||
      typeof parsed.bodyHtml !== "string" ||
      typeof parsed.bodyText !== "string" ||
      typeof parsed.updatedAt !== "number" ||
      !Number.isFinite(parsed.updatedAt)
    ) {
      return null;
    }

    const mode: DraftComposeMode =
      parsed.mode === "reply" ||
      parsed.mode === "replyAll" ||
      parsed.mode === "forward"
        ? parsed.mode
        : "new";

    const attachments: DraftAttachmentItem[] = Array.isArray(parsed.attachments)
      ? parsed.attachments
          .filter(
            (a): a is DraftAttachmentItem =>
              Boolean(a) &&
              typeof a === "object" &&
              typeof a.storageId === "string" &&
              typeof a.filename === "string" &&
              typeof a.contentType === "string" &&
              typeof a.size === "number"
          )
          .slice(0, 10)
          .map((a) => ({
            storageId: a.storageId,
            filename: a.filename,
            contentType: a.contentType,
            size: a.size,
            ...(a.missing ? { missing: true } : {}),
          }))
      : [];

    // Explicitly reconstruct without any unknown/bcc keys
    return {
      version: 1,
      userId: parsed.userId,
      mailboxId: parsed.mailboxId,
      slotKey: parsed.slotKey,
      composeKey: parsed.composeKey,
      ...(typeof parsed.draftId === "string" && parsed.draftId.trim()
        ? { draftId: parsed.draftId.trim() }
        : {}),
      mode,
      ...(typeof parsed.sourceMessageId === "string" &&
      parsed.sourceMessageId.trim()
        ? { sourceMessageId: parsed.sourceMessageId.trim() }
        : {}),
      ...(typeof parsed.inReplyTo === "string" && parsed.inReplyTo.trim()
        ? { inReplyTo: parsed.inReplyTo.trim() }
        : {}),
      ...(Array.isArray(parsed.references)
        ? {
            references: parsed.references
              .filter((r): r is string => typeof r === "string" && r.trim().length > 0)
              .slice(0, 20),
          }
        : {}),
      to: parsed.to.slice(0, 4096),
      cc: parsed.cc.slice(0, 4096),
      subject: parsed.subject.slice(0, 998),
      bodyHtml: parsed.bodyHtml,
      bodyText: parsed.bodyText,
      attachments,
      baseRevision:
        typeof parsed.baseRevision === "number" &&
        Number.isFinite(parsed.baseRevision) &&
        parsed.baseRevision >= 0
          ? Math.floor(parsed.baseRevision)
          : 0,
      dirty: Boolean(parsed.dirty),
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Persists a sanitized local draft backup (strictly excluding BCC).
 */
export function saveLocalDraftBackup(
  backup: Omit<LocalDraftBackup, "version">,
  storage?: Storage | null
): boolean {
  const store = getSafeStorage(storage);
  if (!store || !backup.userId || !backup.mailboxId || !backup.slotKey) {
    return false;
  }

  const key = buildLocalDraftStorageKey(
    backup.userId,
    backup.mailboxId,
    backup.slotKey
  );
  // Explicitly construct allowlisted payload so BCC can never slip into localStorage
  const payload: LocalDraftBackup = {
    version: 1,
    userId: backup.userId,
    mailboxId: backup.mailboxId,
    slotKey: backup.slotKey,
    composeKey: backup.composeKey,
    ...(backup.draftId ? { draftId: backup.draftId } : {}),
    mode: backup.mode,
    ...(backup.sourceMessageId
      ? { sourceMessageId: backup.sourceMessageId }
      : {}),
    ...(backup.inReplyTo ? { inReplyTo: backup.inReplyTo } : {}),
    ...(backup.references ? { references: backup.references } : {}),
    to: backup.to.slice(0, 4096),
    cc: backup.cc.slice(0, 4096),
    subject: backup.subject.slice(0, 998),
    bodyHtml: backup.bodyHtml,
    bodyText: backup.bodyText,
    attachments: backup.attachments.slice(0, 10).map((a) => ({
      storageId: a.storageId,
      filename: a.filename,
      contentType: a.contentType,
      size: a.size,
      ...(a.missing ? { missing: true } : {}),
    })),
    baseRevision: Math.max(0, Math.floor(backup.baseRevision)),
    dirty: Boolean(backup.dirty),
    updatedAt: backup.updatedAt,
  };

  try {
    store.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadLocalDraftBackup(
  userId: string,
  mailboxId: string,
  slotKey: string,
  storage?: Storage | null
): LocalDraftBackup | null {
  const store = getSafeStorage(storage);
  if (!store || !userId || !mailboxId || !slotKey) return null;
  try {
    const key = buildLocalDraftStorageKey(userId, mailboxId, slotKey);
    return parseLocalDraftBackup(store.getItem(key));
  } catch {
    return null;
  }
}

export function clearLocalDraftBackup(
  userId: string,
  mailboxId: string,
  slotKey: string,
  storage?: Storage | null
): void {
  const store = getSafeStorage(storage);
  if (!store || !userId || !mailboxId || !slotKey) return;
  try {
    store.removeItem(buildLocalDraftStorageKey(userId, mailboxId, slotKey));
  } catch {
    // ignore storage errors
  }
}

/**
 * Lists unsynced local backups for a specific user & mailbox (used on `/mail/drafts`
 * so an offline-created draft that never reached Convex yet is still visible & resumable).
 */
export function listLocalDraftBackupsForMailbox(
  userId: string,
  mailboxId: string,
  storage?: Storage | null
): LocalDraftBackup[] {
  const store = getSafeStorage(storage);
  if (!store || !userId || !mailboxId) return [];
  const prefix = `${DRAFT_STORAGE_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(mailboxId)}:`;
  const results: LocalDraftBackup[] = [];
  try {
    const len = Math.min(store.length, MAX_LOCAL_DRAFT_BACKUPS_SCAN);
    for (let i = 0; i < len; i++) {
      const k = store.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const parsed = parseLocalDraftBackup(store.getItem(k));
      if (parsed && parsed.userId === userId && parsed.mailboxId === mailboxId) {
        results.push(parsed);
      }
    }
  } catch {
    return [];
  }
  return results.sort((a, b) => b.updatedAt - a.updatedAt);
}

/**
 * Scrubs ALL `hustlemail:draft:v1:*` keys (called globally on sign-out) or all keys
 * not belonging to `activeUserId` (called when switching accounts on a shared device).
 */
export function scrubLocalDraftBackups(
  options: { keepUserId?: string | null } = {},
  storage?: Storage | null
): number {
  const store = getSafeStorage(storage);
  if (!store) return 0;
  const keepPrefix = options.keepUserId
    ? `${DRAFT_STORAGE_PREFIX}${encodeURIComponent(options.keepUserId)}:`
    : null;
  const toRemove: string[] = [];
  try {
    const len = Math.min(store.length, 500);
    for (let i = 0; i < len; i++) {
      const k = store.key(i);
      if (!k || !k.startsWith(DRAFT_STORAGE_PREFIX)) continue;
      if (!keepPrefix || !k.startsWith(keepPrefix)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      store.removeItem(k);
    }
  } catch {
    return 0;
  }
  return toRemove.length;
}

export interface SanitizedRestoredDraft {
  draftId?: string;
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
  attachments: DraftAttachmentItem[];
  revision: number;
  updatedAt: number;
}

export type DraftReconciliationResult =
  | { action: "none" }
  | { action: "use_server"; draft: SanitizedRestoredDraft }
  | { action: "use_local_flush"; draft: SanitizedRestoredDraft }
  | {
      action: "conflict";
      localDraft: SanitizedRestoredDraft;
      serverDraft: SanitizedRestoredDraft;
    };

export function sanitizeRestoredDraftHtml(rawHtml: string): string {
  const normalized = normalizeDraftBodyHtml(rawHtml);
  if (!normalized) return "";
  return sanitizeEmailHtml(normalized);
}

/**
 * Pure reconciliation between a Convex server draft and a local offline backup on reload/mount:
 * - Never returns raw unsanitized HTML (runs `sanitizeEmailHtml` on every branch).
 * - If local backup is dirty and based on the same (or no) server revision -> `use_local_flush`
 *   (restores offline edits immediately and flushes to Convex once online).
 * - If local backup is dirty AND server revision advanced on another device -> `conflict`
 *   (lets user choose "Keep my version" or "Load latest").
 * - Otherwise prefers the server draft when present.
 */
export function reconcileDraftState(
  serverDraft: DraftDetailItem | null | undefined,
  localBackup: LocalDraftBackup | null | undefined
): DraftReconciliationResult {
  const sanitizeServer = (d: DraftDetailItem): SanitizedRestoredDraft => ({
    draftId: d._id,
    composeKey: d.composeKey,
    mode: d.mode,
    sourceMessageId: d.sourceMessageId,
    inReplyTo: d.inReplyTo,
    references: d.references,
    to: d.to,
    cc: d.cc,
    subject: d.subject,
    bodyHtml: sanitizeRestoredDraftHtml(d.bodyHtml),
    bodyText: d.bodyText,
    attachments: d.attachments,
    revision: d.revision,
    updatedAt: d.updatedAt,
  });

  const sanitizeLocal = (b: LocalDraftBackup): SanitizedRestoredDraft => ({
    draftId: b.draftId,
    composeKey: b.composeKey,
    mode: b.mode,
    sourceMessageId: b.sourceMessageId,
    inReplyTo: b.inReplyTo,
    references: b.references,
    to: b.to,
    cc: b.cc,
    subject: b.subject,
    bodyHtml: sanitizeRestoredDraftHtml(b.bodyHtml),
    bodyText: b.bodyText,
    attachments: b.attachments,
    revision: b.baseRevision,
    updatedAt: b.updatedAt,
  });

  if (!serverDraft && !localBackup) {
    return { action: "none" };
  }

  if (!serverDraft && localBackup) {
    if (
      isDraftEffectivelyEmpty({
        to: localBackup.to,
        cc: localBackup.cc,
        subject: localBackup.subject,
        bodyText: localBackup.bodyText,
        bodyHtml: localBackup.bodyHtml,
        attachments: localBackup.attachments,
      })
    ) {
      return { action: "none" };
    }
    return {
      action: "use_local_flush",
      draft: sanitizeLocal(localBackup),
    };
  }

  if (serverDraft && !localBackup) {
    return {
      action: "use_server",
      draft: sanitizeServer(serverDraft),
    };
  }

  // Both serverDraft and localBackup exist
  const server = serverDraft!;
  const local = localBackup!;

  if (!local.dirty) {
    return {
      action: "use_server",
      draft: sanitizeServer(server),
    };
  }

  // Local has unsaved offline edits
  if (server.revision > local.baseRevision && local.baseRevision > 0) {
    return {
      action: "conflict",
      localDraft: sanitizeLocal(local),
      serverDraft: sanitizeServer(server),
    };
  }

  if (local.updatedAt >= server.updatedAt) {
    return {
      action: "use_local_flush",
      draft: {
        ...sanitizeLocal(local),
        draftId: server._id,
        revision: server.revision,
      },
    };
  }

  return {
    action: "use_server",
    draft: sanitizeServer(server),
  };
}

export function formatDraftRelativeTime(
  timestampMs: number,
  nowMs: number = Date.now()
): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function generateClientDraftKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `draft_${crypto.randomUUID().replace(/-/g, "")}`;
  }
  return `draft_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function generateSendIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `send_${crypto.randomUUID().replace(/-/g, "")}`;
  }
  return `send_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}
