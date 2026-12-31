/**
 * Pure Server Component discovery hub surfacing all 10 pure-client, zero-PII
 * interactive Markdown-export tools across `/docs`, `/compare`, and `/use-cases`.
 *
 * Security, Static & Accessibility invariants:
 * - Zero `"use client"`, zero network requests, zero storage, zero inputs.
 * - Zero `@clerk/*`, `convex/*`, `next/link`, or private runtime imports.
 * - Zero static dollar literals (pricing text derives from `lib/pricing-tiers.ts`).
 * - Plain same-origin `<a href={item.href}>` links, `>= 44px` tap targets,
 *   WCAG 1.4.11 `>= 3:1` interactive borders (`border-zinc-500`), WCAG AA text,
 *   `0px` horizontal overflow across 375x667 & 1280x800, and `0.0000` CLS.
 * @module components/marketing/interactive-tools-hub
 */

import { ArrowRight, FileCode2 } from "lucide-react";
import {
  INTERACTIVE_MARKDOWN_TOOLS,
  INTERACTIVE_TOOLS_HUB_ANCHOR_ID,
} from "@/lib/interactive-tools-catalog";

export interface InteractiveToolsHubProps {
  readonly headingId: string;
  readonly id?: string;
  readonly currentPath?: "/docs" | "/compare" | "/use-cases";
}

export function InteractiveToolsHub({
  headingId,
  id = INTERACTIVE_TOOLS_HUB_ANCHOR_ID,
  currentPath,
}: InteractiveToolsHubProps) {
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      data-testid="interactive-tools-hub"
      className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 sm:p-6 space-y-5 min-w-0 scroll-mt-32 md:scroll-mt-24"
    >
      <div className="space-y-1.5 min-w-0">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
          <FileCode2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          10/10 Pure-Client Zero-PII Tools
        </p>
        <h2
          id={headingId}
          className="text-xl sm:text-2xl font-bold text-white tracking-tight"
        >
          Interactive Markdown Tools &amp; Simulators
        </h2>
        <p className="text-sm text-zinc-300 leading-relaxed max-w-3xl">
          Test HustleMail&apos;s pricing, DNS splitting, routing, deliverability,
          security, self-hosting, API, and CLI workflows locally in your
          browser—every tool generates shareable deep-links and zero-PII
          Markdown specs without an account.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
        {INTERACTIVE_MARKDOWN_TOOLS.map((item) => {
          const isCurrentPage = currentPath === item.path;
          return (
            <a
              key={item.id}
              href={item.href}
              data-testid={`interactive-tool-card-${item.id}`}
              className="group min-h-[44px] rounded-xl border border-zinc-500 bg-zinc-950/85 hover:bg-white/[0.06] hover:border-accent-400/70 p-4 flex flex-col justify-between gap-3 transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/30 text-accent-200 max-w-full truncate">
                    <span className="font-mono tabular-nums">
                      {item.indexLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{item.category}</span>
                  </span>
                  <span className="font-mono text-xs text-zinc-300 truncate max-w-full">
                    {isCurrentPage ? "On this page" : item.path}
                  </span>
                </div>

                <h3 className="text-sm font-semibold text-white group-hover:text-accent-300 transition-colors leading-snug break-words">
                  {item.title}
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  {item.summary}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/10 min-w-0">
                <span className="font-mono text-xs font-medium text-accent-200 truncate min-w-0">
                  {item.markdownActionLabel}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-300 shrink-0">
                  {isCurrentPage ? "Jump up" : "Open tool"}
                  <ArrowRight
                    className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
            </a>
          );
        })}
      </div>
    </section>
  );
}
