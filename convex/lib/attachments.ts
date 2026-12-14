/**
 * Pure, testable Convex File Storage attachment policy, SSRF/MIME/header hardening,
 * pending-upload ownership & anti-hijacking handlers, and auth-scoped download authorization.
 *
 * Security & Reliability invariants:
 * - Zero `.collect()` calls; all DB reads are indexed and strictly bounded.
 * - ZERO `ctx.storage.getUrl` calls (no public CDN URLs anywhere).
 * - Strict size/count/type caps: max 10 outbound files (10 inbound stored), 5 MB single file
 *   (clamped by `Math.min(5 MB, domain.config.maxAttachmentSize)`), 10 MB total per message.
 * - Blocks executable/script/HTML/SVG extensions + active-content magic bytes.
 * - Anti-hijacking & anti-delete-oracle: `registerPendingAttachment` checks existing
 *   `storedAttachments.by_storage_id` AND verifies `metadata._creationTime` within the 1h
 *   upload TTL BEFORE ever calling `ctx.storage.delete`.
 * - Hardened download headers on every response: `Content-Disposition: attachment` (ASCII +
 *   RFC 5987, BiDi/control-char stripped), `X-Content-Type-Options: nosniff`,
 *   `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: private, no-store`,
 *   `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
 */

import { MutationCtx, QueryCtx } from "../_generated/server";
import { Id } from "../_generated/dataModel";
import {
  requireIdentity,
  requireMailboxAccess,
  resolveMailboxAccess,
} from "./auth";
import { isDomainDkimVerified } from "./dkim_shared";
import { isValidPublicDomainName } from "./domains";
import { STORAGE_DELETE_BATCH_SIZE } from "./limits";

