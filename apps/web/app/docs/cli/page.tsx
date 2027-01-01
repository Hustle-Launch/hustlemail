/**
 * Public static `/docs/cli` (CLI & `mail.config.ts` Command Reference Playbook
 * + Interactive Pure-Client Zero-PII Command & Runbook Builder) route.
 * Strictly `force-static` and outside Clerk middleware (`apps/web/proxy.ts`).
 *
 * Security, Accessibility & SEO invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, `@/lib/analytics`, or `@/lib/convex-api` runtime imports.
 * - Plain `<a href=...>` links everywhere (never `<Link>` to Clerk/private routes).
 * - Emits XSS-safe `WebPage` + `TechArticle` + 3-level `BreadcrumbList` + `FAQPage` JSON-LD
 *   with 1:1 parity against visible `#faq` cards.
 * - Exact 7-to-7 anchor pill parity (`#cli-command-builder`, `#lifecycle`, `#commands`,
 *   `#env-vars`, `#mail-config`, `#tiers`, `#faq`).
 * - Mobile stacked cards (`md:hidden`) + desktop keyboard-scrollable tables (`hidden md:block`,
 *   `role="region"`, `tabIndex={0}`, `[color-scheme:dark]`) with `bg-transparent p-0 break-all
 *   [overflow-wrap:anywhere]` on inline `<code>` for `0px` horizontal overflow at `375px` & `1280px`.
 * @module app/docs/cli/page
 */

import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  GitBranch,
  KeyRound,
  Layers,
  Terminal,
} from "lucide-react";
import { CliCommandBuilder } from "@/components/marketing/cli-command-builder";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { JsonLd } from "@/components/seo/json-ld";
import {
  CLI_CONFIG_SCHEMA_SUMMARY,
  CLI_DOCS_ANCHOR_LINKS,
  CLI_DOCS_BOTTOM_PRIMARY_CTAS,
  CLI_DOCS_BOTTOM_SECONDARY_LINKS,
  CLI_DOCS_BUILDER_ANCHOR_ID,
  CLI_DOCS_COMMAND_GROUPS,
  CLI_DOCS_FAQS,
  CLI_DOCS_HERO_CTAS,
  CLI_DOCS_PAGE_META,
  CLI_LIFECYCLE_STEPS,
  CLI_TRUTHFULNESS_NOTES,
  CLI_VALIDATE_COMMAND_SNIPPET,
  CLI_VERIFIED_ENV_VARS,
  CLI_WORKSPACE_INSTALL_SNIPPET,
  OUTBOUND_DELIVERY_NOTE_FULL,
  PRICING_TIERS,
  TOTAL_CLI_ENV_VARS,
  TOTAL_DOCUMENTED_CLI_COMMANDS,
  TOTAL_STUB_CLI_COMMANDS,
  TOTAL_WORKING_CLI_COMMANDS,
  buildCliRefTelemetryAttributes,
  type CliCommandGroupDoc,
  type CliCommandSpec,
} from "@/lib/cli-reference-playbook";
import { buildTechArticleJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import { getPricingTier } from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const SELF_HOSTED_TIER = getPricingTier("self-hosted");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: CLI_DOCS_PAGE_META.title,
  description: CLI_DOCS_PAGE_META.description,
  path: CLI_DOCS_PAGE_META.path,
  ...createRouteOgImages("docs/cli", CLI_DOCS_PAGE_META.alt),
});

const CLI_DOCS_BREADCRUMBS: readonly BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Docs", path: "/docs" },
  { name: "CLI Reference", path: "/docs/cli" },
];

