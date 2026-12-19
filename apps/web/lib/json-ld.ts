/**
 * XSS-safe JSON-LD serialization and Schema.org structured-data builders for HustleMail.
 *
 * ZERO `@clerk/*` or `convex/*` imports.
 * Every emitted Offer derives strictly from canonical `PRICING_TIERS` and uses crawlable
 * canonical `https://` URLs (never disallowed `/sign-up` or `mailto:` links).
 * @module lib/json-ld
 */

import { PRICING_TIERS } from "@/lib/pricing-tiers";
import { SITE_NAME, SITE_URL, normalizeCanonicalPath } from "@/lib/seo";

const JSON_LD_ESCAPE_MAP: Record<string, string> = {
  "<": "\\u003c",
  ">": "\\u003e",
  "&": "\\u0026",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

/**
 * Serializes structured data into a safe string for `<script type="application/ld+json">`.
 * Escapes `<`, `>`, `&`, `\u2028`, and `\u2029` so `</script>`, `<!--`, and JS line
 * separators can never break out of the script element while preserving exact JSON round-trips.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  const raw = JSON.stringify(data);
  if (typeof raw !== "string") {
    throw new TypeError("JSON-LD payload must be JSON-serializable");
  }
  return raw.replace(
    /[<>&\u2028\u2029]/g,
    (ch) => JSON_LD_ESCAPE_MAP[ch] ?? ch
  );
}

export function toAbsoluteSiteUrl(path: string): string {
  const normalized = normalizeCanonicalPath(path);
  return normalized === "/" ? SITE_URL : `${SITE_URL}${normalized}`;
}

const DISALLOWED_PUBLIC_PATH_PREFIXES = [
  "/sign-in",
  "/sign-up",
  "/mail",
  "/dashboard",
  "/api",
  "/trpc",
] as const;

const SAFE_CANONICAL_PATH_RE = /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/;

/**
 * Validates that a relative canonical public path contains no schemes, protocol-relative
 * prefixes, traversal segments, query strings, fragments, control chars, or disallowed
 * private/auth/API routes before emitting it into crawlable JSON-LD.
 */
function assertSafeCanonicalPublicPath(path: string, label: string): string {
  if (typeof path !== "string") {
    throw new TypeError(`Invalid ${label}: expected string path`);
  }
  const trimmed = path.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes(":") ||
    trimmed.includes("..") ||
    trimmed.includes("?") ||
    trimmed.includes("#") ||
    /[\u0000-\u001f\u007f\\]/.test(trimmed)
  ) {
    throw new Error(`Unsafe canonical ${label}: ${String(path)}`);
  }
  const normalized = normalizeCanonicalPath(trimmed);
  if (!SAFE_CANONICAL_PATH_RE.test(normalized)) {
    throw new Error(`Malformed canonical ${label}: ${String(path)}`);
  }
  for (const prefix of DISALLOWED_PUBLIC_PATH_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) {
      throw new Error(`Disallowed ${label} in public JSON-LD: ${normalized}`);
    }
  }
  return normalized;
}

export interface BreadcrumbItem {
  readonly name: string;
  readonly path: string;
}

export interface FaqEntry {
  readonly question: string;
  readonly answer: string;
}

export interface CollectionItem {
  readonly name: string;
  readonly description: string;
  readonly path: string;
}

/**
 * Builds truthful `SoftwareApplication` + `Offer` structured data for `/` and `/pricing`.
 * Contains zero invented aggregate ratings or review counts.
 */
export function buildSoftwareApplicationJsonLd(
  path: "/" | "/pricing"
): Record<string, unknown> {
  const pageUrl = toAbsoluteSiteUrl(path);

  const offers = PRICING_TIERS.map((tier) => {
    const baseOffer: Record<string, unknown> = {
      "@type": "Offer",
      name: `${SITE_NAME} ${tier.name}`,
      description: tier.description,
      price: tier.monthlyPriceUsd,
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      url: tier.canonicalOfferUrl,
    };

    if (tier.id === "pro") {
      baseOffer.priceSpecification = {
        "@type": "UnitPriceSpecification",
        price: tier.monthlyPriceUsd,
        priceCurrency: "USD",
        billingDuration: "P1M",
        unitCode: "MON",
      };
    } else if (tier.id === "managed") {
      baseOffer.priceSpecification = {
        "@type": "UnitPriceSpecification",
        price: tier.monthlyPriceUsd,
        priceCurrency: "USD",
        billingDuration: "P1M",
        unitCode: "MON",
        referenceQuantity: {
          "@type": "QuantitativeValue",
          value: 1,
          unitCode: "C62",
          unitText: "domain",
        },
      };
    }

    return baseOffer;
  });

  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${pageUrl}#software`,
    name: SITE_NAME,
    url: SITE_URL,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web, Linux, macOS, Windows",
    description:
      "Email infrastructure that lives in your GitHub repo. Config as code with mail.config.ts, unlimited mailboxes, Free Forever BYO keys, or $8/month Pro managed infrastructure.",
    offers,
  };
}

function buildBreadcrumbNode(
  pageUrl: string,
  breadcrumbs: readonly BreadcrumbItem[]
): Record<string, unknown> {
  return {
    "@type": "BreadcrumbList",
    "@id": `${pageUrl}#breadcrumb`,
    itemListElement: breadcrumbs.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: toAbsoluteSiteUrl(crumb.path),
    })),
  };
}

