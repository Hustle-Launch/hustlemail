/**
 * Stub DKIM key generation for development.
 * Stores placeholder tokens rather than literal PEM key material.
 */

export async function generateDKIMKeys(domain: string) {
  const safeDomain = domain.trim().toLowerCase();
  const selector = `hustlemail${Date.now().toString(36)}`;

  return {
    selector,
    publicKey: "pending",
    privateKey: "pending",
    domain: safeDomain,
  };
}

export function signMessage(
  _privateKey: string,
  domain: string,
  selector: string,
  _headers: Record<string, string>,
  _body: string
): string {
  return `v=1; a=rsa-sha256; c=relaxed/relaxed; d=${domain}; s=${selector}; h=from:to:subject; bh=stub; b=stub`;
}
