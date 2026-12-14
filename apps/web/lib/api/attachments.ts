/**
 * Injectable handler for auth-scoped attachment downloads:
 * `GET /api/attachments/[messageId]/[index]`
 *
 * Security & Reliability invariants:
 * - Requires authenticated Clerk session + Convex JWT (401 when missing).
 * - Strictly validates `messageId` and non-negative integer `index` (400).
 * - Forwards Clerk JWT ONLY to a strictly validated `.convex.site` URL with `redirect: "error"`.
 * - Streams `upstream.body` directly via `NextResponse` (zero `arrayBuffer()` buffering,
 *   safe for 5 MB attachments on Vercel without hitting the 4.5 MB buffered ceiling)
 *   and propagates `request.signal` so client disconnect aborts upstream Convex egress.
 * - Enforces hardened download headers (`Content-Disposition: attachment`, `nosniff`,
 *   `Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: private, no-store`,
 *   `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Vary: Cookie, Authorization`).
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { buildHardenedAttachmentDownloadHeaders } from "@/lib/attachments";
import { normalizeConvexSiteUrl } from "@/lib/convex-url";

const SAFE_MESSAGE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const STRICT_INDEX_RE = /^\d+$/;
const MAX_ATTACHMENT_INDEX = 49;

const PRIVATE_JSON_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie, Authorization",
};

export interface AttachmentAuthContext {
  userId: string | null;
  getToken?: (options?: { template?: string }) => Promise<string | null>;
}

export interface AttachmentDownloadDeps {
  getAuth?: () => Promise<AttachmentAuthContext>;
  getEnv?: () => Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

function parseFilenameFromContentDisposition(header: string | null): string {
  if (!header) return "attachment";
  const starMatch = header.match(/filename\*=UTF-8''([^;\s]+)/i);
  if (starMatch?.[1]) {
    try {
      return decodeURIComponent(starMatch[1]);
    } catch {
      // fall through to quoted filename
    }
  }
  const quotedMatch = header.match(/filename="([^"]+)"/i);
  if (quotedMatch?.[1]) return quotedMatch[1];
  return "attachment";
}

export async function handleAttachmentDownloadGet(
  request: NextRequest,
  params: { messageId: string; index: string },
  deps: AttachmentDownloadDeps = {}
): Promise<NextResponse> {
  const getAuthFn =
    deps.getAuth ??
    (async () => {
      const a = await auth();
      return { userId: a.userId, getToken: a.getToken };
    });
  const env = deps.getEnv ? deps.getEnv() : process.env;

  // 1. Require authenticated Clerk session
  const { userId, getToken } = await getAuthFn();
  if (!userId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: PRIVATE_JSON_HEADERS }
    );
  }

  // 2. Validate route params strictly
  const messageId =
    typeof params.messageId === "string" ? params.messageId.trim() : "";
  const rawIndex =
    typeof params.index === "string" ? params.index.trim() : "";

  if (!SAFE_MESSAGE_ID_RE.test(messageId) || !STRICT_INDEX_RE.test(rawIndex)) {
    return NextResponse.json(
      { error: "Invalid attachment parameters" },
      { status: 400, headers: PRIVATE_JSON_HEADERS }
    );
  }
  const indexNum = Number.parseInt(rawIndex, 10);
  if (
    !Number.isSafeInteger(indexNum) ||
    indexNum < 0 ||
    indexNum > MAX_ATTACHMENT_INDEX
  ) {
    return NextResponse.json(
      { error: "Invalid attachment index" },
      { status: 400, headers: PRIVATE_JSON_HEADERS }
    );
  }

  // 3. Mint Clerk Convex JWT
  let token: string | null = null;
  if (getToken) {
    try {
      token = await getToken({ template: "convex" });
    } catch {
      token = null;
    }
  }
  if (!token) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: PRIVATE_JSON_HEADERS }
    );
  }

  // 4. Resolve strictly validated Convex HTTP Actions origin (.convex.site)
  const siteUrl = normalizeConvexSiteUrl(
    env.NEXT_PUBLIC_CONVEX_URL,
    env.CONVEX_SITE_URL
  );
  if (!siteUrl) {
    return NextResponse.json(
      { error: "Attachment storage service unavailable" },
      { status: 503, headers: PRIVATE_JSON_HEADERS }
    );
  }

  const upstreamUrl = `${siteUrl}/attachments/download?messageId=${encodeURIComponent(messageId)}&index=${indexNum}`;
  const fetchFn = deps.fetchImpl ?? fetch;

  let upstream: Response;
  try {
    upstream = await fetchFn(upstreamUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      redirect: "error",
      signal: request.signal,
    });
  } catch {
    return NextResponse.json(
      { error: "Attachment storage service unavailable" },
      { status: 502, headers: PRIVATE_JSON_HEADERS }
    );
  }

  if (upstream.status === 401) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: PRIVATE_JSON_HEADERS }
    );
  }
  if (upstream.status === 403) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: PRIVATE_JSON_HEADERS }
    );
  }
  if (upstream.status === 404) {
    return NextResponse.json(
      { error: "Attachment not found" },
      { status: 404, headers: PRIVATE_JSON_HEADERS }
    );
  }
  if (!upstream.ok) {
    return NextResponse.json(
      { error: "Failed to retrieve attachment" },
      { status: 502, headers: PRIVATE_JSON_HEADERS }
    );
  }

  const filename = parseFilenameFromContentDisposition(
    upstream.headers.get("content-disposition")
  );
  const contentType =
    upstream.headers.get("content-type") ?? "application/octet-stream";
  const rawLen = upstream.headers.get("content-length");
  const parsedLen = rawLen !== null ? Number.parseInt(rawLen, 10) : undefined;

  const hardenedHeaders = buildHardenedAttachmentDownloadHeaders({
    filename,
    contentType,
    contentLength:
      typeof parsedLen === "number" && Number.isFinite(parsedLen) && parsedLen >= 0
        ? parsedLen
        : undefined,
    includeVary: true,
  });

  // Stream response directly without buffering into memory
  return new NextResponse(upstream.body, {
    status: 200,
    headers: hardenedHeaders,
  });
}
