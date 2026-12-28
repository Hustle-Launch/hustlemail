/**
 * Canonical, repo-grounded content, metadata, OG card data, CTAs, and FAQs for the
 * public `/docs/security` Security Architecture & Webhook Verification Playbook.
 * Re-exports the pure zero-import security inspection engine from `./security-engine`.
 *
 * Security & Isolation invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, `@/lib/analytics`, `@/lib/convex-api`, or `next/*` runtime imports.
 * - Pricing & conversion hrefs derive strictly from canonical `lib/pricing-tiers.ts`.
 * - ZERO invented compliance certifications or unimplemented crypto claims.
 * @module lib/security-playbook
 */

import type { FaqEntry } from "@/lib/json-ld";
import type { BrandOgCardInput } from "@/lib/og-card";
import {
  FREE_SIGNUP_HREF,
  GITHUB_REPO_URL,
  MANAGED_CONTACT_HREF,
  OUTBOUND_DELIVERY_NOTE_FULL,
  PRICING_TIERS,
  PRO_SIGNUP_HREF,
} from "@/lib/pricing-tiers";

export * from "./security-engine";

export const SECURITY_CANONICAL_PATH = "/docs/security" as const;
export const SECURITY_INSPECTOR_ANCHOR_ID =
  "security-architecture-inspector" as const;

export { GITHUB_REPO_URL, OUTBOUND_DELIVERY_NOTE_FULL, PRICING_TIERS };

/* -------------------------------------------------------------------------- */
/*  Canonical SEO Metadata, OG Card, CTAs & Section Anchors                   */
/* -------------------------------------------------------------------------- */

export const SECURITY_OG_ALT =
  "HustleMail Security Architecture — Svix HMAC Webhooks, AES-256-GCM DKIM & Live Inspector" as const;

export const SECURITY_PAGE_META = Object.freeze({
  title: "Security Architecture & Webhook Guide",
  headline:
    "HustleMail Security Architecture, Svix Webhooks & DKIM Encryption Playbook",
  description:
    "Audit HustleMail Svix HMAC webhook verification, AES-256-GCM RSA-2048 DKIM keys, Clerk RBAC isolation, and hardened attachments in a live inspector.",
  path: SECURITY_CANONICAL_PATH,
  ogImagePath: "/docs/security/opengraph-image",
  alt: SECURITY_OG_ALT,
});

export const SECURITY_OG_CARD: BrandOgCardInput = Object.freeze({
  eyebrow: "Security Architecture",
  title: "Security & Webhook Verification.",
  subtitle:
    "Inspect fail-closed Svix HMAC-SHA256 webhooks, AES-256-GCM RSA-2048 DKIM keys, multi-tenant Clerk RBAC, and zero-public-URL attachments.",
  badges: Object.freeze([
    "Svix HMAC-SHA256",
    "AES-256-GCM DKIM",
    "Zero-PII Inspector",
  ]),
  footerPath: SECURITY_CANONICAL_PATH,
});

