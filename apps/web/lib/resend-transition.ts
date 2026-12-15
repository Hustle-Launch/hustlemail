/**
 * Client-safe, zero-PII state machine and bounded `localStorage` persistence for the
 * `/dashboard/settings` one-time "Fallback -> Resend Verified" transition prompt.
 *
 * Privacy, Security & Reliability Invariants:
 * - Zero PII stored: never stores domain names, emails, user IDs, or raw `resendDomainId`
 *   provider UUIDs in `localStorage`. Verification epochs and owner scope use non-reversible
 *   64-bit FNV-1a hex digests.
 * - Prototype-pollution safe (`Object.create(null)` + `Object.hasOwn`, rejects `__proto__`,
 *   `constructor`, `prototype`), strict primitive validation, capped at `MAX_RESEND_TRANSITION_ENTRIES`
 *   (100) with oldest-`updatedAt` eviction on both read and write.
 * - All `Storage` calls wrapped in `try/catch` (SSR, private mode, quota errors degrade cleanly
 *   to caller-supplied in-memory `Set`s without throwing).
 * - Diff-gated writes: skips `setItem` when no tracked fields changed (avoids synchronous writes
 *   on unrelated reactive domain patches like `dnsLastCheckedAt`).
 * - Scrubbed on sign-out and account switching via `scrubResendTransitionState` /
 *   `clearResendTransitionState` (preserving same-user page reloads via non-reversible `ownerHash`).
 */

import {
  hasVerifiedTestEmail,
  isDomainOnFallbackSending,
  isDomainSendReady,
  isEffectiveResendVerified,
  type TestEmailMode,
} from "@/lib/domains";

export const RESEND_TRANSITION_STORAGE_KEY =
  "hustlemail:resend_transition_state:v1" as const;
export const MAX_RESEND_TRANSITION_ENTRIES = 100;

const EPOCH_HEX_RE = /^[0-9a-f]{16}$/;
const DOMAIN_ID_MAX_LEN = 128;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PersistedResendTransitionEntry {
  seenFallbackAt?: number;
  toastedEpoch?: string;
  dismissedEpoch?: string;
  updatedAt: number;
}

export interface PersistedResendTransitionStore {
  ownerHash?: string;
  entries: Record<string, PersistedResendTransitionEntry>;
}

export interface ResendTransitionDomainInput {
  _id: string;
  name?: string;
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
  resendDomainId?: string | null;
  resendStatus?: string | null;
  resendLastVerifiedAt?: number | null;
  resendVerified?: boolean | null;
  lastTestEmailSentAt?: number | null;
  lastTestEmailMode?: TestEmailMode | null;
}

/**
 * Deterministic, non-reversible 64-bit (dual 32-bit FNV-1a) lowercase hex digest.
 * Used solely to avoid persisting raw `resendDomainId` provider UUIDs or Clerk `userId`s
 * in browser `localStorage`.
 */