export const MAX_OUTBOUND_ATTACHMENTS = 10;
export const MAX_INBOUND_STORED_ATTACHMENTS = 10;
export const MAX_SINGLE_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_TOTAL_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENT_FILENAME_CHARS = 255;
export const MAX_PENDING_ATTACHMENTS_PER_MAILBOX = 25;
export const PENDING_ATTACHMENT_TTL_MS = 2 * 60 * 60 * 1000;
export const UPLOAD_REGISTRATION_WINDOW_MS = 60 * 60 * 1000;
export const CLAIM_PENDING_EXTEND_MS = 30 * 60 * 1000;

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const BIDI_CONTROL_RE = /[\u202a-\u202e\u2066-\u2069\u200e\u200f]/g;
const UNSAFE_FILENAME_RE = /[\u0000-\u001f\u007f"\\/;]/;
const MIME_TYPE_RE =
  /^[a-z0-9!#$&^_.+-]{1,64}\/[a-z0-9!#$&^_.+-]{1,64}$/i;

export const BLOCKED_ATTACHMENT_EXTENSIONS = new Set([
  "exe",
  "dll",
  "bat",
  "cmd",
  "com",
  "msi",
  "msp",
  "scr",
  "pif",
  "vbs",
  "vbe",
  "js",
  "jse",
  "mjs",
  "cjs",
  "wsf",
  "wsh",
  "ps1",
  "psm1",
  "psd1",
  "sh",
  "bash",
  "zsh",
  "csh",
  "ksh",
  "app",
  "dmg",
  "pkg",
  "deb",
  "rpm",
  "jar",
  "war",
  "ear",
  "hta",
  "cpl",
  "reg",
  "lnk",
  "iso",
  "img",
  "html",
  "htm",
  "xhtml",
  "shtml",
  "mhtml",
  "svg",
  "svgz",
  "swf",
  "xml",
  "xsl",
  "xslt",
  "php",
  "phtml",
  "asp",
  "aspx",
  "jsp",
  "py",
  "rb",
  "pl",
]);

export const ALLOWED_ATTACHMENT_MIME_TYPES = new Set([
  // Documents & text
  "application/pdf",
  "text/plain",
  "text/csv",
  "text/markdown",
  "text/calendar",
  "application/rtf",
  "text/rtf",
  "application/json",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.oasis.opendocument.spreadsheet",
  "application/vnd.oasis.opendocument.presentation",
  // Safe raster images (explicitly NO image/svg+xml)
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/bmp",
  "image/avif",
  // Archives
  "application/zip",
  "application/x-zip-compressed",
  "application/gzip",
  "application/x-gzip",
  // Audio / Video
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/ogg",
  "video/mp4",
  "video/webm",
]);

export const EXTENSION_TO_SAFE_MIME: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  md: "text/markdown",
  markdown: "text/markdown",
  ics: "text/calendar",
  rtf: "application/rtf",
  json: "application/json",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  avif: "image/avif",
  zip: "application/zip",
  gz: "application/gzip",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  webm: "video/webm",
};

export function clampEffectiveSingleAttachmentMax(
  domainMaxBytes?: number | null
): number {
  if (
    typeof domainMaxBytes === "number" &&
    Number.isFinite(domainMaxBytes) &&
    domainMaxBytes >= 1
  ) {
    return Math.min(MAX_SINGLE_ATTACHMENT_BYTES, Math.floor(domainMaxBytes));
  }
  return MAX_SINGLE_ATTACHMENT_BYTES;
}

/**
 * Extracts normalized lowercase extension from a filename after stripping
 * trailing dots/spaces (defends against `evil.exe.` or `evil.exe   `).
 */
export function extractNormalizedExtension(filename: string): string {
  const stripped = filename.replace(/[\s.]+$/, "");
  const lastDot = stripped.lastIndexOf(".");
  if (lastDot <= 0 || lastDot >= stripped.length - 1) return "";
  return stripped.slice(lastDot + 1).toLowerCase();
}

export function sanitizeAttachmentFilename(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const noBidi = raw.replace(BIDI_CONTROL_RE, "");
  const trimmed = noBidi.trim();
  if (
    !trimmed ||
    trimmed.length > MAX_ATTACHMENT_FILENAME_CHARS ||
    UNSAFE_FILENAME_RE.test(trimmed) ||
    trimmed === "." ||
    trimmed === ".."
  ) {
    return null;
  }
  return trimmed;
}

export type AttachmentPolicyFailureCode =
  | "invalid_filename"
  | "empty_file"
  | "exceeds_size_limit"
  | "disallowed_type";

export type AttachmentPolicyResult =
  | {
      ok: true;
      filename: string;
      contentType: string;
      size: number;
    }
  | {
      ok: false;
      code: AttachmentPolicyFailureCode;
      error: string;
    };

/**
 * Strict shared attachment policy validator for both inbound and outbound files.
 */
export function validateAttachmentPolicy(input: {
  filename: string;
  contentType?: string | null;
  storageContentType?: string | null;
  size: number;
  maxSingleBytes?: number;
  allowZeroBytes?: boolean;
}): AttachmentPolicyResult {
  const filename = sanitizeAttachmentFilename(input.filename);
  if (!filename) {
    return {
      ok: false,
      code: "invalid_filename",
      error: "Invalid attachment filename",
    };
  }

  if (
    typeof input.size !== "number" ||
    !Number.isFinite(input.size) ||
    !Number.isInteger(input.size) ||
    input.size < 0
  ) {
    return {
      ok: false,
      code: "empty_file",
      error: "Invalid attachment size",
    };
  }

  if (!input.allowZeroBytes && input.size <= 0) {
    return {
      ok: false,
      code: "empty_file",
      error: "Empty attachments are not allowed",
    };
  }

  const maxSingle = clampEffectiveSingleAttachmentMax(input.maxSingleBytes);
  if (input.size > maxSingle) {
    const mb = (maxSingle / (1024 * 1024)).toFixed(
      maxSingle % (1024 * 1024) === 0 ? 0 : 1
    );
    return {
      ok: false,
      code: "exceeds_size_limit",
      error: `Attachment exceeds ${mb} MB per-file limit`,
    };
  }

  const ext = extractNormalizedExtension(filename);
  if (ext && BLOCKED_ATTACHMENT_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      code: "disallowed_type",
      error: `File type .${ext} is not allowed for security reasons`,
    };
  }

  const parseMime = (raw: string | null | undefined): string | null => {
    if (typeof raw !== "string") return "";
    if (CONTROL_CHAR_RE.test(raw)) return null; // Reject CRLF/control header injection
    const base = raw.split(";")[0].trim().toLowerCase();
    if (!base) return "";
    if (!MIME_TYPE_RE.test(base)) return null;
    return base;
  };

  const declaredMime = parseMime(input.contentType);
  const storageMime = parseMime(input.storageContentType);
  if (declaredMime === null || storageMime === null) {
    return {
      ok: false,
      code: "disallowed_type",
      error: "Invalid attachment contentType",
    };
  }

  // Reject if either client or storage explicitly declared a disallowed non-generic MIME
  for (const candidate of [declaredMime, storageMime]) {
    if (
      candidate &&
      candidate !== "application/octet-stream" &&
      !ALLOWED_ATTACHMENT_MIME_TYPES.has(candidate)
    ) {
      return {
        ok: false,
        code: "disallowed_type",
        error: `Attachment content type "${candidate}" is not allowed`,
      };
    }
  }

  let canonicalMime =
    (declaredMime && declaredMime !== "application/octet-stream"
      ? declaredMime
      : storageMime && storageMime !== "application/octet-stream"
        ? storageMime
        : "") || "";

  if (!canonicalMime) {
    if (ext && Object.prototype.hasOwnProperty.call(EXTENSION_TO_SAFE_MIME, ext)) {
      canonicalMime = EXTENSION_TO_SAFE_MIME[ext];
    } else {
      return {
        ok: false,
        code: "disallowed_type",
        error: "Unsupported attachment file type",
      };
    }
  }

  if (!ALLOWED_ATTACHMENT_MIME_TYPES.has(canonicalMime)) {
    return {
      ok: false,
      code: "disallowed_type",
      error: `Attachment content type "${canonicalMime}" is not allowed`,
    };
  }

  return {
    ok: true,
    filename,
    contentType: canonicalMime,
    size: input.size,
  };
}

