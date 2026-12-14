/**
 * Pure, testable Node.js outbound email delivery worker used by `convex/outboundActions.ts`.
 * Isolated per-item execution (1 email per action invocation -> ~50 MiB peak RAM vs 512 MiB cap):
 * - Claims item atomically with a 120s fencing lease.
 * - Loads Convex File Storage attachments with bounded concurrency (2), re-enforcing
 *   `validateAttachmentPolicy` (domain-clamped single & 10 MB total caps) and
 *   `hasDisallowedActiveContentSignature` magic-byte inspection.
 * - Sends to Resend REST API (`POST https://api.resend.com/emails`) with `Idempotency-Key`,
 *   snake_case `reply_to` / `content_type`, validated headers & HustleMail tags, and 15s timeout.
 * - Classifies provider responses (including HTTP 409 subtypes & `Retry-After` parsing)
 *   into non-PII categories so BCC addresses can never leak into queue diagnostics.
 */

import { Id } from "../_generated/dataModel";
import {
  MAX_TOTAL_ATTACHMENT_BYTES,
  hasDisallowedActiveContentSignature,
  validateAttachmentPolicy,
} from "./attachments";
import {
  type ClaimedOutboundJob,
  buildResendIdempotencyHeader,
  classifyProviderFailure,
} from "./outbound";

export const RESEND_SEND_URL = "https://api.resend.com/emails";
export const RESEND_REQUEST_TIMEOUT_MS = 15 * 1000;
export const WORKER_ATTACHMENT_CONCURRENCY = 2;

const RESEND_TAG_VAL_RE = /^[a-zA-Z0-9_-]{1,256}$/;

/**
 * Parses HTTP `Retry-After` header (either integer seconds or HTTP date) into milliseconds.
 */
export function parseRetryAfterMs(
  rawHeader: string | null | undefined,
  nowMs: number = Date.now()
): number | undefined {
  if (typeof rawHeader !== "string") return undefined;
  const trimmed = rawHeader.trim();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    if (Number.isFinite(secs) && secs > 0) {
      return secs * 1000;
    }
    return undefined;
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate) && parsedDate > nowMs) {
    return parsedDate - nowMs;
  }
  return undefined;
}

export interface ProcessOutboundItemDeps {
  resendApiKey: string | null | undefined;
  generateLockToken: () => string;
  nowMs?: () => number;
  claimAttempt: (args: {
    queueId: Id<"outboundQueue">;
    lockToken: string;
  }) => Promise<
    | { claimed: true; job: ClaimedOutboundJob }
    | { claimed: false; reason: string }
  >;
  readStorageBytes: (storageId: Id<"_storage">) => Promise<Uint8Array | null>;
  completeSend: (args: {
    queueId: Id<"outboundQueue">;
    providerMessageId: string;
  }) => Promise<{
    completed: boolean;
    deduplicated: boolean;
    sentMessageId?: Id<"messages">;
  }>;
  recordFailure: (args: {
    queueId: Id<"outboundQueue">;
    lockToken: string;
    retryable: boolean;
    deliveryUncertain: boolean;
    errorCode: string;
    safeMessage: string;
    retryAfterMs?: number;
  }) => Promise<{
    recorded: boolean;
    nextStatus?: "retrying" | "failed";
    nextAttemptAt?: number;
  }>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function encodeBytesBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString(
      "base64"
    );
  }
  const CHUNK_SIZE = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE) {
    const slice = bytes.subarray(
      offset,
      Math.min(offset + CHUNK_SIZE, bytes.byteLength)
    );
    for (let i = 0; i < slice.length; i++) {
      binary += String.fromCharCode(slice[i]);
    }
  }
  return btoa(binary);
}

export async function processOutboundItemHandler(
  queueId: Id<"outboundQueue">,
  deps: ProcessOutboundItemDeps
): Promise<
  | { outcome: "skipped"; reason: string }
  | { outcome: "sent"; providerMessageId: string; sentMessageId?: Id<"messages"> }
  | { outcome: "retrying"; errorCode: string; nextAttemptAt?: number }
  | { outcome: "failed"; errorCode: string }