export function fnv1aHex64(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

function isSafeDomainKey(key: string): boolean {
  return (
    typeof key === "string" &&
    key.length > 0 &&
    key.length <= DOMAIN_ID_MAX_LEN &&
    !FORBIDDEN_KEYS.has(key)
  );
}

function createEmptyEntries(): Record<string, PersistedResendTransitionEntry> {
  return Object.create(null) as Record<string, PersistedResendTransitionEntry>;
}

function pruneEntriesToCap(
  entries: Record<string, PersistedResendTransitionEntry>,
  maxEntries: number = MAX_RESEND_TRANSITION_ENTRIES
): Record<string, PersistedResendTransitionEntry> {
  const keys = Object.keys(entries);
  if (keys.length <= maxEntries) return entries;

  keys.sort((a, b) => {
    const diff = (entries[b]?.updatedAt ?? 0) - (entries[a]?.updatedAt ?? 0);
    return diff !== 0 ? diff : a.localeCompare(b);
  });

  const kept = createEmptyEntries();
  for (let i = 0; i < maxEntries && i < keys.length; i++) {
    const k = keys[i];
    kept[k] = entries[k];
  }
  return kept;
}

/**
 * Computes a non-reversible 16-char hex digest of a domain's current Resend verification epoch
 * (`${resendDomainId}:${resendLastVerifiedAt ?? 0}`). Returns `null` when the domain is not
 * Resend-verified or lacks a valid `resendDomainId`.
 */
export function computeResendVerificationEpochHash(
  domain: Pick<
    ResendTransitionDomainInput,
    "status" | "resendDomainId" | "resendStatus" | "resendLastVerifiedAt" | "resendVerified"
  > | null
): string | null {
  if (!domain || !isEffectiveResendVerified(domain)) return null;
  const rawId =
    typeof domain.resendDomainId === "string" ? domain.resendDomainId.trim() : "";
  if (!rawId) return null;
  const verifiedAt =
    typeof domain.resendLastVerifiedAt === "number" &&
    Number.isFinite(domain.resendLastVerifiedAt) &&
    domain.resendLastVerifiedAt > 0
      ? Math.floor(domain.resendLastVerifiedAt)
      : 0;
  return fnv1aHex64(`resend-epoch:v1:${rawId}:${verifiedAt}`);
}

export function computeOwnerScopeHash(userId: string | null | undefined): string | undefined {
  if (typeof userId !== "string" || !userId.trim()) return undefined;
  return fnv1aHex64(`owner-scope:v1:${userId.trim()}`);
}

/**
 * Reads and strictly validates the bounded transition store from `localStorage`.
 * Returns an empty null-prototype store on SSR, missing key, corrupted JSON, or storage errors.
 */
export function readResendTransitionStore(
  storage?: StorageLike | null
): PersistedResendTransitionStore {
  const target = storage === undefined ? getDefaultStorage() : storage;
  const empty: PersistedResendTransitionStore = { entries: createEmptyEntries() };
  if (!target) return empty;

  let raw: string | null = null;
  try {
    raw = target.getItem(RESEND_TRANSITION_STORAGE_KEY);
  } catch {
    return empty;
  }
  if (!raw || raw.length > 65_536) return empty;

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return empty;
    }
    const obj = parsed as Record<string, unknown>;
    const ownerHash =
      typeof obj.ownerHash === "string" && EPOCH_HEX_RE.test(obj.ownerHash)
        ? obj.ownerHash
        : undefined;

    const rawEntries = obj.entries;
    if (
      !rawEntries ||
      typeof rawEntries !== "object" ||
      Array.isArray(rawEntries)
    ) {
      return ownerHash ? { ownerHash, entries: createEmptyEntries() } : empty;
    }

    const entries = createEmptyEntries();
    for (const [key, val] of Object.entries(
      rawEntries as Record<string, unknown>
    )) {
      if (!isSafeDomainKey(key)) continue;
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const rec = val as Record<string, unknown>;
      const updatedAt =
        typeof rec.updatedAt === "number" &&
        Number.isFinite(rec.updatedAt) &&
        rec.updatedAt > 0
          ? Math.floor(rec.updatedAt)
          : 0;
      if (updatedAt <= 0) continue;

      const clean: PersistedResendTransitionEntry = { updatedAt };
      if (
        typeof rec.seenFallbackAt === "number" &&
        Number.isFinite(rec.seenFallbackAt) &&
        rec.seenFallbackAt > 0
      ) {
        clean.seenFallbackAt = Math.floor(rec.seenFallbackAt);
      }
      if (
        typeof rec.toastedEpoch === "string" &&
        EPOCH_HEX_RE.test(rec.toastedEpoch)
      ) {
        clean.toastedEpoch = rec.toastedEpoch;
      }
      if (
        typeof rec.dismissedEpoch === "string" &&
        EPOCH_HEX_RE.test(rec.dismissedEpoch)
      ) {
        clean.dismissedEpoch = rec.dismissedEpoch;
      }
      if (
        clean.seenFallbackAt !== undefined ||
        clean.toastedEpoch !== undefined ||
        clean.dismissedEpoch !== undefined
      ) {
        entries[key] = clean;
      }
    }

    return {
      ...(ownerHash ? { ownerHash } : {}),
      entries: pruneEntriesToCap(entries),
    };
  } catch {
    return empty;
  }
}

