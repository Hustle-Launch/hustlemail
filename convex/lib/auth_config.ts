/**
 * Pure Clerk JWT issuer domain normalization for Convex auth configuration.
 * Evaluates primary and fallback env getters lazily inside try/catch so Convex's
 * auth.config.ts evaluator never fails with AuthConfigMissingEnvironmentVariable
 * on either an unused fallback or a fallback-only deployment.
 */

export function normalizeIssuerDomain(raw: string | undefined): string {
  return (raw ?? "").trim().replace(/\/+$/, "");
}

function safeReadGetter(getter: () => string | undefined): string {
  try {
    return normalizeIssuerDomain(getter());
  } catch {
    return "";
  }
}

export function resolveClerkIssuerDomain(
  getPrimary: () => string | undefined,
  getFallback: () => string | undefined
): string {
  const primary = safeReadGetter(getPrimary);
  if (primary) {
    return primary;
  }
  return safeReadGetter(getFallback);
}
