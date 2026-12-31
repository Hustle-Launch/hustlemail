/**
 * Canonical readonly catalog of all 10 pure-client, zero-PII interactive
 * Markdown-export tools across HustleMail's public static documentation,
 * pricing, and demo routes.
 *
 * Security, Pricing & Isolation invariants:
 * - ZERO `"use client"`, ZERO React imports, ZERO network/storage calls.
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`,
 *   `../../convex/*`, `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`,
 *   `@/lib/pro-gate`, `@/lib/sent-receipt`, or `@/lib/resend-transition`.
 * - Pricing labels in descriptions derive strictly from `getPricingTier()`
 *   in `lib/pricing-tiers.ts` (zero static dollar literals).
 * - Every `path`, `anchorId`, `href`, and `markdownActionLabel` is verified
 *   1:1 against the mounted page & component source in `acquisition.test.js`.
 * @module lib/interactive-tools-catalog
 */

import { getPricingTier } from "@/lib/pricing-tiers";

export const INTERACTIVE_TOOLS_HUB_ANCHOR_ID = "interactive-tools" as const;

export interface InteractiveMarkdownTool {
  readonly id: string;
  readonly indexLabel: string;
  readonly category: string;
  readonly title: string;
  readonly summary: string;
  readonly path: string;
  readonly anchorId: string;
  readonly href: string;
  readonly markdownActionLabel: string;
}

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");

function freezeTool(tool: InteractiveMarkdownTool): InteractiveMarkdownTool {
  return Object.freeze(tool);
}

export const INTERACTIVE_MARKDOWN_TOOLS: readonly InteractiveMarkdownTool[] =
  Object.freeze([
    freezeTool({
      id: "cost-estimator",
      indexLabel: "01",
      category: "Pricing",
      title: "Unlimited-Mailbox Cost & Plan Estimator",
      summary: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}/mo), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}/domain/mo) across domains and mailboxes.`,
      path: "/pricing",
      anchorId: "estimator",
      href: "/pricing#estimator",
      markdownActionLabel: "Copy estimate (.md)",
    }),
    freezeTool({
      id: "dns-checklist",
      indexLabel: "02",
      category: "Onboarding",
      title: "Custom-Domain DNS Pre-Flight Checklist",
      summary:
        "Walk through MX, SPF, DKIM, DMARC, and Resend cutover checks for Pro, Free BYO, or MIT self-hosted setups.",
      path: "/demo",
      anchorId: "dns-checklist",
      href: "/demo#dns-checklist",
      markdownActionLabel: "Copy Markdown checklist",
    }),
    freezeTool({
      id: "mail-config-playground",
      indexLabel: "03",
      category: "Config-as-Code",
      title: "Interactive mail.config.ts Playground & Validator",
      summary:
        "Configure boxes, routes, spam thresholds, and attachment policies with live Zod validation and route trace probes.",
      path: "/docs",
      anchorId: "playground",
      href: "/docs#playground",
      markdownActionLabel: "Copy Markdown spec",
    }),
    freezeTool({
      id: "dns-formatter",
      indexLabel: "04",
      category: "DNS",
      title: "255-Char DKIM & BIND Zone Formatter",
      summary:
        "Generate Cloudflare, Route 53, Namecheap, and Vercel DNS records with RFC 1035 255-char split DKIM formatting.",
      path: "/docs/dns",
      anchorId: "formatter",
      href: "/docs/dns#formatter",
      markdownActionLabel: "Copy Markdown spec",
    }),
    freezeTool({
      id: "spam-routing-simulator",
      indexLabel: "05",
      category: "Routing",
      title: "Spam, Routing & Pro Rules Simulator",
      summary:
        "Trace OpenRouter spam thresholds, allowlist/blocklist precedence, shared-box routing, and Pro inbox rules.",
      path: "/docs/spam-and-routing",
      anchorId: "simulator",
      href: "/docs/spam-and-routing#simulator",
      markdownActionLabel: "Copy Markdown trace",
    }),
    freezeTool({
      id: "deliverability-simulator",
      indexLabel: "06",
      category: "Deliverability",
      title: "Outbound Deliverability & HMAC Retry Simulator",
      summary:
        "Simulate Resend custom-domain sync, fallback sender promotion, bounce suppressions, and 23-hour HMAC retries.",
      path: "/docs/deliverability",
      anchorId: "outbound-deliverability-simulator",
      href: "/docs/deliverability#outbound-deliverability-simulator",
      markdownActionLabel: "Copy Markdown trace",
    }),
    freezeTool({
      id: "security-inspector",
      indexLabel: "07",
      category: "Security",
      title: "Security Architecture & Webhook Inspector",
      summary:
        "Audit fail-closed Svix HMAC-SHA256 webhooks, AES-256-GCM RSA-2048 DKIM custody, Clerk RBAC, and attachment guards.",
      path: "/docs/security",
      anchorId: "security-architecture-inspector",
      href: "/docs/security#security-architecture-inspector",
      markdownActionLabel: "Copy Markdown brief",
    }),
    freezeTool({
      id: "self-hosting-planner",
      indexLabel: "08",
      category: "Self-Hosting",
      title: "Self-Hosting Readiness & Managed-Pro TCO Planner",
      summary: `Compare MIT self-hosting against ${PRO_TIER.name} (${PRO_TIER.price}/mo) with .env.example-safe readiness checklists.`,
      path: "/docs/self-hosting",
      anchorId: "self-hosting-readiness-planner",
      href: "/docs/self-hosting#self-hosting-readiness-planner",
      markdownActionLabel: "Copy Markdown",
    }),
    freezeTool({
      id: "api-reference-builder",
      indexLabel: "09",
      category: "API",
      title: "API & Webhook Reference cURL/JSON/Markdown Builder",
      summary:
        "Build verified cURL, JSON, and Markdown specs across all 10 Next.js API routes and 3 Convex HTTP actions.",
      path: "/docs/api",
      anchorId: "api-webhook-reference-builder",
      href: "/docs/api#api-webhook-reference-builder",
      markdownActionLabel: "Copy Markdown",
    }),
    freezeTool({
      id: "cli-command-builder",
      indexLabel: "10",
      category: "CLI",
      title: "CLI Command & Runbook Builder",
      summary:
        "Generate @hustlemail/cli DNS automation commands, config:validate checks, and copy-ready operator runbooks.",
      path: "/docs/cli",
      anchorId: "cli-command-builder",
      href: "/docs/cli#cli-command-builder",
      markdownActionLabel: "Copy Markdown",
    }),
  ]);