export interface SecurityCtaLink {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export const SECURITY_HERO_CTAS: readonly SecurityCtaLink[] = Object.freeze([
  Object.freeze({
    label: "Start Pro ($8/mo)",
    href: PRO_SIGNUP_HREF,
    external: false,
  }),
  Object.freeze({
    label: "Start Free Forever",
    href: FREE_SIGNUP_HREF,
    external: false,
  }),
]);

export const SECURITY_ANCHOR_LINKS: readonly {
  readonly label: string;
  readonly href: string;
}[] = Object.freeze([
  Object.freeze({
    label: "Inspector",
    href: `#${SECURITY_INSPECTOR_ANCHOR_ID}`,
  }),
  Object.freeze({ label: "Svix Webhooks", href: "#svix-webhooks" }),
  Object.freeze({ label: "DKIM Vault", href: "#dkim-lifecycle" }),
  Object.freeze({ label: "Tenant RBAC", href: "#tenant-isolation" }),
  Object.freeze({ label: "Attachments & Routes", href: "#attachments-and-routes" }),
  Object.freeze({ label: "Tiers", href: "#tiers" }),
  Object.freeze({ label: "FAQ", href: "#faq" }),
]);

export const SECURITY_INSPECTOR_CTAS: readonly SecurityCtaLink[] =
  Object.freeze([
    Object.freeze({
      label: "Start Pro ($8/mo)",
      href: PRO_SIGNUP_HREF,
      external: false,
    }),
    Object.freeze({
      label: "Start Free Forever",
      href: FREE_SIGNUP_HREF,
      external: false,
    }),
    Object.freeze({
      label: "Managed ($80/domain/mo)",
      href: MANAGED_CONTACT_HREF,
      external: false,
    }),
  ]);

export const SECURITY_BOTTOM_PRIMARY_CTAS: readonly SecurityCtaLink[] =
  Object.freeze([
    Object.freeze({
      label: "Start Pro ($8/mo)",
      href: PRO_SIGNUP_HREF,
      external: false,
    }),
    Object.freeze({
      label: "Start Free Forever",
      href: FREE_SIGNUP_HREF,
      external: false,
    }),
  ]);

export const SECURITY_BOTTOM_SECONDARY_LINKS: readonly SecurityCtaLink[] =
  Object.freeze([
    Object.freeze({
      label: "Compare Pricing & Estimator",
      href: "/pricing",
      external: false,
    }),
    Object.freeze({
      label: "mail.config.ts Playground",
      href: "/docs#playground",
      external: false,
    }),
    Object.freeze({
      label: "DNS Playbook & DKIM Formatter",
      href: "/docs/dns#formatter",
      external: false,
    }),
    Object.freeze({
      label: "Outbound Deliverability Simulator",
      href: "/docs/deliverability#outbound-deliverability-simulator",
      external: false,
    }),
    Object.freeze({
      label: "Spam, Routing & Rules Simulator",
      href: "/docs/spam-and-routing#simulator",
      external: false,
    }),
    Object.freeze({
      label: "Self-Hosting Guide & Readiness Planner",
      href: "/docs/self-hosting#self-hosting-readiness-planner",
      external: false,
    }),
    Object.freeze({
      label: "API & Webhook Reference & cURL Builder",
      href: "/docs/api#api-webhook-reference-builder",
      external: false,
    }),
    Object.freeze({
      label: "CLI & mail.config.ts Reference & Builder",
      href: "/docs/cli#cli-command-builder",
      external: false,
    }),
    Object.freeze({
      label: "Explore Live Demo",
      href: "/demo",
      external: false,
    }),
    Object.freeze({
      label: "Privacy Policy",
      href: "/privacy",
      external: false,
    }),
    Object.freeze({
      label: "Audit MIT Source on GitHub",
      href: GITHUB_REPO_URL,
      external: true,
    }),
    Object.freeze({
      label: "Managed ($80/domain/mo)",
      href: MANAGED_CONTACT_HREF,
      external: false,
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Section 1: Svix Webhook Verification Boundary                             */
/* -------------------------------------------------------------------------- */

export interface SvixBoundaryStageDoc {
  readonly order: string;
  readonly stage: string;
  readonly scope: string;
  readonly behavior: string;
}

export const SVIX_BOUNDARY_STAGES: readonly SvixBoundaryStageDoc[] =
  Object.freeze([
    Object.freeze({
      order: "01",
      stage: "Fail-Closed Secret & Header Bounds",
      scope: "convex/lib/svix.ts",
      behavior:
        "Returns HTTP 503 if RESEND_WEBHOOK_SECRET is unset. Requires trimmed svix-id (<= 256 printable ASCII), svix-timestamp (<= 20 chars), and svix-signature (<= 2048 chars), returning HTTP 400 before touching the stream.",
    }),
    Object.freeze({
      order: "02",
      stage: "Streaming 512 KiB Body Cap",
      scope: "readBoundedText · V8 isolate",
      behavior:
        "Checks declared Content-Length and cancels the ReadableStream mid-flight if UTF-8 bytes exceed 512 KiB (524,288 bytes), returning HTTP 413 without buffering multi-MB payloads into V8 memory.",
    }),
    Object.freeze({
      order: "03",
      stage: "300s Replay Window & WebCrypto HMAC",
      scope: "WebCrypto · HMAC-SHA256",
      behavior:
        "Validates numeric svix-timestamp inside ±300 seconds (5 minutes), strips the optional Svix secret prefix, signs svix-id.svix-timestamp.rawBody with SHA-256 HMAC, and evaluates at most 10 space-delimited v1 candidates via byte-wise XOR constantTimeEqual.",
    }),
    Object.freeze({
      order: "04",
      stage: "JSON Object Gate & Clerk Webhook Parity",
      scope: "convex/http.ts · clerk-webhook.ts",
      behavior:
        "Rejects malformed JSON or arrays/primitives with HTTP 400, routes verified email.received and delivery events cleanly, and mirrors Svix verification on POST /api/webhooks/clerk (logging non-PII metadata only).",
    }),
  ]);

export interface SvixFailureCodeRow {
  readonly httpStatus: string;
  readonly triggerCondition: string;
  readonly jsonResponse: string;
  readonly securityGuarantee: string;
}

export const SVIX_FAILURE_CODE_MATRIX: readonly SvixFailureCodeRow[] =
  Object.freeze([
    Object.freeze({
      httpStatus: "503",
      triggerCondition: "RESEND_WEBHOOK_SECRET missing or whitespace-only",
      jsonResponse: '{ "error": "Webhook secret not configured" }',
      securityGuarantee:
        "Fail-closed: never accepts unsigned payloads if an environment variable is accidentally cleared.",
    }),
    Object.freeze({
      httpStatus: "400",
      triggerCondition:
        "Missing Svix headers, svix-id > 256 or non-printable ASCII, svix-timestamp > 20, or svix-signature > 2048",
      jsonResponse:
        '{ "error": "Missing Svix headers" } or { "error": "Invalid Svix headers" }',
      securityGuarantee:
        "Blocks oversized header DoS and control-character injection before reading request body bytes.",
    }),
    Object.freeze({
      httpStatus: "413",
      triggerCondition:
        "Content-Length or streamed UTF-8 body exceeds 512 KiB (524,288 bytes)",
      jsonResponse: '{ "error": "Webhook payload too large" }',
      securityGuarantee:
        "Cancels body reader immediately so oversized payloads cannot exhaust V8 isolate memory or CPU.",
    }),
    Object.freeze({
      httpStatus: "401",
      triggerCondition:
        "Non-digit timestamp, |now - ts| > 300s, malformed/empty secret, or zero matching v1 signatures (first 10 checked)",
      jsonResponse: '{ "error": "Invalid webhook signature" }',
      securityGuarantee:
        "Uniform 401 prevents oracle leakage between replay expiry, secret decoding, and HMAC mismatch.",
    }),
    Object.freeze({
      httpStatus: "400",
      triggerCondition: "Verified body is invalid JSON, null, array, or primitive",
      jsonResponse: '{ "error": "Invalid JSON payload" }',
      securityGuarantee:
        "Strict object-shape check before routing email.received or delivery event handlers.",
    }),
    Object.freeze({
      httpStatus: "200",
      triggerCondition:
        "Valid v1 HMAC, within ±300s window, <= 512 KiB valid JSON object",
      jsonResponse:
        '{ "received": true, "eventType": "...", "svixId": "..." }',
      securityGuarantee:
        "Routes into idempotent inbound ingestion or delivery state transitions; unrecognized types return ignored: true.",
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Section 2: RSA-2048 DKIM Key Lifecycle & At-Rest Encryption               */
/* -------------------------------------------------------------------------- */

export interface DkimLifecycleCardDoc {
  readonly badge: string;
  readonly title: string;
  readonly bullets: readonly string[];
}

export const DKIM_LIFECYCLE_CARDS: readonly DkimLifecycleCardDoc[] =
  Object.freeze([
    Object.freeze({
      badge: "HKDF-SHA256 + AES-256-GCM",
      title: "Authenticated At-Rest Private Key Vault",
      bullets: Object.freeze([
        "Private keys live exclusively in the internal domainDkimKeys table (never queried by public Convex queries); legacy domains.dkimPrivateKey is scrubbed on write and stripped by toSafeDomain().",
        "Each 2048-bit RSA PKCS#8 PEM is encrypted in Node (dkim_node.ts) using HKDF-SHA256 (info hustlemail:dkim-private-key:v1, 16-byte CSPRNG salt, 32-byte derived key zeroed in finally) + AES-256-GCM (12-byte IV, explicit 16-byte auth tag) bound to AAD domainId:selector:v1.",
        "Master keys require >= 256 bits with even-length hex validated before strict canonical base64; optional DKIM_ENCRYPTION_KEY_PREVIOUS enables decrypt-only zero-downtime master key rollover.",
      ]),
    }),
    Object.freeze({
      badge: "internalAction · CAS Nonce",
      title: "Zero-Downtime Keygen & Staged Rotation",
      bullets: Object.freeze([
        "generateAndStoreDKIMKeys and signEmailWithDKIM are Node-only internalAction handlers (\"use node\";)—unreachable from external clients, with zero private-key logging.",
        "Generates CSPRNG selectors hm<YYYYMM><8-hex> (16 chars, fitting the 21-char budget for 220-char domains within RFC 1035 253-char FQDNs) with up to 3 selector collision tries and 3 total auto attempts (1 initial + 2 retries at 5s and 10s, skipping retries on any DKIM_ENCRYPTION_KEY* config error).",
        "CAS fencing (dkimGenerationNonce), 30s keygen/rotation cooldowns (persisted across cancels), and staging -> DNS verify -> atomic promote/retire keep healthy domains active during rotation and in-flight DNS rechecks.",
      ]),
    }),
    Object.freeze({
      badge: "RFC 6376 · ASN.1 SPKI",
      title: "Strict DNS Verification & Signing Alignment",
      bullets: Object.freeze([
        "V8-safe strict ASN.1 DER SPKI validator verifies RSA OID 1.2.840.113549.1.1.1, odd >= 2048-bit modulus, and odd public exponent >= 3 (rejecting placeholders like p=pending or weak keys).",
        "parseDkimTxtRecord() and evaluateDkimTxtLookup() enforce single TXT RRset at <selector>._domainkey.<domain>, lowercase tags, no duplicate tags, v=DKIM1 first, k=rsa only, h= including sha256, s= allowing email/*, and non-empty p=.",
        "signDkimHeader() signs relaxed/relaxed RSA-SHA256, oversigns singleton headers (from, subject, to, date, message-id), and enforces quoted-string-safe RFC 5322 From alignment against the signing domain.",
      ]),
    }),
  ]);

export interface DkimEnvelopeRow {
  readonly segment: string;
  readonly encoding: string;
  readonly invariant: string;
}

export const DKIM_ENVELOPE_SPEC: readonly DkimEnvelopeRow[] = Object.freeze([
  Object.freeze({
    segment: "Version (v1)",
    encoding: 'Literal "v1"',
    invariant:
      "Rejects unknown envelope versions and rejects any payload containing raw PRIVATE KEY PEM text.",
  }),
  Object.freeze({
    segment: "Salt (<b64salt16>)",
    encoding: "Strict canonical base64 (16 bytes)",
    invariant:
      "Per-record CSPRNG salt feeding HKDF-SHA256 with info hustlemail:dkim-private-key:v1 to derive a unique 32-byte AES key.",
  }),
  Object.freeze({
    segment: "IV (<b64iv12>)",
    encoding: "Strict canonical base64 (12 bytes)",
    invariant:
      "Per-record CSPRNG 96-bit nonce for AES-256-GCM; exact 12-byte length asserted before decryption.",
  }),
  Object.freeze({
    segment: "Auth Tag (<b64tag16>)",
    encoding: "Strict canonical base64 (16 bytes)",
    invariant:
      "Explicit 128-bit GCM authentication tag verified against ciphertext AND AAD domainId:selector:v1 to block cross-domain ciphertext swaps.",
  }),
  Object.freeze({
    segment: "Ciphertext (<b64ct>)",
    encoding: "Strict canonical base64 (>= 1 byte)",
    invariant:
      "Encrypted PKCS#8 RSA-2048 private key; tried against DKIM_ENCRYPTION_KEY first, then optional DKIM_ENCRYPTION_KEY_PREVIOUS.",
  }),
]);

/* -------------------------------------------------------------------------- */
/*  Section 3: Multi-Tenant Clerk Auth, RBAC, Invitations & Pro Gate          */
/* -------------------------------------------------------------------------- */

export interface TenantIsolationCardDoc {
  readonly badge: string;
  readonly title: string;
  readonly detail: string;
  readonly sourceFile: string;
}

export const TENANT_ISOLATION_CARDS: readonly TenantIsolationCardDoc[] =
  Object.freeze([
    Object.freeze({
      badge: "Clerk JWT · applicationID: convex",
      title: "Verified-Email Identity Gate",
      detail:
        "convex/auth.config.ts resolves CLERK_FRONTEND_API_URL or CLERK_JWT_ISSUER_DOMAIN lazily. getVerifiedIdentityEmail() and requireVerifiedIdentityEmail() fail closed whenever email is missing or emailVerified === false.",
      sourceFile: "convex/lib/auth_config.ts · convex/lib/auth.ts",
    }),
    Object.freeze({
      badge: "owner > member > readonly",
      title: "Domain Ownership & Bounded Mailbox RBAC",
      detail:
        "Domain owners hold implicit owner access across their mailboxes; other users require explicit mailboxAccess rows (bounded .take(10), picking the highest role). Missing and unowned domain/message IDs throw uniform Unauthorized errors.",
      sourceFile: "convex/lib/auth.ts",
    }),
    Object.freeze({
      badge: "Anti-Enumeration · Zero Oracles",
      title: "Consent-Based Mailbox Invitations",
      detail:
        "Invites never query global users. Accepting requires a verified matching Clerk email and throws uniform Unauthorized on missing/foreign/non-pending IDs; revoking a missing userId returns idempotent { removedCount: 0, cancelledInvites: 0 }.",
      sourceFile: "convex/lib/invitations.ts",
    }),
    Object.freeze({
      badge: "5-Min Subkey · 9 Pro Actions",
      title: "Server-to-Server HMAC Pro Feature Gate",
      detail:
        "Pro-gated writes (labels, inbox rules, Resend domain sync, self-only test email) verify a v1.<expMs>.<b64Sig> WebCrypto HMAC-SHA256 subkey (hustlemail:pro-feature-gate:v1, 5m TTL, +60s future skew max, 0s past grace, never returned to browsers).",
      sourceFile: "convex/lib/pro_gate.ts",
    }),
  ]);

export interface TenantCapRow {
  readonly resource: string;
  readonly limitValue: string;
  readonly hygieneRule: string;
}

export const TENANT_BOUNDED_LIMITS: readonly TenantCapRow[] = Object.freeze([
  Object.freeze({
    resource: "Domains per owner & domain length",
    limitValue: "50 domains · <= 220 chars",
    hygieneRule:
      "Rejects IPv4/IPv6, single-label hosts, and 13 reserved TLDs (.localhost, .internal, .local, .example, .test, etc.).",
  }),
  Object.freeze({
    resource: "Mailboxes, members & pending invites",
    limitValue: "100 boxes · 25 members · 100 invites",
    hygieneRule:
      "Zero .collect() calls across auth/invitation/domain queries; allowlist projections omit invitedByClerkId, ownerId, and dkimPrivateKey.",
  }),
  Object.freeze({
    resource: "Public domain & message projections",
    limitValue: "toSafeDomain · toSafeMember · stripAuthHeaders",
    hygieneRule:
      "Strips legacy dkimPrivateKey, CAS lock/nonce tokens, clerkId, raw authHeaders, hidden BCC delivery fields, and raw storageId/externalUrl.",
  }),
  Object.freeze({
    resource: "Dedicated anti-reset rate-limit tables",
    limitValue: "resendSync · testEmail · activation",
    hygieneRule:
      "Rate-limit counters live in internal tables outside users and domains so self-service deletion cannot reset cooldowns or daily caps.",
  }),
]);

/* -------------------------------------------------------------------------- */
/*  Section 4: Attachment Hardening & Public vs Private Route Boundaries      */
/* -------------------------------------------------------------------------- */

export interface AttachmentGuardCardDoc {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
}

export const ATTACHMENT_SECURITY_CARDS: readonly AttachmentGuardCardDoc[] =
  Object.freeze([
    Object.freeze({
      label: "Zero Public Storage URLs",
      value: "0 ctx.storage.getUrl calls",
      detail:
        "Downloads stream through GET /api/attachments/<messageId>/<index> -> Convex GET /attachments/download (redirect: error to .convex.site) checking Clerk JWT, mailbox RBAC, and storedAttachments tenant/message binding.",
    }),
    Object.freeze({
      label: "Hardened Download Headers",
      value: "CSP sandbox · nosniff · DENY",
      detail:
        "Every download sets Content-Disposition: attachment (ASCII + RFC 5987, BiDi/control stripped), X-Content-Type-Options: nosniff, Content-Security-Policy: default-src 'none'; sandbox, Cache-Control: private, no-store, Referrer-Policy: no-referrer, and X-Frame-Options: DENY.",
    }),
    Object.freeze({
      label: "Extension, MIME & Magic-Byte Filters",
      value: "58 blocked exts · 33 MIME · 512B",
      detail:
        "Strips trailing dots/spaces (blocking evil.exe.), enforces 33 allowed MIME types (32 extension fallbacks, zero SVG/HTML), and probes leading 512 bytes for PE MZ, ELF, Mach-O, #!, and disguised HTML/SVG/script payloads.",
    }),
    Object.freeze({
      label: "Upload Anti-Hijack & Inbound SSRF",
      value: "5 MB cap · 1h window · HTTPS-443",
      detail:
        "Checks by_storage_id and 1h upload TTL before deleting rejected uploads; extends pending TTL +30m on send claim. Inbound Resend fetches allow at most 1 SSRF-revalidated 3xx hop (HTTPS-443 only, blocking metadata hosts and *.nip.io/*.sslip.io/*.xip.io).",
    }),
  ]);

export interface RouteBoundaryRow {
  readonly routeGroup: string;
  readonly middlewareHandling: string;
  readonly authEnforcement: string;
  readonly clientBundleIsolation: string;
}

export const ROUTE_BOUNDARY_MATRIX: readonly RouteBoundaryRow[] = Object.freeze(
  [
    Object.freeze({
      routeGroup:
        "Public static pages (/, /pricing, /docs/*, /compare/*, /use-cases/*, /demo, /privacy, /terms, OG PNGs, /llms.txt, /sitemap.xml)",
      middlewareHandling:
        "Strictly outside apps/web/proxy.ts matcher — zero Clerk handshake, zero Set-Cookie, zero noindex redirect.",
      authEnforcement: "None (public read-only force-static content).",
      clientBundleIsolation:
        "BaseProviders only — zero @clerk/* or convex/* imports in public routes.",
    }),
    Object.freeze({
      routeGroup: "Private webmail & workspace (/mail/*, /dashboard/*)",
      middlewareHandling:
        "Matched by proxy.ts and gated by isPrivateRoute() -> auth.protect().",
      authEnforcement:
        "Unauthenticated requests redirect on-domain to /sign-in; Convex queries re-verify Clerk JWT + mailbox/domain RBAC.",
      clientBundleIsolation:
        "Mounted inside private Clerk + Convex authenticated provider tree.",
    }),
    Object.freeze({
      routeGroup: "Auth entry routes (/sign-in/*, /sign-up/*)",
      middlewareHandling:
        "Matched by proxy.ts for Clerk session handling; excluded from isPrivateRoute() to avoid redirect loops.",
      authEnforcement:
        "Disallowed in robots.txt and excluded from sitemap.xml and llms.txt.",
      clientBundleIsolation: "Dedicated Clerk authentication components.",
    }),
    Object.freeze({
      routeGroup:
        "Next.js API & Convex HTTP endpoints (/api/*, /webhooks/resend, /attachments/*)",
      middlewareHandling:
        "/api/* runs Clerk session context without HTML auth redirects; Convex HTTP router runs in Convex V8 isolates.",
      authEnforcement:
        "Per-route verification: Svix HMAC (webhooks), Clerk JWT + RBAC (attachments/send), or 5m/10m HMAC tokens (Pro/outbound).",
      clientBundleIsolation:
        "Server-only handlers; private/no-store JSON & streamed attachment responses.",
    }),
  ]
);

/* -------------------------------------------------------------------------- */
/*  Always-Visible Security FAQ (1:1 Parity with FAQPage JSON-LD)             */
/* -------------------------------------------------------------------------- */

export const SECURITY_FAQS: readonly FaqEntry[] = Object.freeze([
  Object.freeze({
    question:
      "How does HustleMail verify inbound and delivery webhooks against tampering and replay attacks?",
    answer:
      "Convex's POST /webhooks/resend handler (convex/lib/svix.ts) fails closed with HTTP 503 if RESEND_WEBHOOK_SECRET is unset, checks Svix header presence and length/ASCII bounds (HTTP 400), cancels streaming bodies over 512 KiB before signature math (HTTP 413), and verifies WebCrypto HMAC-SHA256 signatures within a strict ±300-second timestamp window using byte-wise constant-time comparison across at most 10 v1 candidates (uniform HTTP 401 on any verification failure).",
  }),
  Object.freeze({
    question: "How are per-domain 2048-bit RSA DKIM private keys stored and encrypted at rest?",
    answer:
      "DKIM private keys are generated inside a Node-only Convex internalAction (convex/dkimActions.ts) and stored solely in the internal domainDkimKeys table—never returned by public queries and never logged. Each PKCS#8 private key is encrypted with HKDF-SHA256 (per-record 16-byte CSPRNG salt, 32-byte derived key zeroed in finally) and AES-256-GCM (12-byte IV, 16-byte explicit auth tag) bound to AAD domainId:selector:v1, with decrypt-only master key rollover via DKIM_ENCRYPTION_KEY_PREVIOUS.",
  }),
  Object.freeze({
    question:
      "How does HustleMail isolate tenants across domains, shared mailboxes, and team invitations?",
    answer:
      "Every private Convex query and mutation authenticates the Clerk JWT (applicationID: convex) and enforces either domain ownership (domains.ownerId === identity.subject) or bounded mailboxAccess roles (owner > member > readonly). Invitations require explicit consent from a verified matching email claim (rejecting emailVerified: false), never query the global users table on invite, and return uniform Unauthorized errors or idempotent no-op revocations to prevent cross-tenant existence oracles.",
  }),
  Object.freeze({
    question: "Are email attachments exposed on public CDN or storage URLs?",
    answer:
      "No. HustleMail never calls ctx.storage.getUrl anywhere in the codebase. Every attachment downloads through GET /api/attachments/<messageId>/<index> backed by Convex's auth-scoped /attachments/download endpoint, which re-verifies the Clerk JWT, mailbox RBAC, and storedAttachments tenant/message binding before streaming with Content-Disposition: attachment, X-Content-Type-Options: nosniff, Content-Security-Policy: default-src 'none'; sandbox, Cache-Control: private, no-store, and X-Frame-Options: DENY.",
  }),
  Object.freeze({
    question: "Why do public docs and marketing routes stay completely outside Clerk middleware?",
    answer:
      "apps/web/proxy.ts scopes Clerk middleware strictly to /mail/*, /dashboard/*, /sign-in/*, /sign-up/*, and /(api|trpc)/*, while public pages render under BaseProviders with zero @clerk/* or convex/* imports. That guarantees static HTML routes like /, /pricing, /docs/security, OG/Twitter PNGs, /sitemap.xml, and /llms.txt never trigger Clerk auth handshakes, Set-Cookie headers, or accidental noindex redirects.",
  }),
  Object.freeze({
    question:
      "Does the Security & Webhook Verification Inspector send my secrets, domains, or headers over the network?",
    answer:
      "No. The inspector runs 100% locally in your browser using deterministic RFC 2606 fixtures (example.com and ops.example.com) with zero network requests, zero cookies or browser storage, and zero free-text inputs. All security controls documented on this page are open-source in HustleMail's MIT repository and apply across Free Forever ($0 BYO), Pro ($8/month), Managed ($80/domain/month), and Self-Hosted deployments.",
  }),
]);