function CommandReferenceCard({
  command,
}: {
  readonly command: CliCommandSpec;
}) {
  const statusBadgeClass =
    command.runtimeStatus === "working"
      ? "bg-emerald-950/60 border-emerald-400/70 text-emerald-200"
      : "bg-amber-950/60 border-amber-400/70 text-amber-200";

  return (
    <article
      id={`cmd-${command.id}`}
      className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 sm:p-5 space-y-4 min-w-0 scroll-mt-32 md:scroll-mt-24"
    >
      {/* Top Identity Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
        <h4 className="font-mono text-sm sm:text-base font-bold text-white break-all [overflow-wrap:anywhere]">
          {command.syntax}
        </h4>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${statusBadgeClass}`}
          >
            {command.statusBadge}
          </span>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200 whitespace-nowrap">
            {command.stageLabel}
          </span>
        </div>
      </div>

      <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
        {command.summary}
      </p>

      {/* Metadata Strip */}
      <div className="rounded-xl border border-zinc-500 bg-zinc-950/70 p-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs min-w-0">
        <div className="space-y-0.5 min-w-0">
          <p className="font-semibold uppercase tracking-wider text-zinc-400">
            Prerequisites
          </p>
          <p className="text-zinc-200 leading-relaxed break-words">
            {command.prerequisites}
          </p>
        </div>
        <div className="space-y-0.5 min-w-0">
          <p className="font-semibold uppercase tracking-wider text-zinc-400">
            Environment Variables
          </p>
          <p className="font-mono text-zinc-200 leading-relaxed break-all [overflow-wrap:anywhere]">
            {command.envVarsUsed.length > 0
              ? command.envVarsUsed.join(", ")
              : "None"}
          </p>
        </div>
        <div className="space-y-0.5 min-w-0">
          <p className="font-semibold uppercase tracking-wider text-zinc-400">
            Source Location
          </p>
          <p className="font-mono text-zinc-300 leading-relaxed break-all [overflow-wrap:anywhere]">
            {command.sourceLines}
          </p>
        </div>
      </div>

      {/* Arguments & Options */}
      {command.argsAndOptions.length > 0 && (
        <div className="space-y-2 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-300">
            Arguments &amp; Flags
          </p>

          <div className="md:hidden space-y-2 min-w-0">
            {command.argsAndOptions.map((opt) => (
              <div
                key={`${command.id}-opt-${opt.syntax}`}
                className="rounded-xl border border-zinc-500 bg-zinc-950/60 p-3 space-y-1 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                  <code className="font-mono text-xs font-bold text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {opt.syntax}
                  </code>
                  <span className="text-[11px] font-semibold text-zinc-300 whitespace-nowrap">
                    {opt.kind} · {opt.required ? "required" : "optional"}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-zinc-300 break-all [overflow-wrap:anywhere]">
                  Default: {opt.defaultValue}
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  {opt.rule}
                </p>
              </div>
            ))}
          </div>

          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label={`Arguments and flags for ${command.shortSyntax}`}
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-zinc-950/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-3 font-semibold w-[26%]">
                      Argument / Flag
                    </th>
                    <th scope="col" className="p-3 font-semibold w-[18%]">
                      Default
                    </th>
                    <th scope="col" className="p-3 font-semibold w-[56%]">
                      Verified Runtime Behavior
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {command.argsAndOptions.map((opt) => (
                    <tr key={`${command.id}-row-${opt.syntax}`}>
                      <th
                        scope="row"
                        className="p-3 font-mono font-bold text-accent-200 break-all [overflow-wrap:anywhere]"
                      >
                        {opt.syntax}
                        <span className="block font-sans font-normal text-[11px] text-zinc-400 mt-0.5">
                          {opt.kind} ({opt.required ? "required" : "optional"})
                        </span>
                      </th>
                      <td className="p-3 font-mono text-zinc-200 break-all [overflow-wrap:anywhere]">
                        {opt.defaultValue}
                      </td>
                      <td className="p-3 text-zinc-300 leading-relaxed">
                        {opt.rule}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Exit Codes & Guardrails */}
      <div className="grid lg:grid-cols-2 gap-4 min-w-0">
        <div className="space-y-2 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-300">
            Exit Codes
          </p>
          <ul className="space-y-1.5 min-w-0">
            {command.exitCodes.map((st) => (
              <li
                key={`${command.id}-exit-${st.code}`}
                className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed min-w-0"
              >
                <span className="inline-flex items-center justify-center min-w-[2.5rem] px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-500 font-mono font-bold text-zinc-100 tabular-nums shrink-0">
                  {st.code}
                </span>
                <span className="min-w-0 break-words">{st.meaning}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-300">
            Truthfulness &amp; Runtime Guardrails
          </p>
          <ul className="space-y-2 min-w-0">
            {command.guardrails.map((guard) => (
              <li
                key={guard}
                className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed min-w-0"
              >
                <CheckCircle2
                  className="w-4 h-4 text-accent-300 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words">{guard}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}

function CommandGroupBlock({ group }: { readonly group: CliCommandGroupDoc }) {
  return (
    <div className="space-y-4 min-w-0">
      <div className="space-y-1.5 min-w-0">
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
          {group.badge}
        </span>
        <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
          {group.title}
        </h3>
        <p className="text-xs sm:text-sm text-zinc-300 max-w-3xl leading-relaxed">
          {group.subtitle}
        </p>
      </div>

      <div className="space-y-4 min-w-0">
        {group.commands.map((cmd) => (
          <CommandReferenceCard key={cmd.id} command={cmd} />
        ))}
      </div>
    </div>
  );
}

export default function DocsCliPage() {
  const jsonLd = buildTechArticleJsonLd({
    headline: CLI_DOCS_PAGE_META.headline,
    description: CLI_DOCS_PAGE_META.description,
    path: CLI_DOCS_PAGE_META.path,
    imagePath: CLI_DOCS_PAGE_META.ogImagePath,
    breadcrumbs: CLI_DOCS_BREADCRUMBS,
    faqs: CLI_DOCS_FAQS,
    proficiencyLevel: "Beginner",
    dependencies:
      "@hustlemail/cli v0.1.0 (Commander 12, @clack/prompts), @hustlemail/config v0.1.0 (Zod 3), scripts/validate-mail-config.ts, Resend CLI, optional Cloudflare v4 DNS API",
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <PublicHeader activeSection="docs" />

      <main
        id="main-content"
        className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 space-y-12 min-w-0"
      >
        {/* Breadcrumb + Compact Hero (both primary CTAs finish cleanly above y=600 on 375x667) */}
        <div className="space-y-4 min-w-0">
          <nav aria-label="Breadcrumb" className="text-sm text-zinc-400">
            <ol className="flex flex-wrap items-center gap-1">
              <li>
                <a
                  href="/"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Home
                </a>
              </li>
              <li aria-hidden="true" className="text-zinc-400">
                <ChevronRight className="w-4 h-4" />
              </li>
              <li>
                <a
                  href="/docs"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Docs
                </a>
              </li>
              <li aria-hidden="true" className="text-zinc-400">
                <ChevronRight className="w-4 h-4" />
              </li>
              <li>
                <span
                  aria-current="page"
                  className="inline-flex items-center min-h-[44px] px-1 text-zinc-200 font-medium whitespace-nowrap"
                >
                  CLI Reference
                </span>
              </li>
            </ol>
          </nav>

          <header className="space-y-4 min-w-0">
            <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
              <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {TOTAL_DOCUMENTED_CLI_COMMANDS} Shipped Commands ·{" "}
              {TOTAL_CLI_ENV_VARS} Env Vars
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
              CLI Reference
            </h1>
            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-3xl">
              All {TOTAL_DOCUMENTED_CLI_COMMANDS} @hustlemail/cli commands,{" "}
              {TOTAL_CLI_ENV_VARS} env vars, and mail.config.ts validation—with
              truthful working vs stub status.
            </p>

            {/* Primary conversion CTAs (2 focused buttons above y=600 on 375x667) */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {CLI_DOCS_HERO_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...buildCliRefTelemetryAttributes({
                    event: "cli_ref_cta_clicked",
                    surface: "docs_cli_page",
                  })}
                  {...(cta.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className={`min-h-[48px] px-6 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    index === 0
                      ? "bg-accent-600 hover:bg-accent-700 text-white"
                      : "bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100"
                  }`}
                >
                  {cta.label}
                  {index === 0 && (
                    <ArrowRight
                      className="w-4 h-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </a>
              ))}
            </div>

            {/* 7-to-7 Quick-jump section pills (WCAG 1.4.11 border-zinc-500, >=44px targets) */}
            <nav
              aria-label="CLI reference playbook sections"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {CLI_DOCS_ANCHOR_LINKS.map((anchor) => (
                <a
                  key={anchor.href}
                  href={anchor.href}
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-full border border-zinc-500 hover:border-accent-400/70 bg-white/[0.04] hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {anchor.label}
                </a>
              ))}
            </nav>
          </header>
        </div>

        {/* Section 0: Pure-Client Zero-PII CLI Command & Runbook Builder (#cli-command-builder) */}
        <CliCommandBuilder
          id={CLI_DOCS_BUILDER_ANCHOR_ID}
          headingLevel="h2"
        />

        {/* Section 1: Workspace Install, Lifecycle & Codebase Truth (#lifecycle) */}
        <section
          id="lifecycle"
          aria-labelledby="lifecycle-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <GitBranch className="w-4 h-4 shrink-0" aria-hidden="true" />
              Workspace Package &amp; End-to-End Lifecycle
            </div>
            <h2
              id="lifecycle-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              From{" "}
              <code className="font-mono text-accent-300 bg-transparent p-0">
                setup
              </code>{" "}
              to{" "}
              <code className="font-mono text-accent-300 bg-transparent p-0">
                test
              </code>{" "}
              &amp; Shipped Code Truth
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                @hustlemail/cli
              </code>{" "}
              (v0.1.0) ships as a monorepo workspace package in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                packages/cli
              </code>{" "}
              with {TOTAL_WORKING_CLI_COMMANDS} working commands and{" "}
              {TOTAL_STUB_CLI_COMMANDS} local MVP placeholder stubs across 7
              top-level Commander entries.
            </p>
          </div>

          {/* Workspace invocation snippet */}
          <div className="rounded-2xl border border-accent-400/70 bg-zinc-900/70 p-4 sm:p-5 space-y-2.5 min-w-0">
            <h3 className="text-sm font-semibold text-accent-200">
              Build &amp; Run From the MIT Repository Workspace
            </h3>
            <div
              role="region"
              aria-label="Workspace CLI build and invocation commands"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-zinc-950 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
            >
              <pre className="m-0 text-xs font-mono text-zinc-200 leading-relaxed whitespace-pre">
                <code>{CLI_WORKSPACE_INSTALL_SNIPPET}</code>
              </pre>
            </div>
          </div>

          {/* 6-step Lifecycle Grid */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
            {CLI_LIFECYCLE_STEPS.map((step) => (
              <article
                key={step.order}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-accent-600/20 border border-accent-400/70 font-mono text-xs font-bold text-accent-200 shrink-0">
                    {step.order}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                      step.status === "Working"
                        ? "bg-emerald-950/60 border border-emerald-400/70 text-emerald-200"
                        : step.status === "Root Script"
                          ? "bg-accent-500/15 border border-accent-400/70 text-accent-200"
                          : "bg-amber-950/60 border border-amber-400/70 text-amber-200"
                    }`}
                  >
                    {step.status}
                  </span>
                </div>
                <h3 className="text-base font-bold text-white">{step.title}</h3>
                <p className="min-w-0">
                  <code className="font-mono text-xs text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {step.command}
                  </code>
                </p>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {step.summary}
                </p>
              </article>
            ))}
          </div>

          {/* Codebase Truthfulness & Security Hardening Notes */}
          <div className="grid md:grid-cols-2 gap-4 min-w-0">
            {CLI_TRUTHFULNESS_NOTES.map((row) => (
              <article
                key={row.item}
                className={`rounded-2xl border bg-zinc-900/70 p-5 space-y-2 min-w-0 ${
                  row.badge === "Hardened"
                    ? "border-emerald-400/70"
                    : "border-amber-400/70"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <h3 className="text-sm font-bold text-white break-words">
                    {row.item}
                  </h3>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border whitespace-nowrap ${
                      row.badge === "Hardened"
                        ? "bg-emerald-950/60 border-emerald-400/70 text-emerald-200"
                        : "bg-amber-950/60 border-amber-400/70 text-amber-200"
                    }`}
                  >
                    {row.badge}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {row.reality}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Section 2: Complete 8-Command Reference (#commands) */}
        <section
          id="commands"
          aria-labelledby="commands-heading"
          className="space-y-8 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
              1:1 Parity With packages/cli/src/index.ts
            </div>
            <h2
              id="commands-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              All {TOTAL_DOCUMENTED_CLI_COMMANDS} Shipped CLI Commands
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Every argument, option, default value, environment variable, and
              exit code below is verified directly against{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                packages/cli/src/index.ts
              </code>
              . Need HTTP webhook or Next.js route specs instead? Jump straight
              to the interactive API reference.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href="/docs/api#api-webhook-reference-builder"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                API &amp; Webhook Reference
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="space-y-10 min-w-0">
            {CLI_DOCS_COMMAND_GROUPS.map((group) => (
              <CommandGroupBlock key={group.stage} group={group} />
            ))}
          </div>
        </section>

        {/* Section 3: Verified CLI Environment Variables (#env-vars) */}
        <section
          id="env-vars"
          aria-labelledby="env-vars-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
              Verified CLI Environment Matrix
            </div>
            <h2
              id="env-vars-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              All {TOTAL_CLI_ENV_VARS} CLI Environment Variables (
              {CLI_VERIFIED_ENV_VARS.length} Primary +{" "}
              {TOTAL_CLI_ENV_VARS - CLI_VERIFIED_ENV_VARS.length} Aliases)
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                @hustlemail/cli
              </code>{" "}
              has no{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                dotenv
              </code>{" "}
              loader—export variables explicitly in your shell or CI runner. For
              Next.js and Convex server variables, inspect the Self-Hosting
              guide.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href="/docs/self-hosting#env-vars"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Self-Hosting Env Matrix
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {CLI_VERIFIED_ENV_VARS.map((row) => (
              <div
                key={row.name}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <code className="font-mono text-xs font-bold text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {row.name}
                  </code>
                  <span className="shrink-0 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                    {row.scopeLabel}
                  </span>
                </div>
                {row.aliases.length > 0 && (
                  <p className="text-xs text-zinc-300 min-w-0">
                    <strong className="text-white">Aliases:</strong>{" "}
                    <code className="font-mono text-zinc-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                      {row.aliases.join(", ")}
                    </code>
                  </p>
                )}
                <p className="text-xs text-zinc-300 min-w-0">
                  <strong className="text-white">Commands:</strong>{" "}
                  <code className="font-mono text-zinc-200 bg-transparent p-0">
                    {row.commands.join(", ")}
                  </code>
                </p>
                <p className="text-xs text-zinc-300 min-w-0">
                  <strong className="text-white">Safe Placeholder:</strong>{" "}
                  <code className="font-mono text-zinc-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {row.placeholder}
                  </code>
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  {row.notes}
                </p>
              </div>
            ))}
          </div>

          {/* Desktop Keyboard-Scrollable Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Verified @hustlemail/cli environment variables"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[26%]">
                      Variable &amp; Aliases
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[14%]">
                      Commands
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[20%]">
                      Safe Placeholder
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[40%]">
                      Verified Usage &amp; Caveats
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {CLI_VERIFIED_ENV_VARS.map((row) => (
                    <tr key={row.name}>
                      <th scope="row" className="p-4 font-mono text-xs text-left">
                        <span className="font-bold text-accent-200 break-all [overflow-wrap:anywhere]">
                          {row.name}
                        </span>
                        {row.aliases.length > 0 && (
                          <span className="block text-[11px] font-normal text-zinc-400 mt-1 break-all [overflow-wrap:anywhere]">
                            Aliases: {row.aliases.join(", ")}
                          </span>
                        )}
                      </th>
                      <td className="p-4 font-mono text-xs text-zinc-200">
                        {row.commands.join(", ")}
                        <span className="block font-sans text-[11px] text-zinc-400 mt-1">
                          {row.scopeLabel}
                        </span>
                      </td>
                      <td className="p-4 font-mono text-xs text-zinc-200 break-all [overflow-wrap:anywhere]">
                        {row.placeholder}
                      </td>
                      <td className="p-4 text-xs text-zinc-300 leading-relaxed">
                        {row.notes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Section 4: mail.config.ts Schema & bun run config:validate (#mail-config) */}
        <section
          id="mail-config"
          aria-labelledby="mail-config-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Code2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              @hustlemail/config Zod Schema &amp; Root Validator
            </div>
            <h2
              id="mail-config-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              <code className="font-mono text-accent-300 bg-transparent p-0">
                mail.config.ts
              </code>{" "}
              Fields &amp;{" "}
              <code className="font-mono text-accent-300 bg-transparent p-0">
                config:validate
              </code>
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                deploy
              </code>
              ,{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                status
              </code>
              , and{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                dns
              </code>{" "}
              statically parse{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                mail.config.ts
              </code>{" "}
              with zero arbitrary code execution and validate it through{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                parseMailConfig()
              </code>{" "}
              plus strict domain and mailbox checks before touching Cloudflare
              or Resend. Run{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                bun run config:validate
              </code>{" "}
              in CI to also emit a SHA-256 config digest.
            </p>
          </div>

          <div className="rounded-2xl border border-accent-400/70 bg-zinc-900/70 p-4 sm:p-5 space-y-2.5 min-w-0">
            <h3 className="text-sm font-semibold text-accent-200">
              Validate mail.config.ts &amp; Emit SHA-256 Digest
            </h3>
            <div
              role="region"
              aria-label="mail.config.ts root validation command and output"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-zinc-950 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
            >
              <pre className="m-0 text-xs font-mono text-zinc-200 leading-relaxed whitespace-pre">
                <code>{CLI_VALIDATE_COMMAND_SNIPPET}</code>
              </pre>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4 min-w-0">
            {CLI_CONFIG_SCHEMA_SUMMARY.map((item) => (
              <article
                key={item.field}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <h3 className="font-mono text-sm font-bold text-accent-200 break-all [overflow-wrap:anywhere]">
                    {item.field}
                  </h3>
                  <span className="shrink-0 px-2 py-0.5 rounded-md text-xs font-medium bg-white/5 border border-zinc-500 text-zinc-200">
                    {item.requirement}
                  </span>
                </div>
                <p className="min-w-0">
                  <code className="font-mono text-xs text-zinc-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {item.defaultOrShape}
                  </code>
                </p>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {item.cliInteraction}
                </p>
              </article>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/docs#playground"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Interactive mail.config.ts Playground
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="/docs/dns#formatter"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              255-Char DKIM &amp; BIND Formatter
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="/docs/self-hosting#self-hosting-readiness-planner"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Self-Hosting Readiness Planner
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </section>

        {/* Section 5: Managed Pro vs Self-Managed CLI Tiers (#tiers) */}
        <section
          id="tiers"
          aria-labelledby="tiers-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
              Skip Self-Managed Infra or Self-Host MIT
            </div>
            <h2
              id="tiers-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Managed {PRO_TIER.name} ({PRO_TIER.price}/mo) vs.{" "}
              {FREE_TIER.name} ({FREE_TIER.price} BYO) &amp;{" "}
              {SELF_HOSTED_TIER.name}
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Want custom-domain email and unlimited mailboxes without wiring
              Resend CLI, Cloudflare API tokens, or self-hosted Convex
              deployments? Launch on {PRO_TIER.name} for {PRO_TIER.price}
              {PRO_TIER.period}—or use the MIT CLI and config stack free
              forever.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 min-w-0">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.id}
                className={`rounded-2xl p-5 flex flex-col justify-between gap-5 min-w-0 ${
                  tier.highlighted
                    ? "border-2 border-accent-400/70 bg-accent-950/25"
                    : "border border-zinc-500 bg-white/[0.02]"
                }`}
              >
                <div className="space-y-3 min-w-0">
                  <div>
                    <h3 className="text-lg font-semibold text-white">
                      {tier.name}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {tier.description}
                    </p>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold text-white">
                      {tier.price}
                    </span>
                    <span className="text-xs text-zinc-300">{tier.period}</span>
                  </div>
                  <ul className="space-y-2">
                    {tier.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed"
                      >
                        <Check
                          className="w-4 h-4 text-accent-300 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <a
                  href={tier.href}
                  aria-label={
                    tier.external
                      ? `${tier.cta} — ${tier.name} plan (opens in a new tab)`
                      : tier.href.startsWith("mailto:")
                        ? `${tier.cta} — ${tier.name} plan — email HustleMail support`
                        : `${tier.cta} — ${tier.name} plan`
                  }
                  {...buildCliRefTelemetryAttributes({
                    event: "cli_ref_cta_clicked",
                    surface: "docs_cli_page",
                  })}
                  {...(tier.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className={`inline-flex items-center justify-center w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    tier.highlighted
                      ? "bg-accent-600 hover:bg-accent-700 text-white"
                      : "bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100"
                  }`}
                >
                  {tier.cta}
                </a>
              </div>
            ))}
          </div>

          <aside className="rounded-xl border border-zinc-500 bg-white/[0.02] p-4 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <strong className="text-white">† Outbound delivery note:</strong>{" "}
            {OUTBOUND_DELIVERY_NOTE_FULL}
          </aside>
        </section>

        {/* Section 6: Always-Visible Developer FAQ (#faq, 1:1 Parity With FAQPage JSON-LD) */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="space-y-5 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <h2
            id="faq-heading"
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            CLI &amp; mail.config.ts Developer FAQ
          </h2>
          <div className="space-y-4">
            {CLI_DOCS_FAQS.map((faq) => (
              <div
                key={faq.question}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2"
              >
                <h3 className="text-base font-semibold text-white">
                  {faq.question}
                </h3>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {faq.answer}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom Conversion Banner */}
        <section className="rounded-2xl border border-accent-400/70 bg-gradient-to-br from-accent-950/60 via-zinc-900 to-zinc-950 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h2 className="text-2xl font-bold text-white">
                Launch custom-domain email without self-managed infra
              </h2>
              <p className="text-sm sm:text-base text-zinc-300">
                Get {PRO_TIER.includedManagedDomains} managed domain with
                unlimited mailboxes, continuous DNS and Resend verification, and
                hosted Web Mail on {PRO_TIER.name} for {PRO_TIER.price}
                {PRO_TIER.period}—or start free forever ({FREE_TIER.price} BYO)
                with your own keys.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {CLI_DOCS_BOTTOM_PRIMARY_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...buildCliRefTelemetryAttributes({
                    event: "cli_ref_cta_clicked",
                    surface: "docs_cli_page",
                  })}
                  {...(cta.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className={`min-h-[48px] px-5 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    index === 0
                      ? "bg-accent-600 hover:bg-accent-700 text-white"
                      : "bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100"
                  }`}
                >
                  {cta.label}
                  {index === 0 && (
                    <ArrowRight
                      className="w-4 h-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </a>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-500 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
            {CLI_DOCS_BOTTOM_SECONDARY_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                aria-label={
                  link.external
                    ? `${link.label} (opens in a new tab)`
                    : link.href.startsWith("mailto:")
                      ? `${link.label} — email HustleMail support`
                      : undefined
                }
                {...(link.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className="inline-flex items-center min-h-[44px] min-w-[44px] rounded-md text-accent-300 hover:text-white underline underline-offset-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                {link.label}
              </a>
            ))}
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