const asciiDecoder = new TextDecoder("latin1");

/**
 * Inspects leading bytes of an attachment to reject disguised executables (PE/ELF/Mach-O/shebang)
 * or active HTML/SVG/script payloads even if renamed with an allowed extension.
 */
export function hasDisallowedActiveContentSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength === 0) return false;

  // Windows PE executable ("MZ")
  if (bytes.byteLength >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return true;
  }
  // ELF executable (\x7fELF)
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    return true;
  }
  // Mach-O binary headers (32/64/universal)
  if (bytes.byteLength >= 4) {
    const b0 = bytes[0];
    const b1 = bytes[1];
    const b2 = bytes[2];
    const b3 = bytes[3];
    const isMachO =
      (b0 === 0xcf && b1 === 0xfa && b2 === 0xed && b3 === 0xfe) ||
      (b0 === 0xce && b1 === 0xfa && b2 === 0xed && b3 === 0xfe) ||
      (b0 === 0xfe && b1 === 0xed && b2 === 0xfa && (b3 === 0xcf || b3 === 0xce)) ||
      (b0 === 0xca && b1 === 0xfe && b2 === 0xba && b3 === 0xbe);
    if (isMachO) return true;
  }
  // Shell script shebang ("#!")
  if (bytes.byteLength >= 2 && bytes[0] === 0x23 && bytes[1] === 0x21) {
    return true;
  }

  // Leading text probe (strip UTF-8 BOM & leading whitespace) for disguised HTML/SVG/script
  const probeSlice = bytes.subarray(0, Math.min(bytes.byteLength, 512));
  const head = asciiDecoder
    .decode(probeSlice)
    .replace(/^\u00ef\u00bb\u00bf/, "")
    .trimStart()
    .toLowerCase();

  if (
    head.startsWith("<!doctype html") ||
    head.startsWith("<html") ||
    head.startsWith("<svg") ||
    head.startsWith("<script") ||
    (head.startsWith("<?xml") &&
      (head.includes("<svg") || head.includes("<html") || head.includes("<script")))
  ) {
    return true;
  }

  return false;
}

