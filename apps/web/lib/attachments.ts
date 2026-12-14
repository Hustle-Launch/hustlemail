/**
 * Client/Next.js mirror of `convex/lib/attachments.ts` policy & header helpers so
 * `apps/web` stays self-contained (zero out-of-root `../../convex/*` imports).
 * Cross-runtime parity is verified by unit tests in `tests/convex.test.js`.
 */

export const MAX_OUTBOUND_ATTACHMENTS = 10;
export const MAX_SINGLE_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_TOTAL_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENT_FILENAME_CHARS = 255;

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const BIDI_CONTROL_RE = /[\u202a-\u202e\u2066-\u2069\u200e\u200f]/g;
const UNSAFE_FILENAME_RE = /[\u0000-\u001f\u007f"\\/;]/;
const MIME_TYPE_RE =
  /^[a-z0-9!#$&^_.+-]{1,64}\/[a-z0-9!#$&^_.+-]{1,64}$/i;
const SAFE_ATTACHMENT_DOWNLOAD_PATH_RE = /^\/api\/attachments\/[A-Za-z0-9_-]+\/\d+$/;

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
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/bmp",
  "image/avif",
  "application/zip",
  "application/x-zip-compressed",
  "application/gzip",
  "application/x-gzip",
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

export const ALLOWED_ATTACHMENT_ACCEPT = Object.keys(EXTENSION_TO_SAFE_MIME)
  .map((ext) => `.${ext}`)
  .join(",");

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
    if (CONTROL_CHAR_RE.test(raw)) return null;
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

export function hasDisallowedActiveContentSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength === 0) return false;

  if (bytes.byteLength >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return true;
  }
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    return true;
  }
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
  if (bytes.byteLength >= 2 && bytes[0] === 0x23 && bytes[1] === 0x21) {
    return true;
  }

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
        // ignore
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
            // ignore
          }
          return { ok: false, reason: "too_large" };
        }
        chunks.push(value);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore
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

export function buildAttachmentContentDisposition(rawFilename: string): string {
  const cleaned =
    (typeof rawFilename === "string" ? rawFilename : "attachment")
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

export function buildHardenedAttachmentDownloadHeaders(params: {
  filename: string;
  contentType: string;
  contentLength?: number;
  includeVary?: boolean;
}): Record<string, string> {
  const baseMime =
    typeof params.contentType === "string" &&
    !CONTROL_CHAR_RE.test(params.contentType)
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
 * Strictly validates auth-scoped relative attachment download paths (`/api/attachments/<id>/<index>`).
 * Rejects protocol-relative URLs, external origins, path traversal, and non-numeric indexes.
 */
export function toSafeAttachmentDownloadPath(
  raw: string | undefined | null
): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!SAFE_ATTACHMENT_DOWNLOAD_PATH_RE.test(trimmed)) return null;
  return trimmed;
}

export function formatAttachmentSkippedReason(
  reason: string | undefined
): string {
  switch (reason) {
    case "exceeds_size_limit":
      return "Too large to store";
    case "disallowed_type":
      return "Blocked file type";
    case "attachment_limit":
      return "Attachment limit exceeded";
    case "empty_file":
      return "Empty file";
    case "expired":
      return "Upload expired";
    case "download_failed":
      return "Unavailable";
    default:
      return "Metadata only";
  }
}