function serializeStore(store: PersistedResendTransitionStore): string {
  const plainEntries: Record<string, PersistedResendTransitionEntry> = {};
  const pruned = pruneEntriesToCap(store.entries);
  for (const key of Object.keys(pruned).sort()) {
    plainEntries[key] = pruned[key];
  }
  return JSON.stringify({
    ...(store.ownerHash ? { ownerHash: store.ownerHash } : {}),
    entries: plainEntries,
  });
}

export function writeResendTransitionStore(
  store: PersistedResendTransitionStore,
  storage?: StorageLike | null
): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return false;
  try {
    const nextSerialized = serializeStore(store);
    const prevSerialized = target.getItem(RESEND_TRANSITION_STORAGE_KEY);
    if (prevSerialized === nextSerialized) {
      return false;
    }
    target.setItem(RESEND_TRANSITION_STORAGE_KEY, nextSerialized);
    return true;
  } catch {
    return false;
  }
}

/**
 * Unconditionally removes all persisted Resend transition state from `localStorage`.
 */
export function clearResendTransitionState(storage?: StorageLike | null): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return;
  try {
    target.removeItem(RESEND_TRANSITION_STORAGE_KEY);
  } catch {
    // Ignore restricted storage errors
  }
}

/**
 * Shared-device scrubber matching `scrubLocalDraftBackups`:
 * - Without `keepUserId`: clears all Resend transition state immediately (sign-out).
 * - With `keepUserId`: clears only when existing state belongs to a different hashed owner,
 *   preserving state across normal reloads for the same signed-in user.
 */
export function scrubResendTransitionState(
  options?: { keepUserId?: string | null },
  storage?: StorageLike | null
): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return false;

  const keepHash = computeOwnerScopeHash(options?.keepUserId);
  if (!keepHash) {
    clearResendTransitionState(target);
    return true;
  }

  const current = readResendTransitionStore(target);
  const hasEntries = Object.keys(current.entries).length > 0;
  if (current.ownerHash && current.ownerHash !== keepHash) {
    clearResendTransitionState(target);
    return true;
  }
  if (!current.ownerHash && hasEntries) {
    // Legacy or unowned entries from before an account signed in: clear on shared device
    clearResendTransitionState(target);
    return true;
  }
  return false;
}

/**
 * Records fallback-sending observation for any domains currently in fallback mode.
 * Diff-gated: never calls `localStorage.setItem` unless at least one newly observed
 * fallback domain (or missing owner scope) actually updates the store.
 */
export function recordFallbackDomainsSeen(
  domains: readonly ResendTransitionDomainInput[],
  options?: {
    inMemoryFallbackIds?: Set<string>;
    ownerUserId?: string | null;
    nowMs?: number;
    storage?: StorageLike | null;
  }
): boolean {
  const nowMs = Math.floor(options?.nowMs ?? Date.now());
  const inMemory = options?.inMemoryFallbackIds;
  const fallbackIds: string[] = [];

  for (const domain of domains) {
    if (!isSafeDomainKey(domain._id)) continue;
    if (isDomainOnFallbackSending(domain)) {
      fallbackIds.push(domain._id);
      inMemory?.add(domain._id);
    }
  }

  if (fallbackIds.length === 0) return false;

  const store = readResendTransitionStore(options?.storage);
  const ownerHash = computeOwnerScopeHash(options?.ownerUserId);
  let changed = false;

  if (ownerHash && store.ownerHash !== ownerHash) {
    // Switching owner clears stale entries before recording new owner's domains
    if (store.ownerHash && store.ownerHash !== ownerHash) {
      store.entries = createEmptyEntries();
    }
    store.ownerHash = ownerHash;
    changed = true;
  }

  for (const domainId of fallbackIds) {
    const existing = Object.hasOwn(store.entries, domainId)
      ? store.entries[domainId]
      : undefined;
    if (existing && typeof existing.seenFallbackAt === "number" && existing.seenFallbackAt > 0) {
      continue;
    }
    store.entries[domainId] = {
      ...(existing ?? {}),
      seenFallbackAt: nowMs,
      updatedAt: nowMs,
    };
    changed = true;
  }

  if (!changed) return false;
  return writeResendTransitionStore(store, options?.storage);
}