/**
 * Streams a Response body into chunks without exceeding `maxBytes` and without
 * creating a duplicate contiguous `Uint8Array` copy (protects 64 MiB V8 isolates).
 */
export async function readBoundedChunks(
  source: Pick<Response, "headers" | "body" | "arrayBuffer">,
  maxBytes: number
): Promise<
  | { ok: true; chunks: Uint8Array[]; totalBytes: number }
  | { ok: false; reason: "too_large" }
> {
  const safeMax = Math.max(0, Math.floor(maxBytes));
  const contentLengthRaw = source.headers.get("content-length");
  if (contentLengthRaw !== null) {
    const declared = Number.parseInt(contentLengthRaw.trim(), 10);
    if (Number.isFinite(declared) && declared > safeMax) {
      try {
        await source.body?.cancel();
      } catch {
        // ignore cancel error
      }
      return { ok: false, reason: "too_large" };
    }
  }

  if (source.body && typeof source.body.getReader === "function") {
    const reader = source.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        totalBytes += value.byteLength;
        if (totalBytes > safeMax) {
          try {
            await reader.cancel();
          } catch {
            // ignore cancel error
          }
          return { ok: false, reason: "too_large" };
        }
        chunks.push(value);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore release error
      }
    }
    return { ok: true, chunks, totalBytes };
  }

  const buf = await source.arrayBuffer();
  if (buf.byteLength > safeMax) {
    return { ok: false, reason: "too_large" };
  }
  const arr = new Uint8Array(buf);
  return {
    ok: true,
    chunks: arr.byteLength > 0 ? [arr] : [],
    totalBytes: arr.byteLength,
  };
}

const BLOCKED_SSRF_HOSTS = new Set([
  "metadata.goog",
  "metadata.google.internal",
  "metadata.azure.com",
  "instance-data.ec2.internal",
]);

/**
 * Strict SSRF guard for inbound Resend attachment download URLs.
 * Enforces `https:`, rejects userinfo, non-443 ports, IPv4/IPv6 literals,
 * single-label hosts, reserved TLDs (via `isValidPublicDomainName`), and cloud metadata hosts.
 */
export function isSafeAttachmentFetchUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096 || CONTROL_CHAR_RE.test(trimmed)) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port !== "" && parsed.port !== "443") return false;

  const host = parsed.hostname.replace(/\.+$/, "").toLowerCase();
  if (!host || BLOCKED_SSRF_HOSTS.has(host)) return false;
  if (host.endsWith(".nip.io") || host.endsWith(".sslip.io") || host.endsWith(".xip.io")) {
    return false;
  }

  return isValidPublicDomainName(host);
}

/**
 * Builds an injection-safe RFC 5987 + ASCII fallback `Content-Disposition: attachment` header.
 * Strips control chars, quotes, slashes, semicolons, and Unicode BiDi override code points.
 */
