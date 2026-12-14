/**
 * Pure validation and canonicalization for NEXT_PUBLIC_CONVEX_URL.
 * Trims accidental whitespace/newlines, requires an explicit http(s):// scheme,
 * rejects control characters / query / hash / userinfo / `.convex.site` hosts,
 * and returns a canonical lowercase-scheme URL safe for ConvexReactClient.
 */

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export function normalizeConvexDeploymentUrl(
  raw: string | undefined
): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (
    CONTROL_CHAR_RE.test(trimmed) ||
    trimmed.includes("\\") ||
    trimmed.includes("?") ||
    trimmed.includes("#")
  ) {
    return null;
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return null;
  }

  const normalizedHost = parsed.hostname.replace(/\.+$/, "").toLowerCase();
  if (!normalizedHost || normalizedHost.endsWith(".convex.site")) {
    return null;
  }

  const canonicalPath = parsed.pathname.replace(/\/+$/, "");
  const canonicalUrl = `${parsed.origin}${canonicalPath}`;

  if (canonicalUrl.toLowerCase().endsWith(".convex.site")) {
    return null;
  }

  return canonicalUrl;
}

/**
 * Validates or derives a Convex HTTP Actions origin (`https://<deployment>.convex.site`)
 * for server-to-Convex requests forwarding Clerk Bearer JWTs.
 * Rejects control chars, userinfo, query/hash, non-https (except localhost), and non-`.convex.site` hosts.
 */
export function normalizeConvexSiteUrl(
  deploymentUrl: string | undefined,
  explicitSiteUrl?: string | undefined
): string | null {
  const validateSite = (raw: string | undefined): string | null => {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (
      !trimmed ||
      CONTROL_CHAR_RE.test(trimmed) ||
      trimmed.includes("\\") ||
      trimmed.includes("?") ||
      trimmed.includes("#")
    ) {
      return null;
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return null;
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      return null;
    }
    const host = parsed.hostname.replace(/\.+$/, "").toLowerCase();
    const isLocal =
      (host === "localhost" || host === "127.0.0.1") &&
      parsed.protocol === "http:";
    if (!isLocal && parsed.protocol !== "https:") {
      return null;
    }
    if (!isLocal && !host.endsWith(".convex.site")) {
      return null;
    }
    const canonicalPath = parsed.pathname.replace(/\/+$/, "");
    return `${parsed.origin}${canonicalPath}`;
  };

  if (explicitSiteUrl?.trim()) {
    return validateSite(explicitSiteUrl);
  }

  const normalizedCloud = normalizeConvexDeploymentUrl(deploymentUrl);
  if (!normalizedCloud) return null;

  try {
    const parsed = new URL(normalizedCloud);
    const host = parsed.hostname.replace(/\.+$/, "").toLowerCase();
    if (host.endsWith(".convex.cloud")) {
      const siteHost = `${host.slice(0, -".convex.cloud".length)}.convex.site`;
      return validateSite(`https://${siteHost}`);
    }
    if (host === "localhost" || host === "127.0.0.1") {
      return normalizedCloud;
    }
    return null;
  } catch {
    return null;
  }
}