export function markResendPromptToastShown(
  domainId: string,
  epochHash: string,
  options?: {
    inMemoryToastedKeys?: Set<string>;
    ownerUserId?: string | null;
    nowMs?: number;
    storage?: StorageLike | null;
  }
): boolean {
  if (!isSafeDomainKey(domainId) || !EPOCH_HEX_RE.test(epochHash)) return false;
  options?.inMemoryToastedKeys?.add(`${domainId}:${epochHash}`);

  const nowMs = Math.floor(options?.nowMs ?? Date.now());
  const store = readResendTransitionStore(options?.storage);
  const ownerHash = computeOwnerScopeHash(options?.ownerUserId);
  if (ownerHash) {
    if (store.ownerHash && store.ownerHash !== ownerHash) {
      store.entries = createEmptyEntries();
    }
    store.ownerHash = ownerHash;
  }

  const existing = Object.hasOwn(store.entries, domainId)
    ? store.entries[domainId]
    : undefined;
  if (existing?.toastedEpoch === epochHash) return false;

  store.entries[domainId] = {
    ...(existing ?? {}),
    toastedEpoch: epochHash,
    updatedAt: nowMs,
  };
  return writeResendTransitionStore(store, options?.storage);
}

export function markResendPromptDismissed(
  domainId: string,
  epochHash: string,
  options?: {
    inMemoryFallbackIds?: Set<string>;
    inMemoryToastedKeys?: Set<string>;
    ownerUserId?: string | null;
    nowMs?: number;
    storage?: StorageLike | null;
  }
): boolean {
  if (!isSafeDomainKey(domainId) || !EPOCH_HEX_RE.test(epochHash)) return false;
  options?.inMemoryFallbackIds?.delete(domainId);
  options?.inMemoryToastedKeys?.add(`${domainId}:${epochHash}`);

  const nowMs = Math.floor(options?.nowMs ?? Date.now());
  const store = readResendTransitionStore(options?.storage);
  const ownerHash = computeOwnerScopeHash(options?.ownerUserId);
  if (ownerHash) {
    if (store.ownerHash && store.ownerHash !== ownerHash) {
      store.entries = createEmptyEntries();
    }
    store.ownerHash = ownerHash;
  }

  const existing = Object.hasOwn(store.entries, domainId)
    ? store.entries[domainId]
    : undefined;
  const nextEntry: PersistedResendTransitionEntry = {
    toastedEpoch: epochHash,
    dismissedEpoch: epochHash,
    updatedAt: nowMs,
  };
  if (
    existing &&
    existing.seenFallbackAt === undefined &&
    existing.toastedEpoch === epochHash &&
    existing.dismissedEpoch === epochHash
  ) {
    return false;
  }
  store.entries[domainId] = nextEntry;
  return writeResendTransitionStore(store, options?.storage);
}

export function markResendPromptCompleted(
  domainId: string,
  epochHash: string,
  options?: {
    inMemoryFallbackIds?: Set<string>;
    inMemoryToastedKeys?: Set<string>;
    ownerUserId?: string | null;
    nowMs?: number;
    storage?: StorageLike | null;
  }
): boolean {
  return markResendPromptDismissed(domainId, epochHash, options);
}