export function buildAttachmentContentDisposition(rawFilename: string): string {
  const cleaned = (typeof rawFilename === "string" ? rawFilename : "attachment")
    .replace(BIDI_CONTROL_RE, "")
    .replace(/[\u0000-\u001f\u007f"\\/;]/g, "_")
    .trim()
    .slice(0, MAX_ATTACHMENT_FILENAME_CHARS) || "attachment";

  const asciiFallback =
    cleaned
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/["\\/;]/g, "_")
      .trim() || "attachment";

  const encodedUtf8 = encodeURIComponent(cleaned).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

/**
 * Returns hardened download headers for both Convex `httpAction` and Next.js proxy responses.
 * Forces `application/octet-stream` if `contentType` is outside the strict safe MIME allowlist.
 */
export function buildHardenedAttachmentDownloadHeaders(params: {
  filename: string;
  contentType: string;
  contentLength?: number;
  includeVary?: boolean;
}): Record<string, string> {
  const baseMime =
    typeof params.contentType === "string" && !CONTROL_CHAR_RE.test(params.contentType)
      ? params.contentType.split(";")[0].trim().toLowerCase()
      : "";
  const safeContentType = ALLOWED_ATTACHMENT_MIME_TYPES.has(baseMime)
    ? baseMime
    : "application/octet-stream";

  const headers: Record<string, string> = {
    "Content-Type": safeContentType,
    "Content-Disposition": buildAttachmentContentDisposition(params.filename),
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
  };

  if (
    typeof params.contentLength === "number" &&
    Number.isFinite(params.contentLength) &&
    params.contentLength >= 0
  ) {
    headers["Content-Length"] = String(Math.floor(params.contentLength));
  }

  if (params.includeVary) {
    headers.Vary = "Cookie, Authorization";
  }

  return headers;
}

/**
 * Deletes a Convex `_storage` blob ONLY if zero `storedAttachments` rows still reference it
 * and the blob still exists in `_storage` (never throws on already-deleted blobs).
 */
export async function deleteStorageBlobIfUnreferenced(
  ctx: MutationCtx,
  storageId: Id<"_storage">
): Promise<boolean> {
  const remainingRef = await ctx.db
    .query("storedAttachments")
    .withIndex("by_storage_id", (q) => q.eq("storageId", storageId))
    .first();

  if (remainingRef) return false;

  const exists = await ctx.db.system.get(storageId);
  if (!exists) return false;

  await ctx.storage.delete(storageId);
  return true;
}

/**
 * Pure testable handler for `attachments:generateUploadUrl`.
 * Enforces member RBAC, non-alias mailbox, active domain, and 25-pending/mailbox cap
 * BEFORE minting an upload URL.
 */
export async function generateAttachmentUploadUrlHandler(
  ctx: MutationCtx,
  args: { mailboxId: Id<"mailboxes"> }
): Promise<{ uploadUrl: string; maxSingleBytes: number; maxTotalBytes: number }> {
  const { mailbox, domain } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot upload attachments");
  }
  if (domain.status !== "active") {
    throw new Error("Domain must be active and verified before uploading attachments");
  }
  if (!isDomainDkimVerified(domain)) {
    throw new Error(
      "Domain DKIM DNS record must be verified before uploading attachments"
    );
  }

  const existingPending = await ctx.db
    .query("storedAttachments")
    .withIndex("by_mailbox_status", (q) =>
      q.eq("mailboxId", args.mailboxId).eq("status", "pending")
    )
    .take(MAX_PENDING_ATTACHMENTS_PER_MAILBOX);

  if (existingPending.length >= MAX_PENDING_ATTACHMENTS_PER_MAILBOX) {
    throw new Error(
      `Too many pending attachments (maximum ${MAX_PENDING_ATTACHMENTS_PER_MAILBOX} per mailbox)`
    );
  }

  const uploadUrl = await ctx.storage.generateUploadUrl();
  return {
    uploadUrl,
    maxSingleBytes: clampEffectiveSingleAttachmentMax(
      domain.config?.maxAttachmentSize
    ),
    maxTotalBytes: MAX_TOTAL_ATTACHMENT_BYTES,
  };
}

/**
 * Pure testable handler for `attachments:registerPendingAttachment`.
 * - Enforces member RBAC, non-alias mailbox, active domain, and 25-pending cap FIRST.
 * - Anti-hijacking & anti-delete-oracle: checks `storedAttachments.by_storage_id` AND
 *   verifies `metadata._creationTime` is within 1h upload TTL BEFORE any validation/delete.
 * - Validates server-verified `metadata.size`, filename, extension, and MIME allowlist;
 *   deletes the freshly uploaded blob immediately if policy validation fails.
 */
export async function registerPendingAttachmentHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    storageId: Id<"_storage">;
    filename: string;
    contentType?: string;
  },
  nowMs: number = Date.now()
): Promise<{
  storageId: Id<"_storage">;
  filename: string;
  contentType: string;
  size: number;
}> {
  const { identity, mailbox, domain } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot upload attachments");
  }
  if (domain.status !== "active") {
    throw new Error("Domain must be active and verified before uploading attachments");
  }
  if (!isDomainDkimVerified(domain)) {
    throw new Error(
      "Domain DKIM DNS record must be verified before uploading attachments"
    );
  }

  const existingPending = await ctx.db
    .query("storedAttachments")
    .withIndex("by_mailbox_status", (q) =>
      q.eq("mailboxId", args.mailboxId).eq("status", "pending")
    )
    .take(MAX_PENDING_ATTACHMENTS_PER_MAILBOX);

  if (existingPending.length >= MAX_PENDING_ATTACHMENTS_PER_MAILBOX) {
    throw new Error(
      `Too many pending attachments (maximum ${MAX_PENDING_ATTACHMENTS_PER_MAILBOX} per mailbox)`
    );
  }

  // Anti-hijack check BEFORE touching or deleting storage
  const alreadyRegistered = await ctx.db
    .query("storedAttachments")
    .withIndex("by_storage_id", (q) => q.eq("storageId", args.storageId))
    .first();

  if (alreadyRegistered) {
    throw new Error("Attachment storage identifier is already registered");
  }

  const metadata = await ctx.db.system.get(args.storageId);
  if (!metadata) {
    throw new Error("Uploaded attachment not found in storage");
  }

  // Reject stale/untracked legacy blobs outside the upload registration window WITHOUT deleting
  const creationTime =
    typeof metadata._creationTime === "number" &&
    Number.isFinite(metadata._creationTime)
      ? metadata._creationTime
      : 0;
  if (
    creationTime <= 0 ||
    nowMs - creationTime > UPLOAD_REGISTRATION_WINDOW_MS ||
    creationTime > nowMs + 5 * 60 * 1000
  ) {
    throw new Error("Upload session expired. Please upload the file again.");
  }

  const effectiveMaxSingle = clampEffectiveSingleAttachmentMax(
    domain.config?.maxAttachmentSize
  );

  const policy = validateAttachmentPolicy({
    filename: args.filename,
    contentType: args.contentType,
    storageContentType: metadata.contentType,
    size: metadata.size,
    maxSingleBytes: effectiveMaxSingle,
    allowZeroBytes: false,
  });

  if (!policy.ok) {
    // Safe to delete: verified unregistered + freshly uploaded within registration window
    try {
      await ctx.storage.delete(args.storageId);
    } catch {
      // ignore if already gone
    }
    throw new Error(policy.error);
  }

  await ctx.db.insert("storedAttachments", {
    domainId: mailbox.domainId,
    mailboxId: args.mailboxId,
    storageId: args.storageId,
    uploadedByClerkId: identity.subject,
    direction: "outbound",
    filename: policy.filename,
    contentType: policy.contentType,
    size: policy.size,
    status: "pending",
    createdAt: nowMs,
    expiresAt: nowMs + PENDING_ATTACHMENT_TTL_MS,
  });

  return {
    storageId: args.storageId,
    filename: policy.filename,
    contentType: policy.contentType,
    size: policy.size,
  };
}

