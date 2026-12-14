/**
 * Pure, testable client-safe webmail helpers:
 * - Mailbox resolution (excluding forwarding aliases from Web Mail)
 * - Dual-layer email HTML sanitizer (browser DOMParser + character-by-character state-machine tokenizer)
 * - Hardened sandboxed iframe srcDoc builder with strict CSP
 * - Safe URL validation (`isSafeHttpUrl`, `isSafeMailHref`) with zero base-URL relative bypasses
 * - Reply / Reply-All / Forward builders with HTML escaping (zero raw bodyHtml injection)
 * - Compose recipient, draft, attachment, and stack-safe base64 helpers
 * - Search operator parsing and client-side summary filtering
 * - Actionable `/api/send` error mapping (401/403/400/413/502/503/500)
 */

import type {
  AccessibleMailboxItem,
  DeliveryBounceType,
  DeliveryStatus,
  MailAddress,
  MessageFullItem,
  MessageSummaryItem,
  OutboundQueueStatus,
} from "@/lib/convex-api";
import {
  MAX_ATTACHMENT_FILENAME_CHARS,
  MAX_OUTBOUND_ATTACHMENTS,
  MAX_SINGLE_ATTACHMENT_BYTES,
  MAX_TOTAL_ATTACHMENT_BYTES,
  clampEffectiveSingleAttachmentMax,
  validateAttachmentPolicy,
} from "@/lib/attachments";
import { validateEmailAddress } from "@/lib/domains";

export const MAX_COMPOSE_RECIPIENTS = 50;
export const MAX_COMPOSE_SUBJECT_CHARS = 998;
export const MAX_COMPOSE_BODY_BYTES = 256 * 1024;
export const MAX_COMPOSE_ATTACHMENTS = MAX_OUTBOUND_ATTACHMENTS;
export const MAX_COMPOSE_SINGLE_ATTACHMENT_BYTES = MAX_SINGLE_ATTACHMENT_BYTES;
export const MAX_COMPOSE_ATTACHMENT_BYTES = MAX_TOTAL_ATTACHMENT_BYTES;
export { MAX_ATTACHMENT_FILENAME_CHARS };

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const MIME_TYPE_RE =
  /^[a-z0-9!#$&^_.+-]{1,64}\/[a-z0-9!#$&^_.+-]{1,64}$/i;

const ALLOWED_EMAIL_TAGS = new Set([
  "p",
  "br",
  "div",
  "span",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "code",
  "pre",
  "blockquote",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "a",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "caption",
]);

const VOID_EMAIL_TAGS = new Set(["br", "hr"]);

const STRIP_SUBTREE_TAGS = new Set([
  "script",
  "style",
  "svg",
  "math",
  "noscript",
  "template",
  "textarea",
  "title",
  "xmp",
  "iframe",
  "object",
  "embed",
  "applet",
  "form",
  "input",
  "button",
  "select",
  "option",
  "optgroup",
  "meta",
  "link",
  "base",
  "head",
  "img",
  "picture",
  "source",
  "video",
  "audio",
  "canvas",
  "portal",
  "noembed",
  "noframes",
  "plaintext",
]);

/** Non-nesting HTML5 rawtext/RCDATA tags whose inner tokens must not increment skipDepth. */
const NON_NESTING_SKIP_TAGS = new Set([
  "script",
  "style",
  "textarea",
  "title",
  "xmp",
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
]);

const LEGACY_NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  nbsp: " ",
};

const STRICT_NAMED_ENTITIES: Record<string, string> = {
  ...LEGACY_NAMED_ENTITIES,
  apos: "'",
  colon: ":",
  tab: "\t",
  newline: "\n",
};

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeHtmlEntities(raw: string): string {
  return raw.replace(
    /&(?:#x([0-9a-fA-F]{1,6})|#([0-9]{1,7})|([a-zA-Z]{2,16}))(;?)/g,
    (
      match,
      hex: string | undefined,
      dec: string | undefined,
      name: string | undefined,
      semi: string,
      offset: number,
      full: string
    ) => {
      if (hex) {
        const cp = Number.parseInt(hex, 16);
        if (Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff) {
          try {
            return String.fromCodePoint(cp);
          } catch {
            return "";
          }
        }
        return "";
      }
      if (dec) {
        const cp = Number.parseInt(dec, 10);
        if (Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff) {
          try {
            return String.fromCodePoint(cp);
          } catch {
            return "";
          }
        }
        return "";
      }
      if (name) {
        const key = name.toLowerCase();
        if (semi === ";") {
          if (key in STRICT_NAMED_ENTITIES) return STRICT_NAMED_ENTITIES[key];
          return match;
        }
        // Without a trailing semicolon, decode ONLY HTML5 legacy named character references
        // and never when immediately followed by `=` or alphanumeric (protects URL query params).
        if (key in LEGACY_NAMED_ENTITIES) {
          const nextChar = full[offset + match.length] ?? "";
          if (!nextChar || !/[a-zA-Z0-9=]/.test(nextChar)) {
            return LEGACY_NAMED_ENTITIES[key];
          }
        }
      }
      return match;
    }
  );
}

function normalizeAndValidateUrl(
  raw: string,
  allowedProtocols: ReadonlySet<string>,
  options: { decodeEntities?: boolean } = {}
): string | null {
  if (typeof raw !== "string") return null;
  const decoded = options.decodeEntities ? decodeHtmlEntities(raw) : raw;
  // Strip ASCII control chars and leading/trailing whitespace before URL parsing
  const cleaned = decoded.replace(/[\u0000-\u001f\u007f]+/g, "").trim();
  if (!cleaned || cleaned.startsWith("//")) return null;

  let parsed: URL;
  try {
    // No base URL: rejects relative paths and protocol-relative bypasses cleanly
    parsed = new URL(cleaned);
  } catch {
    return null;
  }

  if (!allowedProtocols.has(parsed.protocol.toLowerCase())) {
    return null;
  }

  return parsed.href;
}

const HTTP_PROTOCOLS = new Set(["http:", "https:"]);
const MAIL_HREF_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/** Strictly allows absolute `http:` or `https:` URLs (no base URL, no `//`, no `javascript:`/`data:`). */
export function isSafeHttpUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  return normalizeAndValidateUrl(raw, HTTP_PROTOCOLS) !== null;
}