export interface EvaluateResendVerifiedTransitionInput {
  domain: ResendTransitionDomainInput | null;
  mailboxes: ReadonlyArray<{ type: string }> | undefined;
  isAuthenticated: boolean;
  isProLoading: boolean;
  hasManagedOutbound: boolean;
  wasInvalidRequest: boolean;
  hasFallbackNotice: boolean;
  store: PersistedResendTransitionStore;
  inMemoryFallbackIds: ReadonlySet<string>;
  inMemoryToastedKeys: ReadonlySet<string>;
  inMemoryDismissedKeys: ReadonlySet<string>;
}

export interface EvaluateResendVerifiedTransitionResult {
  eligible: boolean;
  shouldShowBanner: boolean;
  shouldFireToast: boolean;
  epochHash: string | null;
  hadPriorFallbackTest: boolean;
  writableMailboxCount: number;
}

/**
 * Pure deterministic evaluator separating `shouldShowBanner` (persists across reloads until
 * explicit Dismiss or custom-domain test completion) from `shouldFireToast` (fires strictly once
 * per `(domainId, epochHash)`).
 */
export function evaluateResendVerifiedTransition(
  input: EvaluateResendVerifiedTransitionInput
): EvaluateResendVerifiedTransitionResult {
  const denied: EvaluateResendVerifiedTransitionResult = {
    eligible: false,
    shouldShowBanner: false,
    shouldFireToast: false,
    epochHash: null,
    hadPriorFallbackTest: false,
    writableMailboxCount: 0,
  };

  const {
    domain,
    mailboxes,
    isAuthenticated,
    isProLoading,
    hasManagedOutbound,
    wasInvalidRequest,
    hasFallbackNotice,
    store,
    inMemoryFallbackIds,
    inMemoryToastedKeys,
    inMemoryDismissedKeys,
  } = input;

  if (
    !domain ||
    !isSafeDomainKey(domain._id) ||
    !isAuthenticated ||
    isProLoading ||
    !hasManagedOutbound ||
    wasInvalidRequest ||
    hasFallbackNotice ||
    mailboxes === undefined
  ) {
    return denied;
  }

  if (domain.status === "suspended") return denied;
  if (!isDomainSendReady(domain)) return denied;
  if (!isEffectiveResendVerified(domain)) return denied;
  if (hasVerifiedTestEmail(domain)) return denied;

  const epochHash = computeResendVerificationEpochHash(domain);
  if (!epochHash) return denied;

  const entry = Object.hasOwn(store.entries, domain._id)
    ? store.entries[domain._id]
    : undefined;

  const hadPriorFallbackTest =
    typeof domain.lastTestEmailSentAt === "number" &&
    Number.isFinite(domain.lastTestEmailSentAt) &&
    domain.lastTestEmailSentAt > 0 &&
    domain.lastTestEmailMode === "fallback";

  const hasFallbackOrigin =
    inMemoryFallbackIds.has(domain._id) ||
    (typeof entry?.seenFallbackAt === "number" && entry.seenFallbackAt > 0) ||
    hadPriorFallbackTest;

  if (!hasFallbackOrigin) return denied;

  const epochKey = `${domain._id}:${epochHash}`;
  const isDismissed =
    entry?.dismissedEpoch === epochHash || inMemoryDismissedKeys.has(epochKey);
  const shouldShowBanner = !isDismissed;
  const alreadyToasted =
    entry?.toastedEpoch === epochHash || inMemoryToastedKeys.has(epochKey);
  const shouldFireToast = shouldShowBanner && !alreadyToasted;
  const writableMailboxCount = mailboxes.filter(
    (mb) => mb.type !== "alias"
  ).length;

  return {
    eligible: true,
    shouldShowBanner,
    shouldFireToast,
    epochHash,
    hadPriorFallbackTest,
    writableMailboxCount,
  };
}