> {
  const lockToken = deps.generateLockToken();
  const claim = await deps.claimAttempt({ queueId, lockToken });
  if (!claim.claimed) {
    return { outcome: "skipped", reason: claim.reason };
  }

  const job = claim.job;
  const apiKey =
    typeof deps.resendApiKey === "string" ? deps.resendApiKey.trim() : "";
  if (!apiKey) {
    await deps.recordFailure({
      queueId: job.queueId,
      lockToken: job.lockToken,
      retryable: true,
      deliveryUncertain: false,
      errorCode: "missing_provider_key",
      safeMessage: "Outbound email provider is not configured right now.",
    });
    return { outcome: "retrying", errorCode: "missing_provider_key" };
  }

  // Hydrate & validate attachments with bounded concurrency (2)
  const hydratedByStorageId = new Map<
    string,
    { filename: string; contentType: string; content: string; size: number }
  >();
  if (job.attachments.length > 0) {
    let cursor = 0;
    let attachmentFailure: { errorCode: string; safeMessage: string } | null =
      null;

    const worker = async () => {
      while (cursor < job.attachments.length && !attachmentFailure) {
        const current = job.attachments[cursor++];
        let bytes: Uint8Array | null;
        try {
          bytes = await deps.readStorageBytes(current.storageId);
        } catch {
          if (!attachmentFailure) {
            attachmentFailure = {
              errorCode: "attachment_read_error",
              safeMessage: "Could not read an attachment from storage.",
            };
          }
          return;
        }
        if (!bytes) {
          if (!attachmentFailure) {
            attachmentFailure = {
              errorCode: "attachment_missing",
              safeMessage:
                "One or more attachments are missing or expired. Re-attach and send again.",
            };
          }
          return;
        }
        const policy = validateAttachmentPolicy({
          filename: current.filename,
          contentType: current.contentType,
          size: bytes.byteLength,
          maxSingleBytes: job.maxSingleAttachmentBytes,
          allowZeroBytes: false,
        });
        if (!policy.ok) {
          if (!attachmentFailure) {
            attachmentFailure = {
              errorCode: `attachment_${policy.code}`,
              safeMessage: policy.error,
            };
          }
          return;
        }
        if (hasDisallowedActiveContentSignature(bytes)) {
          if (!attachmentFailure) {
            attachmentFailure = {
              errorCode: "attachment_disallowed_content",
              safeMessage:
                "Attachment file content is not allowed for security reasons.",
            };
          }
          return;
        }
        hydratedByStorageId.set(String(current.storageId), {
          filename: policy.filename,
          contentType: policy.contentType,
          content: encodeBytesBase64(bytes),
          size: bytes.byteLength,
        });
      }
    };

    const workers = Array.from(
      { length: Math.min(WORKER_ATTACHMENT_CONCURRENCY, job.attachments.length) },
      () => worker()
    );
    await Promise.all(workers);

    if (attachmentFailure) {
      const fail = attachmentFailure as {
        errorCode: string;
        safeMessage: string;
      };
      const isTransientRead = fail.errorCode === "attachment_read_error";
      const rec = await deps.recordFailure({
        queueId: job.queueId,
        lockToken: job.lockToken,
        retryable: isTransientRead,
        deliveryUncertain: false,
        errorCode: fail.errorCode,
        safeMessage: fail.safeMessage,
      });
      return rec.nextStatus === "retrying"
        ? {
            outcome: "retrying",
            errorCode: fail.errorCode,
            nextAttemptAt: rec.nextAttemptAt,
          }
        : { outcome: "failed", errorCode: fail.errorCode };
    }
  }

  let totalBytes = 0;
  const resendAttachments: Array<{
    filename: string;
    content: string;
    content_type: string;
  }> = [];
  for (const att of job.attachments) {
    const resolved = hydratedByStorageId.get(String(att.storageId));
    if (!resolved) {
      await deps.recordFailure({
        queueId: job.queueId,
        lockToken: job.lockToken,
        retryable: false,
        deliveryUncertain: false,
        errorCode: "attachment_missing",
        safeMessage: "One or more attachments are missing or expired.",
      });
      return { outcome: "failed", errorCode: "attachment_missing" };
    }
    totalBytes += resolved.size;
    if (totalBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
      await deps.recordFailure({
        queueId: job.queueId,
        lockToken: job.lockToken,
        retryable: false,
        deliveryUncertain: false,
        errorCode: "attachment_total_limit",
        safeMessage: "Total attachment size exceeds 10 MB limit.",
      });
      return { outcome: "failed", errorCode: "attachment_total_limit" };
    }
    resendAttachments.push({
      filename: resolved.filename,
      content: resolved.content,
      content_type: resolved.contentType,
    });
  }

  const outboundHeaders: Record<string, string> = {};
  if (job.inReplyTo) {
    outboundHeaders["In-Reply-To"] = job.inReplyTo;
  }
  if (job.references && job.references.length > 0) {
    outboundHeaders["References"] = job.references.join(" ");
  } else if (job.inReplyTo) {
    outboundHeaders["References"] = job.inReplyTo;
  }

  const outboundTags: Array<{ name: string; value: string }> = [
    { name: "app", value: "hustlemail" },
  ];
  const domainIdStr = String(job.domainId).trim();
  if (RESEND_TAG_VAL_RE.test(domainIdStr)) {
    outboundTags.push({ name: "domain_id", value: domainIdStr });
  }

  const bodyPayload: Record<string, unknown> = {
    from: job.fromAddress,
    to: job.to,
    reply_to: job.replyToAddress,
    subject: job.subject,
    tags: outboundTags,
  };
  if (job.cc.length > 0) bodyPayload.cc = job.cc;
  if (job.bcc.length > 0) bodyPayload.bcc = job.bcc;
  if (job.bodyText !== undefined) bodyPayload.text = job.bodyText;
  if (job.bodyHtml !== undefined) bodyPayload.html = job.bodyHtml;
  if (Object.keys(outboundHeaders).length > 0) {
    bodyPayload.headers = outboundHeaders;
  }
  if (resendAttachments.length > 0) {
    bodyPayload.attachments = resendAttachments;
  }

  const idempotencyHeader = buildResendIdempotencyHeader(
    String(job.mailboxId),
    job.idempotencyKey
  );
  const fetchFn = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? RESEND_REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  let rawText = "";
  try {
    response = await fetchFn(RESEND_SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyHeader,
      },
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });
    // Keep body read inside the 15s AbortController budget so a stalled response stream cannot hang the worker
    rawText = await response.text();
  } catch (err: unknown) {
    clearTimeout(timer);
    const isTimeout =
      controller.signal.aborted ||
      (err instanceof Error && err.name === "AbortError");
    const classified = classifyProviderFailure({
      isNetworkOrTimeout: true,
      isTimeout,
    });
    const rec = await deps.recordFailure({
      queueId: job.queueId,
      lockToken: job.lockToken,
      retryable: classified.retryable,
      deliveryUncertain: classified.deliveryUncertain,
      errorCode: classified.errorCode,
      safeMessage: classified.safeMessage,
    });
    return rec.nextStatus === "retrying"
      ? {
          outcome: "retrying",
          errorCode: classified.errorCode,
          nextAttemptAt: rec.nextAttemptAt,
        }
      : { outcome: "failed", errorCode: classified.errorCode };
  } finally {
    clearTimeout(timer);
  }

  let parsedJson: { id?: unknown; name?: unknown; message?: unknown } | null =
    null;
  try {
    if (rawText) {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === "object") {
        parsedJson = parsed as { id?: unknown; name?: unknown; message?: unknown };
      }
    }
  } catch {
    parsedJson = null;
  }

  if (response.ok) {
    const upstreamId =
      typeof parsedJson?.id === "string" ? parsedJson.id.trim() : "";
    const providerMessageId = upstreamId || `srv-${String(job.queueId)}`;
    const done = await deps.completeSend({
      queueId: job.queueId,
      providerMessageId,
    });
    return {
      outcome: "sent",
      providerMessageId,
      sentMessageId: done.sentMessageId,
    };
  }

  const now = deps.nowMs ? deps.nowMs() : Date.now();
  const retryAfterMs = parseRetryAfterMs(
    response.headers.get("retry-after"),
    now
  );
  const errorName =
    typeof parsedJson?.name === "string" ? parsedJson.name : undefined;
  const classified = classifyProviderFailure({
    statusCode: response.status,
    errorName,
  });

  const rec = await deps.recordFailure({
    queueId: job.queueId,
    lockToken: job.lockToken,
    retryable: classified.retryable,
    deliveryUncertain: classified.deliveryUncertain,
    errorCode: classified.errorCode,
    safeMessage: classified.safeMessage,
    retryAfterMs,
  });

  return rec.nextStatus === "retrying"
    ? {
        outcome: "retrying",
        errorCode: classified.errorCode,
        nextAttemptAt: rec.nextAttemptAt,
      }
    : { outcome: "failed", errorCode: classified.errorCode };
}