/** Returns normalized absolute `http:`/`https:` URL or `null`. */
export function toSafeHttpUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  return normalizeAndValidateUrl(raw, HTTP_PROTOCOLS);
}

/** Strictly allows absolute `http:`, `https:`, or `mailto:` URLs (used for email links and TipTap Link). */
export function isSafeMailHref(raw: string | undefined | null): boolean {
  if (!raw) return false;
  return normalizeAndValidateUrl(raw, MAIL_HREF_PROTOCOLS) !== null;
}

export function toSafeMailHref(
  raw: string | undefined | null,
  options?: { decodeEntities?: boolean }
): string | null {
  if (!raw) return null;
  return normalizeAndValidateUrl(raw, MAIL_HREF_PROTOCOLS, options);
}

const OUTBOUND_HEADER_ID_RE = /^[\x21-\x7e]{1,998}$/;

/**
 * Validates and normalizes an RFC 5322 Message-ID header value for `In-Reply-To`/`References`
 * prior to outbound dispatch so malformed inbound IDs never cause post-delivery save failures.
 */
export function sanitizeOutboundHeaderMessageId(
  raw: string | undefined | null
): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !OUTBOUND_HEADER_ID_RE.test(trimmed)) return undefined;
  return trimmed;
}

export function buildOutboundReferences(
  existingReferences: readonly string[] | undefined,
  inReplyTo: string | undefined
): string[] | undefined {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of existingReferences ?? []) {
    const clean = sanitizeOutboundHeaderMessageId(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  const cleanReply = sanitizeOutboundHeaderMessageId(inReplyTo);
  if (cleanReply && !seen.has(cleanReply)) {
    seen.add(cleanReply);
    out.push(cleanReply);
  }
  if (out.length === 0) return undefined;
  const trimmed = out.slice(-20);
  // Keep total joined header safely within 4096 chars
  let total = 0;
  const bounded: string[] = [];
  for (let i = trimmed.length - 1; i >= 0; i--) {
    const nextLen = trimmed[i].length + (bounded.length > 0 ? 1 : 0);
    if (total + nextLen > 4096) break;
    total += nextLen;
    bounded.unshift(trimmed[i]);
  }
  return bounded.length > 0 ? bounded : undefined;
}

function serializeDomNode(node: Node): string {
  if (node.nodeType === 3) {
    // TEXT_NODE
    return escapeHtml(node.nodeValue ?? "");
  }
  if (node.nodeType !== 1) {
    // Ignore comments, processing instructions, doctypes, etc.
    return "";
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (STRIP_SUBTREE_TAGS.has(tag)) {
    return "";
  }

  let inner = "";
  for (let i = 0; i < el.childNodes.length; i++) {
    inner += serializeDomNode(el.childNodes[i]);
  }

  if (!ALLOWED_EMAIL_TAGS.has(tag)) {
    return inner;
  }

  if (VOID_EMAIL_TAGS.has(tag)) {
    return `<${tag}>`;
  }

  if (tag === "a") {
    const rawHref = el.getAttribute("href");
    const safeHref = toSafeMailHref(rawHref);
    if (!safeHref) {
      return `<span>${inner}</span>`;
    }
    return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer nofollow">${inner}</a>`;
  }

  return `<${tag}>${inner}</${tag}>`;
}

/**
 * Character-by-character state-machine HTML sanitizer fallback for SSR/Node/Bun
 * (no regex tag stripping). Tracks open allowlisted tags and skips entire subtrees
 * of dangerous containers (script, style, svg, math, noscript, template, textarea,
 * title, xmp, iframe, object, embed, form, etc.).
 */
function sanitizeEmailHtmlWithTokenizer(html: string): string {
  const len = html.length;
  let i = 0;
  let out = "";
  const openStack: string[] = [];
  let skipTag: string | null = null;
  let skipDepth = 0;

  while (i < len) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      if (!skipTag) {
        out += escapeHtml(decodeHtmlEntities(html.slice(i)));
      }
      break;
    }

    if (lt > i && !skipTag) {
      out += escapeHtml(decodeHtmlEntities(html.slice(i, lt)));
    }

    // HTML comment: <!-- ... -->
    if (html.startsWith("<!--", lt)) {
      const endComment = html.indexOf("-->", lt + 4);
      i = endComment === -1 ? len : endComment + 3;
      continue;
    }

    // Doctype / CDATA / processing instruction: <! ... > or <? ... >
    const nextChar = html[lt + 1];
    if (nextChar === "!" || nextChar === "?") {
      const gt = html.indexOf(">", lt + 2);
      i = gt === -1 ? len : gt + 1;
      continue;
    }

    // Parse tag start: <[/]tagName ... >
    let pos = lt + 1;
    let isClosing = false;
    if (html[pos] === "/") {
      isClosing = true;
      pos++;
    }

    const nameStart = pos;
    while (pos < len && /[a-zA-Z0-9:-]/.test(html[pos])) {
      pos++;
    }
    const rawTag = html.slice(nameStart, pos).toLowerCase();

    if (!rawTag) {
      if (!skipTag) out += "&lt;";
      i = lt + 1;
      continue;
    }

    // Scan attributes respecting single/double quotes to locate closing '>'
    let hrefValue: string | null = null;
    let selfClosing = false;
    while (pos < len) {
      const prevPos = pos;
      while (pos < len && /\s/.test(html[pos])) pos++;
      if (pos >= len) break;
      if (html[pos] === ">") {
        pos++;
        break;
      }
      if (html[pos] === "/") {
        if (html[pos + 1] === ">") {
          selfClosing = true;
          pos += 2;
          break;
        }
        // Advance past stray '/' separators (e.g. `<img/onerror=...>`, `<br / >`)
        pos++;
        continue;
      }

      const attrStart = pos;
      while (pos < len && !/[\s=/>]/.test(html[pos])) pos++;
      const attrName = html.slice(attrStart, pos).toLowerCase();

      while (pos < len && /\s/.test(html[pos])) pos++;
      let attrVal = "";
      if (html[pos] === "=") {
        pos++;
        while (pos < len && /\s/.test(html[pos])) pos++;
        if (pos < len && (html[pos] === '"' || html[pos] === "'")) {
          const quote = html[pos++];
          const valStart = pos;
          while (pos < len && html[pos] !== quote) pos++;
          attrVal = html.slice(valStart, pos);
          if (pos < len && html[pos] === quote) pos++;
        } else {
          const valStart = pos;
          while (pos < len && !/[\s>]/.test(html[pos])) pos++;
          attrVal = html.slice(valStart, pos);
        }
      }

      if (!isClosing && rawTag === "a" && attrName === "href" && hrefValue === null) {
        hrefValue = attrVal;
      }

      // Defensive progress guarantee: malformed characters can never stall the state machine
      if (pos === prevPos) {
        pos++;
      }
    }

    i = pos;

    // Handle dangerous container skipping
    if (skipTag) {
      if (rawTag === skipTag) {
        if (isClosing) {
          skipDepth--;
          if (skipDepth <= 0) {
            skipTag = null;
            skipDepth = 0;
          }
        } else if (!selfClosing && !NON_NESTING_SKIP_TAGS.has(skipTag)) {
          skipDepth++;
        }
      }
      continue;
    }

    if (STRIP_SUBTREE_TAGS.has(rawTag)) {
      if (!isClosing && !selfClosing && rawTag !== "img" && rawTag !== "input" && rawTag !== "meta" && rawTag !== "link" && rawTag !== "base" && rawTag !== "source" && rawTag !== "embed") {
        skipTag = rawTag;
        skipDepth = 1;
      }
      continue;
    }

    if (!ALLOWED_EMAIL_TAGS.has(rawTag)) {
      continue;
    }

    if (VOID_EMAIL_TAGS.has(rawTag)) {
      if (!isClosing) {
        out += `<${rawTag}>`;
      }
      continue;
    }

    if (isClosing) {
      // Match the most recent matching open tag (handling `a` mapped to `span` if href was invalid)
      const targetIdx = openStack.lastIndexOf(rawTag);
      const spanFallbackIdx =
        rawTag === "a" ? openStack.lastIndexOf("a-span") : -1;
      const idx = Math.max(targetIdx, spanFallbackIdx);
      if (idx !== -1) {
        while (openStack.length > idx) {
          const popped = openStack.pop()!;
          out += `</${popped === "a-span" ? "span" : popped}>`;
        }
      }
      continue;
    }

    if (rawTag === "a") {
      const safeHref = toSafeMailHref(hrefValue, { decodeEntities: true });
      if (safeHref) {
        out += `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer nofollow">`;
        if (!selfClosing) {
          openStack.push("a");
        } else {
          out += "</a>";
        }
      } else {
        out += "<span>";
        if (!selfClosing) {
          openStack.push("a-span");
        } else {
          out += "</span>";
        }
      }
      continue;
    }

    out += `<${rawTag}>`;
    if (!selfClosing) {
      openStack.push(rawTag);
    } else {
      out += `</${rawTag}>`;
    }
  }

  while (openStack.length > 0) {
    const popped = openStack.pop()!;
    out += `</${popped === "a-span" ? "span" : popped}>`;
  }

  return out;
}

