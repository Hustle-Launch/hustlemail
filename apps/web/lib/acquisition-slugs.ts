/**
 * Zero-alias canonical slug allowlists shared between Next.js runtime config
 * (`apps/web/next.config.ts`) and acquisition page catalogs (`lib/acquisition-pages.ts`).
 *
 * ZERO `@/*` path aliases, ZERO `@clerk/*` or `convex/*` imports so Next.js config
 * transpilation can import this module directly via relative path.
 * @module lib/acquisition-slugs
 */

export const COMPARE_SLUGS = Object.freeze([
  "flat-rate-vs-per-seat-email",
  "config-as-code-vs-admin-console-email",
  "byo-keys-vs-managed-pro",
  "unlimited-mailboxes-vs-shared-aliases",
  "custom-domain-catch-all-vs-routed-inboxes",
  "self-hosted-oss-vs-managed-pro-email",
  "custom-domain-email-vs-gmail-aliases",
  "hustlemail-vs-cloudflare-email-routing",
  "hustlemail-vs-improvmx-forwarding",
  "hustlemail-vs-forwardemail",
  "hustlemail-vs-fastmail-for-teams",
  "hustlemail-vs-zoho-mail-for-teams",
  "hustlemail-vs-migadu-for-domains",
  "hustlemail-vs-mxroute-for-domains",
  "hustlemail-vs-purelymail-for-domains",
  "hustlemail-vs-mailgun-routes",
  "hustlemail-vs-postmark-inbound",
  "hustlemail-vs-sendgrid-inbound-parse",
  "hustlemail-vs-aws-ses-inbound",
  "hustlemail-vs-amazon-workmail",
  "hustlemail-vs-rackspace-email",
  "hustlemail-vs-namecheap-private-email",
  "hustlemail-vs-titan-email",
  "hustlemail-vs-ionos-mail",
] as const);

export type CompareSlug = (typeof COMPARE_SLUGS)[number];

export const USE_CASE_SLUGS = Object.freeze([
  "founder-and-indie-team-mailboxes",
  "developer-email-infrastructure-as-code",
  "agency-multi-domain-email-ops",
  "multi-brand-portfolio-founders",
  "support-and-ops-inbox-routing",
  "saas-transactional-and-team-domain-email",
  "consultants-and-fractional-executives",
  "ecommerce-and-local-business-domain-email",
  "open-source-maintainers-and-dev-communities",
  "bootstrapped-saas-and-micro-acquisitions",
  "ai-agent-and-automation-inboxes",
  "dev-agencies-and-client-handovers",
  "startup-domain-email-migration",
  "security-and-compliance-domain-email",
  "incident-response-and-oncall-alert-inboxes",
  "customer-onboarding-and-lifecycle-email-ops",
  "b2b-sales-and-partner-inbox-ops",
  "recruiting-and-hiring-inbox-ops",
  "legal-and-finance-ops-inbox-routing",
  "property-management-and-real-estate-team-inboxes",
  "logistics-and-supply-chain-ops-inboxes",
  "nonprofit-and-community-org-domain-inboxes",
  "events-and-hospitality-venue-inboxes",
  "education-and-training-academy-domain-inboxes",
] as const);

export type UseCaseSlug = (typeof USE_CASE_SLUGS)[number];