/**
 * Pure testable handler for `attachments:deletePendingAttachment`.
 * Deletes a user's own pending OR draft compose attachment and its unreferenced `_storage` blob.
 * When detaching from a saved draft, verifies live member RBAC & draft ownership, removes the
 * `storageId` from the draft's attachments, bumps `revision`, and returns `draftRevision` so the
 * client autosave coordinator stays in sync without spurious self-conflicts.
 */
export async function deletePendingAttachmentHandler(
  ctx: MutationCtx,
  args: { storageId: Id<"_storage"> },
  nowMs: number = Date.now()
): Promise<{ success: true; draftRevision?: number }> {
  const identity = await requireIdentity(ctx);

  const row = await ctx.db
    .query("storedAttachments")
    .withIndex("by_storage_id", (q) => q.eq("storageId", args.storageId))
    .first();

  if (
    !row ||
    (row.status !== "pending" && row.status !== "draft") ||
    row.direction !== "outbound" ||
    row.uploadedByClerkId !== identity.subject
  ) {
    throw new Error("Unauthorized: Pending attachment not found or access denied");
  }

  let draftRevision: number | undefined;
  if (row.status === "draft") {
    const access = await resolveMailboxAccess(
      ctx,
      identity.subject,
      row.mailboxId,
      "member"
    );
    if (!access.allowed || !access.mailbox || access.mailbox.type === "alias") {
      throw new Error("Unauthorized: Pending attachment not found or access denied");
    }

    if (row.draftId) {
      const draft = await ctx.db.get(row.draftId);
      if (draft) {
        if (draft.ownerClerkId !== identity.subject) {
          throw new Error(
            "Unauthorized: Pending attachment not found or access denied"
          );
        }
        const filtered = draft.attachments.filter(
          (att) => att.storageId !== row.storageId
        );
        const nextRevision = draft.revision + 1;
        await ctx.db.patch(draft._id, {
          attachments: filtered,
          revision: nextRevision,
          updatedAt: nowMs,
        });
        draftRevision = nextRevision;
      }
    }
  }

  await ctx.db.delete(row._id);
  await deleteStorageBlobIfUnreferenced(ctx, row.storageId);
  return draftRevision !== undefined
    ? { success: true, draftRevision }
    : { success: true };
}