function buildFaqNode(
  pageUrl: string,
  faqs: readonly FaqEntry[]
): Record<string, unknown> {
  return {
    "@type": "FAQPage",
    "@id": `${pageUrl}#faq`,
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

/**
 * Builds a linked `@graph` (`CollectionPage` + `ItemList` + `BreadcrumbList` + `FAQPage`)
 * for `/compare` and `/use-cases` hub pages.
 */
export function buildCollectionPageJsonLd(input: {
  readonly name: string;
  readonly description: string;
  readonly path: string;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly items: readonly CollectionItem[];
  readonly faqs: readonly FaqEntry[];
}): Record<string, unknown> {
  const pageUrl = toAbsoluteSiteUrl(input.path);

  const itemListNode: Record<string, unknown> = {
    "@type": "ItemList",
    "@id": `${pageUrl}#itemlist`,
    itemListElement: input.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      description: item.description,
      url: toAbsoluteSiteUrl(item.path),
    })),
  };

  const collectionPageNode: Record<string, unknown> = {
    "@type": "CollectionPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: input.name,
    description: input.description,
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
    },
    breadcrumb: { "@id": `${pageUrl}#breadcrumb` },
    mainEntity: { "@id": `${pageUrl}#itemlist` },
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      collectionPageNode,
      itemListNode,
      buildBreadcrumbNode(pageUrl, input.breadcrumbs),
      buildFaqNode(pageUrl, input.faqs),
    ],
  };
}

/**
 * Builds a linked `@graph` (`WebPage` + `BreadcrumbList`, plus optional `FAQPage`
 * when non-empty visible FAQs are provided) for detail and utility pages.
 */
export function buildWebPageJsonLd(input: {
  readonly name: string;
  readonly description: string;
  readonly path: string;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly faqs?: readonly FaqEntry[];
}): Record<string, unknown> {
  const pageUrl = toAbsoluteSiteUrl(input.path);

  const webPageNode: Record<string, unknown> = {
    "@type": "WebPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: input.name,
    description: input.description,
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
    },
    breadcrumb: { "@id": `${pageUrl}#breadcrumb` },
  };

  const graph: Record<string, unknown>[] = [
    webPageNode,
    buildBreadcrumbNode(pageUrl, input.breadcrumbs),
  ];

  if (input.faqs && input.faqs.length > 0) {
    graph.push(buildFaqNode(pageUrl, input.faqs));
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

/**
 * Builds a Schema.org-valid linked `@graph` (`WebPage` + `TechArticle` + `BreadcrumbList`,
 * plus optional `FAQPage` when non-empty visible FAQs are provided) for technical documentation
 * pages such as `/docs`.
 *
 * Schema.org linkage invariant: `breadcrumb` attaches to `WebPage` (not `TechArticle`), and
 * `TechArticle.mainEntityOfPage` links back to `WebPage` (`#webpage`) while `author` and
 * `publisher` strictly reference the `HustleMail` `Organization` (never a `Person`).
 */
export function buildTechArticleJsonLd(input: {
  readonly headline: string;
  readonly description: string;
  readonly path: string;
  readonly imagePath: string;
  readonly breadcrumbs: readonly BreadcrumbItem[];
  readonly faqs?: readonly FaqEntry[];
  readonly proficiencyLevel?: "Beginner" | "Expert";
  readonly dependencies?: string;
}): Record<string, unknown> {
  const safePath = assertSafeCanonicalPublicPath(input.path, "path");
  const safeImagePath = assertSafeCanonicalPublicPath(
    input.imagePath,
    "imagePath"
  );
  const safeBreadcrumbs: BreadcrumbItem[] = input.breadcrumbs.map(
    (crumb, index) => ({
      name: crumb.name,
      path: assertSafeCanonicalPublicPath(
        crumb.path,
        `breadcrumbs[${index}].path`
      ),
    })
  );

  const pageUrl = toAbsoluteSiteUrl(safePath);
  const imageUrl = toAbsoluteSiteUrl(safeImagePath);
  const orgRef = {
    "@type": "Organization",
    name: SITE_NAME,
    url: SITE_URL,
  };

  const webPageNode: Record<string, unknown> = {
    "@type": "WebPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: input.headline,
    description: input.description,
    inLanguage: "en-US",
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
    },
    breadcrumb: { "@id": `${pageUrl}#breadcrumb` },
    mainEntity: { "@id": `${pageUrl}#article` },
  };

  const techArticleNode: Record<string, unknown> = {
    "@type": "TechArticle",
    "@id": `${pageUrl}#article`,
    url: pageUrl,
    mainEntityOfPage: { "@id": `${pageUrl}#webpage` },
    headline: input.headline,
    description: input.description,
    image: imageUrl,
    inLanguage: "en-US",
    proficiencyLevel: input.proficiencyLevel ?? "Beginner",
    author: orgRef,
    publisher: orgRef,
    ...(input.dependencies ? { dependencies: input.dependencies } : {}),
  };

  const graph: Record<string, unknown>[] = [
    webPageNode,
    techArticleNode,
    buildBreadcrumbNode(pageUrl, safeBreadcrumbs),
  ];

  if (input.faqs && input.faqs.length > 0) {
    graph.push(buildFaqNode(pageUrl, input.faqs));
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}