/**
 * Sanitizes untrusted email HTML with a strict tag and URL allowlist.
 * Uses native browser DOMParser when available (zero parser differential with the
 * browser) and a character-by-character state-machine tokenizer fallback in SSR/tests.
 */
export function sanitizeEmailHtml(
  html: string,
  options?: { forceTokenizer?: boolean }
): string {
  if (typeof html !== "string" || !html) return "";

  if (!options?.forceTokenizer && typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      let out = "";
      for (let i = 0; i < doc.body.childNodes.length; i++) {
        out += serializeDomNode(doc.body.childNodes[i]);
      }
      return out;
    } catch {
      // Fall through to tokenizer fallback
    }
  }

  return sanitizeEmailHtmlWithTokenizer(html);
}

/**
 * Converts HTML into readable plain text for print fallbacks and quote replies
 * when `bodyText` is missing.
 */
export function stripHtmlToPlainText(html: string): string {
  const safe = sanitizeEmailHtml(html);
  const withBreaks = safe
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeHtmlEntities(withBreaks)
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const EMAIL_IFRAME_CSP =
  "default-src 'none'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src 'none';";

/**
 * Builds an isolated HTML document for `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={...} />`.
 * Renders on a high-contrast light paper surface so emails remain legible in both dark and light themes.
 */
export function buildSafeEmailSrcDoc(rawHtml: string): string {
  const sanitized = sanitizeEmailHtml(rawHtml);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="${EMAIL_IFRAME_CSP}">
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 16px;
    background: #ffffff;
    color: #111827;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    font-size: 14px;
    line-height: 1.6;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
  p { margin: 0 0 12px; }
  p:last-child { margin-bottom: 0; }
  a { color: #2563eb; text-decoration: underline; }
  blockquote {
    margin: 10px 0;
    padding: 4px 12px;
    border-left: 3px solid #d4d4d8;
    color: #52525b;
  }
  pre {
    background: #f4f4f5;
    padding: 10px 12px;
    border-radius: 6px;
    overflow-x: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 13px;
  }
  code {
    background: #f4f4f5;
    padding: 1px 4px;
    border-radius: 4px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 13px;
  }
  pre code { background: transparent; padding: 0; }
  ul, ol { margin: 8px 0; padding-left: 22px; }
  table { border-collapse: collapse; max-width: 100%; margin: 8px 0; }
  th, td { border: 1px solid #e4e4e7; padding: 6px 10px; text-align: left; }
  hr { border: 0; border-top: 1px solid #e4e4e7; margin: 16px 0; }
</style>
</head>
<body>${sanitized}</body>
</html>`;
}

/**
 * Resolves the active Web Mail mailbox strictly against non-alias accessible mailboxes.
 * Forwarding aliases (`type === "alias"`) are excluded from Web Mail inboxes/compose.
 */
export function resolveSelectedMailboxId(
  mailboxes: readonly AccessibleMailboxItem[],
  requestedMailboxId: string | null | undefined
): {
  webmailMailboxes: AccessibleMailboxItem[];
  selectedMailbox: AccessibleMailboxItem | null;
  selectedId: string | null;
  wasInvalidRequest: boolean;
  onlyAliases: boolean;
} {
  const webmailMailboxes = mailboxes.filter((mb) => mb.type !== "alias");
  const onlyAliases = mailboxes.length > 0 && webmailMailboxes.length === 0;
  const trimmed = requestedMailboxId?.trim() || "";

  if (webmailMailboxes.length === 0) {
    return {
      webmailMailboxes,
      selectedMailbox: null,
      selectedId: null,
      wasInvalidRequest: Boolean(trimmed),
      onlyAliases,
    };
  }

  if (trimmed) {
    const match = webmailMailboxes.find((mb) => mb._id === trimmed);
    if (match) {
      return {
        webmailMailboxes,
        selectedMailbox: match,
        selectedId: match._id,
        wasInvalidRequest: false,
        onlyAliases: false,
      };
    }
    return {
      webmailMailboxes,
      selectedMailbox: webmailMailboxes[0],
      selectedId: webmailMailboxes[0]._id,
      wasInvalidRequest: true,
      onlyAliases: false,
    };
  }

  return {
    webmailMailboxes,
    selectedMailbox: webmailMailboxes[0],
    selectedId: webmailMailboxes[0]._id,
    wasInvalidRequest: false,
    onlyAliases: false,
  };
}

export function getMailboxEmailAddress(mb: {
  name: string;
  domain: { name: string };
}): string {
  return `${mb.name}@${mb.domain.name}`;
}

/**
 * Builds a `/mail/*` href preserving `?mailboxId=` alongside any extra query params.
 */
export function buildMailRouteHref(
  pathname: string,
  mailboxId: string | null | undefined,
  extraParams?: Record<string, string | null | undefined>
): string {
  const params = new URLSearchParams();
  if (mailboxId?.trim()) {
    params.set("mailboxId", mailboxId.trim());
  }
  if (extraParams) {
    for (const [key, value] of Object.entries(extraParams)) {
      if (value !== undefined && value !== null && value !== "") {
        params.set(key, value);
      }
    }
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function parseComposeRecipients(raw: string): {
  valid: boolean;
  addresses: string[];
  error: string | null;
} {
  const parts = raw
    .split(/[\n,;]+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) {
    return { valid: true, addresses: [], error: null };
  }

  const seen = new Set<string>();
  const addresses: string[] = [];
  for (const part of parts) {
    const check = validateEmailAddress(part);
    if (!check.valid) {
      return {
        valid: false,
        addresses: [],
        error: `Invalid email address: "${part}".`,
      };
    }
    if (!seen.has(check.normalized)) {
      seen.add(check.normalized);
      addresses.push(check.normalized);
    }
  }

  return { valid: true, addresses, error: null };
}

export function sanitizeAttachmentMimeType(raw: string | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const base = raw.split(";")[0].trim();
  if (!base || !MIME_TYPE_RE.test(base)) return undefined;
  return base;
}

export interface ComposeAttachmentLike {
  name: string;
  size: number;
  type: string;
}

export function validateAttachmentFiles(
  files: readonly ComposeAttachmentLike[],
  options?: { maxSingleBytes?: number }
): { valid: boolean; error: string | null } {
  if (files.length > MAX_COMPOSE_ATTACHMENTS) {
    return {
      valid: false,
      error: `Attach at most ${MAX_COMPOSE_ATTACHMENTS} files per message.`,
    };
  }

  const effectiveSingle = clampEffectiveSingleAttachmentMax(
    options?.maxSingleBytes
  );
  let totalBytes = 0;

  for (const file of files) {
    const policy = validateAttachmentPolicy({
      filename: file.name,
      contentType: file.type,
      size: file.size,
      maxSingleBytes: effectiveSingle,
      allowZeroBytes: false,
    });
    if (!policy.ok) {
      return {
        valid: false,
        error: `${policy.error} ("${file.name}").`,
      };
    }
    totalBytes += policy.size;
    if (totalBytes > MAX_COMPOSE_ATTACHMENT_BYTES) {
      return {
        valid: false,
        error: "Total attachment size cannot exceed 10 MB.",
      };
    }
  }

  return { valid: true, error: null };
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

export function validateComposeDraft(input: {
  toRaw: string;
  ccRaw: string;
  bccRaw: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  attachments: readonly ComposeAttachmentLike[];
}): {
  valid: boolean;
  error: string | null;
  value?: {
    to: string[];
    cc: string[];
    bcc: string[];
    subject: string;
    bodyText: string;
    bodyHtml: string;
  };
} {
  const toCheck = parseComposeRecipients(input.toRaw);
  if (!toCheck.valid) return { valid: false, error: toCheck.error };
  if (toCheck.addresses.length === 0) {
    return { valid: false, error: "Enter at least one recipient in the To field." };
  }

  const ccCheck = parseComposeRecipients(input.ccRaw);
  if (!ccCheck.valid) return { valid: false, error: ccCheck.error };

  const bccCheck = parseComposeRecipients(input.bccRaw);
  if (!bccCheck.valid) return { valid: false, error: bccCheck.error };

  if (
    toCheck.addresses.length +
      ccCheck.addresses.length +
      bccCheck.addresses.length >
    MAX_COMPOSE_RECIPIENTS
  ) {
    return {
      valid: false,
      error: `Maximum ${MAX_COMPOSE_RECIPIENTS} total recipients allowed across To, Cc, and Bcc.`,
    };
  }

  const subject = input.subject.trim();
  if (
    !subject ||
    subject.length > MAX_COMPOSE_SUBJECT_CHARS ||
    CONTROL_CHAR_RE.test(input.subject)
  ) {
    return {
      valid: false,
      error: "Enter a valid subject line (without line breaks, max 998 characters).",
    };
  }

  const bodyText = input.bodyText.trim();
  if (!bodyText) {
    return {
      valid: false,
      error: "Write a message body before sending.",
    };
  }

  const bodyHtml = input.bodyHtml;
  const totalBodyBytes =
    utf8ByteLength(bodyText) + utf8ByteLength(bodyHtml);
  if (totalBodyBytes > MAX_COMPOSE_BODY_BYTES) {
    return {
      valid: false,
      error: "Message body exceeds the 256 KB limit.",
    };
  }

  const attCheck = validateAttachmentFiles(input.attachments);
  if (!attCheck.valid) {
    return { valid: false, error: attCheck.error };
  }

  return {
    valid: true,
    error: null,
    value: {
      to: toCheck.addresses,
      cc: ccCheck.addresses,
      bcc: bccCheck.addresses,
      subject,
      bodyText,
      bodyHtml,
    },
  };
}

/**
 * Stack-safe chunked ArrayBuffer -> base64 encoder (never spreads large byte arrays).
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) return "";

  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }

  const CHUNK_SIZE = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE) {
    const chunk = bytes.subarray(
      offset,
      Math.min(offset + CHUNK_SIZE, bytes.byteLength)
    );
    let chunkStr = "";
    for (let j = 0; j < chunk.length; j++) {
      chunkStr += String.fromCharCode(chunk[j]);
    }
    binary += chunkStr;
  }
  return btoa(binary);
}

export function buildReplySubject(subject: string): string {
  const clean = subject.trim();
  if (!clean) return "Re:";
  return /^re:/i.test(clean) ? clean : `Re: ${clean}`;
}

export function buildForwardSubject(subject: string): string {
  const clean = subject.trim();
  if (!clean) return "Fwd:";
  return /^fwd:/i.test(clean) ? clean : `Fwd: ${clean}`;
}

export function formatMailAddress(addr: MailAddress): string {
  return addr.name ? `${addr.name} <${addr.address}>` : addr.address;
}

export function buildReplyRecipients(
  original: Pick<MessageFullItem, "from" | "to" | "cc" | "replyTo" | "isSent">,
  mode: "reply" | "replyAll",
  selfAddress?: string | null
): { to: string[]; cc: string[] } {
  const selfLower = selfAddress?.trim().toLowerCase() ?? "";
  const seen = new Set<string>();
  const addUnique = (list: string[], addr: string | undefined) => {
    const clean = addr?.trim().toLowerCase();
    if (!clean) return;
    if (selfLower && clean === selfLower) return;
    if (seen.has(clean)) return;
    seen.add(clean);
    list.push(clean);
  };

  const to: string[] = [];
  const cc: string[] = [];

  if (original.isSent) {
    for (const r of original.to) {
      addUnique(to, r.address);
    }
  } else {
    const primaryTarget = original.replyTo?.address || original.from.address;
    addUnique(to, primaryTarget);
  }

  if (mode === "replyAll") {
    for (const r of original.to) {
      addUnique(cc, r.address);
    }
    for (const r of original.cc ?? []) {
      addUnique(cc, r.address);
    }
  }

  // Fallback if self-replying left `to` empty
  if (to.length === 0) {
    const fallback = (
      original.replyTo?.address ||
      original.from.address ||
      original.to[0]?.address ||
      ""
    )
      .trim()
      .toLowerCase();
    if (fallback) to.push(fallback);
  }

  return { to, cc };
}

function getPlainBodyForQuote(
  original: Pick<MessageFullItem, "bodyText" | "bodyHtml" | "snippet">
): string {
  if (original.bodyText?.trim()) return original.bodyText.trim();
  if (original.bodyHtml?.trim()) return stripHtmlToPlainText(original.bodyHtml);
  return original.snippet?.trim() ?? "";
}

/**
 * Constructs XSS-safe quoted HTML from escaped attribution headers and plain text
 * (never interpolates raw `bodyHtml` into TipTap).
 */
export function buildQuotedReplyHtml(
  original: Pick<
    MessageFullItem,
    "from" | "date" | "bodyText" | "bodyHtml" | "snippet"
  >
): string {
  const sender = escapeHtml(formatMailAddress(original.from));
  const when = escapeHtml(new Date(original.date).toUTCString());
  const plainBody = getPlainBodyForQuote(original);
  const bodyHtml = escapeHtml(plainBody).replace(/\r?\n/g, "<br>");
  return `<p></p><p>On ${when}, ${sender} wrote:</p><blockquote><p>${bodyHtml}</p></blockquote>`;
}

export function buildForwardHtml(
  original: Pick<
    MessageFullItem,
    "from" | "to" | "subject" | "date" | "bodyText" | "bodyHtml" | "snippet"
  >
): string {
  const sender = escapeHtml(formatMailAddress(original.from));
  const recipients = escapeHtml(
    original.to.map((r) => formatMailAddress(r)).join(", ")
  );
  const subject = escapeHtml(original.subject || "(no subject)");
  const when = escapeHtml(new Date(original.date).toUTCString());
  const plainBody = getPlainBodyForQuote(original);
  const bodyHtml = escapeHtml(plainBody).replace(/\r?\n/g, "<br>");
  return `<p></p><p>---------- Forwarded message ---------<br>From: ${sender}<br>Date: ${when}<br>Subject: ${subject}<br>To: ${recipients}</p><blockquote><p>${bodyHtml}</p></blockquote>`;
}

export interface ParsedMailSearchQuery {
  subjectQuery: string;
  freeTerms: string[];
  fromTerms: string[];
  toTerms: string[];
  subjectTerms: string[];
  labels: string[];
  hasAttachment: boolean;
  isUnread: boolean;
  isStarred: boolean;
  includeTrash: boolean;
  includeSpam: boolean;
  afterMs: number | null;
  beforeMs: number | null;
  hasAnyFilter: boolean;
}

function parseSearchDate(raw: string, endOfDay: boolean): number | null {
  const match = raw.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = endOfDay
    ? Date.UTC(year, month - 1, day, 23, 59, 59, 999)
    : Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

export function parseMailSearchQuery(raw: string): ParsedMailSearchQuery {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  const freeTerms: string[] = [];
  const fromTerms: string[] = [];
  const toTerms: string[] = [];
  const subjectTerms: string[] = [];
  const labels: string[] = [];
  let hasAttachment = false;
  let isUnread = false;
  let isStarred = false;
  let includeTrash = false;
  let includeSpam = false;
  let afterMs: number | null = null;
  let beforeMs: number | null = null;

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower.startsWith("from:")) {
      const val = lower.slice(5);
      if (val) fromTerms.push(val);
    } else if (lower.startsWith("to:")) {
      const val = lower.slice(3);
      if (val) toTerms.push(val);
    } else if (lower.startsWith("subject:")) {
      const val = lower.slice(8);
      if (val) subjectTerms.push(val);
    } else if (lower.startsWith("label:")) {
      const val = lower.slice(6);
      if (val) labels.push(val);
    } else if (lower === "has:attachment") {
      hasAttachment = true;
    } else if (lower === "is:unread") {
      isUnread = true;
    } else if (lower === "is:starred") {
      isStarred = true;
    } else if (lower === "in:trash") {
      includeTrash = true;
    } else if (lower === "in:spam") {
      includeSpam = true;
    } else if (lower.startsWith("after:")) {
      const parsed = parseSearchDate(lower.slice(6), false);
      if (parsed !== null) afterMs = parsed;
    } else if (lower.startsWith("before:")) {
      const parsed = parseSearchDate(lower.slice(7), true);
      if (parsed !== null) beforeMs = parsed;
    } else {
      freeTerms.push(token);
    }
  }

  const subjectQuery = [...subjectTerms, ...freeTerms].join(" ").trim();
  const hasAnyFilter =
    Boolean(subjectQuery) ||
    fromTerms.length > 0 ||
    toTerms.length > 0 ||
    labels.length > 0 ||
    hasAttachment ||
    isUnread ||
    isStarred ||
    includeTrash ||
    includeSpam ||
    afterMs !== null ||
    beforeMs !== null;

  return {
    subjectQuery,
    freeTerms,
    fromTerms,
    toTerms,
    subjectTerms,
    labels,
    hasAttachment,
    isUnread,
    isStarred,
    includeTrash,
    includeSpam,
    afterMs,
    beforeMs,
    hasAnyFilter,
  };
}

export function filterMessageSummaries(
  messages: readonly MessageSummaryItem[],
  parsed: ParsedMailSearchQuery,
  labelsById?: ReadonlyMap<string, { name: string }>
): MessageSummaryItem[] {
  if (!parsed.hasAnyFilter) return [];

  const getMessageLabelNamesLower = (m: MessageSummaryItem): string[] => {
    const out: string[] = [];
    for (const l of m.labels) {
      out.push(l.toLowerCase());
    }
    if (labelsById && Array.isArray(m.labelIds)) {
      for (const id of m.labelIds) {
        const doc = labelsById.get(id);
        if (doc) out.push(doc.name.toLowerCase());
      }
    }
    return out;
  };

  return messages.filter((m) => {
    if (parsed.includeTrash) {
      if (!m.isTrashed) return false;
    } else if (m.isTrashed) {
      return false;
    }

    if (parsed.includeSpam) {
      if (!m.isSpam) return false;
    } else if (m.isSpam && !parsed.includeTrash) {
      return false;
    }

    if (parsed.hasAttachment && m.attachments.length === 0) return false;
    if (parsed.isUnread && m.isRead) return false;
    if (parsed.isStarred && !m.isStarred) return false;

    if (parsed.afterMs !== null && m.date < parsed.afterMs) return false;
    if (parsed.beforeMs !== null && m.date > parsed.beforeMs) return false;

    for (const term of parsed.fromTerms) {
      const addr = m.from.address.toLowerCase();
      const name = m.from.name?.toLowerCase() ?? "";
      if (!addr.includes(term) && !name.includes(term)) return false;
    }

    for (const term of parsed.toTerms) {
      const matched = m.to.some(
        (r) =>
          r.address.toLowerCase().includes(term) ||
          (r.name?.toLowerCase().includes(term) ?? false)
      );
      if (!matched) return false;
    }

    for (const term of parsed.subjectTerms) {
      if (!m.subject.toLowerCase().includes(term)) return false;
    }

    const labelNamesLower =
      parsed.labels.length > 0 || parsed.freeTerms.length > 0
        ? getMessageLabelNamesLower(m)
        : [];

    for (const label of parsed.labels) {
      if (!labelNamesLower.some((l) => l === label)) return false;
    }

    for (const rawTerm of parsed.freeTerms) {
      const term = rawTerm.toLowerCase();
      const matched =
        m.subject.toLowerCase().includes(term) ||
        m.snippet.toLowerCase().includes(term) ||
        m.from.address.toLowerCase().includes(term) ||
        (m.from.name?.toLowerCase().includes(term) ?? false) ||
        m.to.some(
          (r) =>
            r.address.toLowerCase().includes(term) ||
            (r.name?.toLowerCase().includes(term) ?? false)
        ) ||
        labelNamesLower.some((l) => l.includes(term));
      if (!matched) return false;
    }

    return true;
  });
}

export interface DeliveryStatusMeta {
  status: DeliveryStatus;
  label: string;
  shortLabel: string;
  badgeClassName: string;
  description: string;
  isFailure: boolean;
  isAutoSuppressed: boolean;
}

/**
 * Returns accessible AA-contrast badge styling & copy for outbound delivery status.
 */
export function getDeliveryStatusMeta(
  status?: DeliveryStatus,
  bounceType?: DeliveryBounceType
): DeliveryStatusMeta {
  switch (status) {
    case "delivered":
      return {
        status: "delivered",
        label: "Delivered",
        shortLabel: "Delivered",
        badgeClassName:
          "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
        description: "Accepted by the recipient mail server.",
        isFailure: false,
        isAutoSuppressed: false,
      };
    case "delayed":
      return {
        status: "delayed",
        label: "Delayed",
        shortLabel: "Delayed",
        badgeClassName:
          "bg-amber-500/15 text-amber-200 border-amber-500/40",
        description:
          "Delivery was temporarily delayed; the relay will keep retrying automatically.",
        isFailure: false,
        isAutoSuppressed: false,
      };
    case "bounced":
      if (bounceType === "soft") {
        return {
          status: "bounced",
          label: "Soft bounced",
          shortLabel: "Soft bounced",
          badgeClassName:
            "bg-amber-500/15 text-amber-200 border-amber-500/40",
          description:
            "Temporary delivery bounce. Recipient was not auto-suppressed.",
          isFailure: true,
          isAutoSuppressed: false,
        };
      }
      return {
        status: "bounced",
        label: "Hard bounced",
        shortLabel: "Bounced",
        badgeClassName:
          "bg-red-500/15 text-red-200 border-red-500/40",
        description:
          "Permanent bounce. Affected recipient was automatically suppressed for this domain.",
        isFailure: true,
        isAutoSuppressed: true,
      };
    case "complained":
      return {
        status: "complained",
        label: "Spam complaint",
        shortLabel: "Complained",
        badgeClassName:
          "bg-red-500/15 text-red-200 border-red-500/40",
        description:
          "Recipient reported this email as spam and was automatically suppressed for this domain.",
        isFailure: true,
        isAutoSuppressed: true,
      };
    case "sent":
    default:
      return {
        status: "sent",
        label: "Sent",
        shortLabel: "Sent",
        badgeClassName:
          "bg-muted/60 text-muted-foreground border-border",
        description: "Handed off to the outbound relay; awaiting delivery confirmation.",
        isFailure: false,
        isAutoSuppressed: false,
      };
  }
}

export interface OutboundQueueStatusMeta {
  status: OutboundQueueStatus;
  label: string;
  shortLabel: string;
  badgeClassName: string;
  description: string;
}

/**
 * Returns accessible AA dark-surface badge styling & copy for outbound retry queue states.
 */
export function getOutboundQueueStatusMeta(
  status: OutboundQueueStatus
): OutboundQueueStatusMeta {
  switch (status) {
    case "sending":
      return {
        status: "sending",
        label: "Sending",
        shortLabel: "Sending…",
        badgeClassName: "bg-blue-500/15 text-blue-200 border-blue-500/40",
        description: "Submitting to the outbound email provider.",
      };
    case "retrying":
      return {
        status: "retrying",
        label: "Retrying",
        shortLabel: "Retrying",
        badgeClassName: "bg-amber-500/15 text-amber-200 border-amber-500/40",
        description:
          "Temporary provider failure. Retrying automatically with backoff.",
      };
    case "failed":
      return {
        status: "failed",
        label: "Failed",
        shortLabel: "Failed",
        badgeClassName: "bg-red-500/15 text-red-200 border-red-500/40",
        description: "Delivery could not be completed. Review error or retry.",
      };
    case "sent":
      return {
        status: "sent",
        label: "Sent",
        shortLabel: "Sent",
        badgeClassName:
          "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
        description: "Accepted by the outbound email provider.",
      };
    case "cancelled":
      return {
        status: "cancelled",
        label: "Dismissed",
        shortLabel: "Dismissed",
        badgeClassName: "bg-muted/60 text-muted-foreground border-border",
        description: "Failed delivery dismissed.",
      };
    case "queued":
    case "pending":
    default:
      return {
        status: "queued",
        label: "Queued",
        shortLabel: "Queued",
        badgeClassName: "bg-indigo-500/15 text-indigo-200 border-indigo-500/40",
        description: "Queued for outbound delivery.",
      };
  }
}

export interface FormattedSendApiError {
  message: string;
  upgradeUrl?: string;
  actionUrl?: string;
  actionLabel?: string;
  suppressedRecipients?: string[];
}

export function formatMailSendApiError(
  status: number,
  body: {
    error?: unknown;
    upgradeUrl?: unknown;
    suppressedRecipients?: unknown;
  } | null,
  options?: {
    isDomainOwner?: boolean;
    domainId?: string | null;
  }
): FormattedSendApiError {
  const serverError =
    body && typeof body.error === "string" ? body.error.trim() : "";

  if (status === 401) {
    return {
      message: "Your session expired. Sign in again to send messages.",
    };
  }
  if (status === 403) {
    if (
      body &&
      typeof body.upgradeUrl === "string" &&
      body.upgradeUrl.startsWith("/") &&
      !body.upgradeUrl.startsWith("//")
    ) {
      return {
        message:
          "HustleMail Pro is required to send managed outbound email.",
        upgradeUrl: body.upgradeUrl,
        actionUrl: body.upgradeUrl,
        actionLabel: "Upgrade to Pro",
      };
    }
    return {
      message:
        serverError ||
        "You do not have permission to send email from this mailbox.",
    };
  }
  if (status === 422) {
    const suppressed = Array.isArray(body?.suppressedRecipients)
      ? body!.suppressedRecipients
          .filter((a): a is string => typeof a === "string" && a.trim().length > 0)
          .map((a) => a.trim().toLowerCase())
      : [];
    const listText =
      suppressed.length > 0
        ? suppressed.join(", ")
        : "one or more recipients";
    const ownerGuidance = options?.isDomainOwner
      ? "Remove the suppressed address or manage suppressions in Security."
      : "Remove the suppressed address or ask your domain owner to review Security suppressions.";
    const securityUrl =
      options?.isDomainOwner && options.domainId
        ? `/dashboard/security?domainId=${encodeURIComponent(options.domainId)}`
        : options?.isDomainOwner
          ? "/dashboard/security"
          : undefined;
    return {
      message: `Cannot send to suppressed recipient(s) (${listText}) due to a prior hard bounce or spam complaint. ${ownerGuidance}`,
      suppressedRecipients: suppressed.length > 0 ? suppressed : undefined,
      ...(securityUrl
        ? {
            actionUrl: securityUrl,
            actionLabel: "Review Suppressions",
          }
        : {}),
    };
  }
  if (status === 413) {
    return {
      message:
        "Message and attachments are too large for delivery. Keep files under 5 MB each and 10 MB total.",
    };
  }
  if (status === 409) {
    return {
      message:
        serverError ||
        "This message send state has already changed. Refresh Sent to verify before trying again.",
    };
  }
  if (status === 429) {
    return {
      message:
        serverError ||
        "Too many queued sends right now. Wait a moment and try again.",
    };
  }
  if (status === 400) {
    return {
      message:
        serverError ||
        "Please check your recipients, subject, body, and attachments and try again.",
    };
  }
  if (status === 503) {
    return {
      message:
        serverError ||
        "Outbound email delivery is temporarily unavailable in this environment.",
    };
  }
  if (status === 502) {
    return {
      message:
        "The outbound email relay could not deliver this message right now. Please try again.",
    };
  }
  return {
    message:
      serverError ||
      "Could not send your message right now. Your draft has been kept intact.",
  };
}