/**
 * Internal handler registering a freshly stored inbound `_storage` blob as a short-lived
 * `pending` `storedAttachments` row immediately after `ctx.storage.store()` so isolate
 * crashes never leak storage. Does NOT enforce the user compose 25-pending cap.
 */
export async function registerInboundPendingBlobHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    mailboxId: Id<"mailboxes">;
    storageId: Id<"_storage">;
    filename: string;
    contentType: string;
    size: number;
  },
  nowMs: number = Date.now()
): Promise<{ id: Id<"storedAttachments"> }> {
  const id = await ctx.db.insert("storedAttachments", {
    domainId: args.domainId,
    mailboxId: args.mailboxId,
    storageId: args.storageId,
    direction: "inbound",
    filename: args.filename,
    contentType: args.contentType,
    size: args.size,
    status: "pending",
    createdAt: nowMs,
    expiresAt: nowMs + PENDING_ATTACHMENT_TTL_MS,
  });
  return { id };
}

/**
 * Internal handler cleaning up unattached inbound pending blobs on partial failure/dedupe.
 */
export async function releaseUnattachedInboundBlobsHandler(
  ctx: MutationCtx,
  args: { storageIds: Id<"_storage">[] }
): Promise<{ deleted: number }> {
  let deleted = 0;
  const seen = new Set<Id<"_storage">>();
  for (const sid of args.storageIds.slice(0, STORAGE_DELETE_BATCH_SIZE)) {
    if (seen.has(sid)) continue;
    seen.add(sid);
    const rows = await ctx.db
      .query("storedAttachments")
      .withIndex("by_storage_id", (q) => q.eq("storageId", sid))
      .take(10);
    // Only remove pending inbound rows (never touch an already-attached row)
    for (const row of rows) {
      if (row.status === "pending" && row.direction === "inbound") {
        await ctx.db.delete(row._id);
      }
    }
    const blobRemoved = await deleteStorageBlobIfUnreferenced(ctx, sid);
    if (blobRemoved) deleted += 1;
  }
  return { deleted };
}

/**
 * Pure testable handler for `internal.attachments.authorizeMessageAttachmentDownload`.
 * Enforces mailbox access (`readonly`/`member`/`owner`), cross-checks `storedAttachments`
 * tenant/message binding, and returns `null` uniformly on any invalid/unauthorized request.
 */
