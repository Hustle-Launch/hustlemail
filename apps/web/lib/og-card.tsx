/**
 * Shared Satori-safe `1200x630` PNG social card renderer for `force-static`
 * `opengraph-image.tsx` and `twitter-image.tsx` routes.
 *
 * Security & Reliability invariants:
 * - Zero `fetch()`, zero external font URLs, zero remote `<img>` elements (100% deterministic
 *   at build time, zero SSRF or offline build flakiness).
 * - Sets explicit lowercase `"cache-control"` header (non-immutable) so unhashed static PNG
 *   routes never inherit `@vercel/og`'s 1-year `immutable` cache header.
 * - ZERO `@clerk/*` or `convex/*` imports.
 * @module lib/og-card
 */

import { ImageResponse } from "next/og";

export const OG_IMAGE_SIZE = {
  width: 1200,
  height: 630,
} as const;

export const OG_IMAGE_CONTENT_TYPE = "image/png" as const;

export const OG_IMAGE_CACHE_CONTROL =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" as const;

export const OG_IMAGE_CONTENT_TYPE_OPTIONS = "nosniff" as const;

export interface BrandOgCardInput {
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly badges: readonly string[];
  readonly footerPath: string;
}

const MAX_OG_CARD_CACHE_ENTRIES = 64;

interface CachedOgCardEntry {
  bytes: Uint8Array | null;
  promise: Promise<Uint8Array>;
}

// Deterministic, bounded in-process cache keyed by normalized card input so
// identical opengraph-image + twitter-image pairs share one Satori/Resvg render.
const ogCardCache = new Map<string, CachedOgCardEntry>();

function buildOgCardHeaders(): Headers {
  const headers = new Headers();
  headers.set("content-type", OG_IMAGE_CONTENT_TYPE);
  headers.set("cache-control", OG_IMAGE_CACHE_CONTROL);
  headers.set("x-content-type-options", OG_IMAGE_CONTENT_TYPE_OPTIONS);
  return headers;
}

function getOgCardCacheKey(
  input: BrandOgCardInput,
  visibleBadges: readonly string[]
): string {
  return JSON.stringify([
    input.eyebrow,
    input.title,
    input.subtitle,
    visibleBadges,
    input.footerPath,
  ]);
}

function createPngResponseFromBytes(bytes: Uint8Array): Response {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Response(copy, {
    status: 200,
    headers: buildOgCardHeaders(),
  });
}

function createPngResponseFromPromise(promise: Promise<Uint8Array>): Response {
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const bytes = await promise;
        controller.enqueue(bytes);
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });
  return new Response(stream, {
    status: 200,
    headers: buildOgCardHeaders(),
  });
}

export function renderBrandOgCard(input: BrandOgCardInput): Response {
  const titleFontSize = input.title.length > 48 ? "44px" : "54px";
  const footerFontSize = input.footerPath.length > 36 ? "16px" : "18px";
  const visibleBadges = input.badges.slice(0, 3);
  const cacheKey = getOgCardCacheKey(input, visibleBadges);

  const cached = ogCardCache.get(cacheKey);
  if (cached) {
    return cached.bytes
      ? createPngResponseFromBytes(cached.bytes)
      : createPngResponseFromPromise(cached.promise);
  }

  const response = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "52px 64px",
          backgroundColor: "#09090b",
          backgroundImage:
            "radial-gradient(circle at 88% 12%, rgba(99, 102, 241, 0.32), transparent 48%), radial-gradient(circle at 12% 88%, rgba(139, 92, 246, 0.22), transparent 45%)",
          color: "#fafafa",
          fontFamily: "system-ui, -apple-system, sans-serif",
          border: "1px solid rgba(255, 255, 255, 0.08)",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "24px",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
            }}
          >
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #4f46e5, #9333ea)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "24px",
                fontWeight: 700,
                color: "#ffffff",
              }}
            >
              H
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
              }}
            >
              <span
                style={{
                  fontSize: "26px",
                  fontWeight: 700,
                  letterSpacing: "-0.02em",
                  color: "#ffffff",
                }}
              >
                HustleMail
              </span>
              <span
                style={{
                  fontSize: "14px",
                  color: "#a1a1aa",
                }}
              >
                Email infrastructure in your repo
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 18px",
              borderRadius: "999px",
              backgroundColor: "rgba(99, 102, 241, 0.16)",
              border: "1px solid rgba(129, 140, 248, 0.35)",
              color: "#c7d2fe",
              fontSize: "18px",
              fontWeight: 600,
            }}
          >
            {input.eyebrow}
          </div>
        </div>

        {/* Center copy */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "1040px",
          }}
        >
          <div
            style={{
              fontSize: titleFontSize,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            }}
          >
            {input.title}
          </div>
          <div
            style={{
              fontSize: "23px",
              lineHeight: 1.4,
              color: "#d4d4d8",
              maxWidth: "960px",
            }}
          >
            {input.subtitle}
          </div>
        </div>

        {/* Bottom 2-row stack (badges + canonical URL) so long per-slug paths never collide */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: "12px",
            width: "100%",
            paddingTop: "20px",
            borderTop: "1px solid rgba(255, 255, 255, 0.12)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            {visibleBadges.map((badge) => (
              <div
                key={badge}
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "8px 16px",
                  borderRadius: "10px",
                  backgroundColor: "rgba(255, 255, 255, 0.06)",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  color: "#e4e4e7",
                  fontSize: "17px",
                  fontWeight: 600,
                }}
              >
                {badge}
              </div>
            ))}
          </div>

          <div
            style={{
              display: "flex",
              fontSize: footerFontSize,
              fontWeight: 600,
              color: "#a5b4fc",
            }}
          >
            {`mail.hustlelaunch.com${input.footerPath}`}
          </div>
        </div>
      </div>
    ),
    {
      ...OG_IMAGE_SIZE,
      headers: {
        // Lowercase keys override @vercel/og defaults cleanly instead of concatenating.
        "cache-control": OG_IMAGE_CACHE_CONTROL,
        "x-content-type-options": OG_IMAGE_CONTENT_TYPE_OPTIONS,
      },
    }
  );

  response.headers.set("cache-control", OG_IMAGE_CACHE_CONTROL);
  response.headers.set("x-content-type-options", OG_IMAGE_CONTENT_TYPE_OPTIONS);

  const entry: CachedOgCardEntry = {
    bytes: null,
    promise: response
      .arrayBuffer()
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        entry.bytes = bytes;
        return bytes;
      })
      .catch((err) => {
        if (ogCardCache.get(cacheKey) === entry) {
          ogCardCache.delete(cacheKey);
        }
        throw err;
      }),
  };

  if (ogCardCache.size >= MAX_OG_CARD_CACHE_ENTRIES) {
    const oldestKey = ogCardCache.keys().next().value;
    if (oldestKey !== undefined) {
      ogCardCache.delete(oldestKey);
    }
  }
  ogCardCache.set(cacheKey, entry);

  return createPngResponseFromPromise(entry.promise);
}