export async function authorizeMessageAttachmentDownloadHandler(
  ctx: QueryCtx,
  args: {
    clerkId: string;
    messageId: string;
    index: number;
  }
): Promise<{
  storageId: Id<"_storage">;
  filename: string;
  contentType: string;
  size: number;
} | null> {
  if (
    !args.clerkId ||
    typeof args.messageId !== "string" ||
    !Number.isInteger(args.index) ||
    args.index < 0 ||
    args.index >= 50
  ) {
    return null;
  }

  const normalizedMessageId = ctx.db.normalizeId(
    "messages",
    args.messageId.trim()
  );
  if (!normalizedMessageId) return null;

  const message = await ctx.db.get(normalizedMessageId);
  if (!message) return null;

  const access = await resolveMailboxAccess(
    ctx,
    args.clerkId,
    message.mailboxId
  );
  if (!access.allowed || !access.mailbox || !access.domain) {
    return null;
  }

  const att = message.attachments?.[args.index];
  if (!att || !att.storageId) return null;

  // Cross-check storedAttachments binding (prevents cross-tenant or unattached blob reads)
  const storedRow = await ctx.db
    .query("storedAttachments")
    .withIndex("by_storage_id", (q) => q.eq("storageId", att.storageId!))
    .first();

  if (storedRow) {
    if (
      storedRow.status !== "attached" ||
      storedRow.messageId !== message._id ||
      storedRow.mailboxId !== message.mailboxId ||
      storedRow.domainId !== message.domainId
    ) {
      return null;
    }
  }

  return {
    storageId: att.storageId,
    filename: att.filename,
    contentType: att.contentType,
    size: att.size,
  };
}

/**
 * Pure testable handler for `internal.attachments.claimPendingAttachmentForSend`.
 * Re-verifies member RBAC, non-alias mailbox, active domain, pending ownership,
 * and expiry; bumps `expiresAt` (+30 min) so the hourly cron cannot delete the blob
 * between `POST /api/send` and `recordSentMessage`. Returns `null` uniformly on denial.
 */
export async function claimPendingAttachmentForSendHandler(
  ctx: MutationCtx,
  args: {
    clerkId: string;
    mailboxId: string;
    storageId: string;
  },
  nowMs: number = Date.now()
): Promise<{
  storageId: Id<"_storage">;
  filename: string;
  contentType: string;
  size: number;
  maxSingleBytes: number;
} | null> {
  if (!args.clerkId || !args.mailboxId || !args.storageId) return null;

  const normalizedMailboxId = ctx.db.normalizeId(
    "mailboxes",
    args.mailboxId.trim()
  );
  const normalizedStorageId = ctx.db.system.normalizeId(
    "_storage",
    args.storageId.trim()
  );
  if (!normalizedMailboxId || !normalizedStorageId) return null;

  const access = await resolveMailboxAccess(
    ctx,
    args.clerkId,
    normalizedMailboxId,
    "member"
  );
  if (
    !access.allowed ||
    !access.mailbox ||
    !access.domain ||
    access.mailbox.type === "alias" ||
    access.domain.status !== "active" ||
    !isDomainDkimVerified(access.domain)
  ) {
    return null;
  }

  const row = await ctx.db
    .query("storedAttachments")
    .withIndex("by_storage_id", (q) => q.eq("storageId", normalizedStorageId))
    .first();

  if (
    !row ||
    (row.status !== "pending" && row.status !== "draft") ||
    row.direction !== "outbound" ||
    row.mailboxId !== normalizedMailboxId ||
    row.domainId !== access.domain._id ||
    row.uploadedByClerkId !== args.clerkId
  ) {
    return null;
  }

  if (
    row.status === "pending" &&
    typeof row.expiresAt === "number" &&
    row.expiresAt <= nowMs
  ) {
    return null;
  }

  // Extend expiresAt on pending rows to safely outlive the 10-minute deliveryReceipt TTL + retries
  if (row.status === "pending") {
    const extendedExpiry = Math.max(
      row.expiresAt ?? 0,
      nowMs + CLAIM_PENDING_EXTEND_MS
    );
    if (extendedExpiry !== row.expiresAt) {
      await ctx.db.patch(row._id, { expiresAt: extendedExpiry });
    }
  }

  return {
    storageId: row.storageId,
    filename: row.filename,
    contentType: row.contentType,
    size: row.size,
    maxSingleBytes: clampEffectiveSingleAttachmentMax(
      access.domain.config?.maxAttachmentSize
    ),
  };
}
