/**
 * Landing page component for hustlemail marketing site.
 * Features animated terminal demos, pricing cards, and growth stages.
 * @module components/marketing/landing-page
 */

"use client";

import {
  MotionConfig,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import {
  Github,
  Zap,
  Shield,
  Bot,
  DollarSign,
  Terminal,
  Check,
  ArrowRight,
  Mail,
  Sparkles,
  Building2,
  Rocket,
  Users,
  Server,
  Key,
  GitBranch,
  Code2,
  Twitter,
} from "lucide-react";
import { useRef, useEffect, useState } from "react";
import { MailboxEstimator } from "@/components/marketing/mailbox-estimator";
import {
  FREE_SIGNUP_HREF,
  GITHUB_REPO_URL,
  OUTBOUND_DELIVERY_NOTE_FULL,
  PRICING_TIERS,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");

/**
 * Terminal animation steps for the hero section demo.
 * Shows the Day 1 founder workflow of setting up hustlemail.
 */
const HERO_TERMINAL_STEPS = [
  { command: "npx create-next-app t3-chat-web", delay: 10 },
  { output: "✓ Created t3-chat-web", delay: 600 },
  { command: "cd t3-chat-web", delay: 800 },
  { command: "npx hustlemail create t3.chat", delay: 200 },
  { output: "✓ mail.config.ts created", delay: 500 },
  {
    config: `export const mail = {
  domain: "t3.chat",
  boxes: ["support", "theo", "noreply"],
  routes: {
    support: ["theo"],
    noreply: ["bounce"],
  },
  auth: { provider: "convex" },
};`,
    delay: 1000,
  },
  { output: "✓ DNS records configured", delay: 400 },
  { output: "✓ DKIM keys generated", delay: 400 },
  { command: "git push", delay: 120 },
  { output: "✓ Deployed to mail.t3.chat", delay: 500 },
  { final: `🚀 theo@t3.chat works. Cost: ${FREE_TIER.price}`, delay: 15000 },
];

/**
 * Hydration-safe wrapper around `useReducedMotion()`.
 * Returns `false` during SSR and the initial client hydration render so server
 * and client HTML match byte-for-byte (preventing React hydration error #418
 * under `prefers-reduced-motion: reduce`), then reflects the user's preference
 * immediately after mount.
 */
function useHydratedReducedMotion(): boolean {
  const prefersReducedMotion = useReducedMotion();
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  return hydrated && Boolean(prefersReducedMotion);
}

/**
 * Animated terminal component for the hero section.
 * Displays a typing animation showing the hustlemail setup workflow.
 * @returns The animated terminal React element.
 */
function AnimatedTerminal() {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = useHydratedReducedMotion();
  const [currentStep, setCurrentStep] = useState(0);
  const [showCursor, setShowCursor] = useState(true);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const interval = setInterval(() => {
      setShowCursor((prev) => !prev);
    }, 530);
    return () => clearInterval(interval);
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (prefersReducedMotion) return;
    if (currentStep < HERO_TERMINAL_STEPS.length - 1) {
      const timer = setTimeout(() => {
        setCurrentStep((prev) => prev + 1);
      }, HERO_TERMINAL_STEPS[currentStep].delay);
      return () => clearTimeout(timer);
    } else {
      const timer = setTimeout(() => {
        setCurrentStep(0);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [currentStep, prefersReducedMotion]);

  const activeStep = reduceMotion
    ? HERO_TERMINAL_STEPS.length - 1
    : currentStep;

  return (
    <div className="w-full max-w-lg">
      <div className="rounded-xl overflow-hidden border border-zinc-500 bg-black/60 backdrop-blur-xl shadow-2xl">
        <div className="flex items-center gap-2 px-3 py-2 bg-white/5 border-b border-zinc-500">
          <div className="flex gap-1.5" aria-hidden="true">
            <div className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
            <div className="w-2.5 h-2.5 rounded-full bg-yellow-500/80" />
            <div className="w-2.5 h-2.5 rounded-full bg-green-500/80" />
          </div>
          <span className="text-xs text-zinc-400 ml-2 font-mono">
            ~/projects
          </span>
        </div>
        <div className="p-3 font-mono text-xs min-h-[380px]">
          {HERO_TERMINAL_STEPS.slice(0, activeStep + 1).map((step, index) => (
            <motion.div
              key={index}
              initial={reduceMotion ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.2 }}
              className="mb-1"
            >
              {step.command && (
                <div className="flex items-center gap-2">
                  <span className="text-green-400" aria-hidden="true">❯</span>
                  <span className="text-zinc-100">{step.command}</span>
                  {!reduceMotion && index === activeStep && showCursor && (
                    <span className="w-2 h-4 bg-white/80 animate-pulse" aria-hidden="true" />
                  )}
                </div>
              )}
              {step.output && (
                <div className="text-zinc-400 pl-4">{step.output}</div>
              )}
              {step.config && (
                <div className="mt-1 mb-1 rounded-lg border border-accent-400/70 bg-accent-950/20 p-2">
                  <div className="text-[10px] text-accent-400 mb-1">
                    mail.config.ts
                  </div>
                  <pre className="text-zinc-300 text-[10px] whitespace-pre-wrap leading-tight">
                    {step.config}
                  </pre>
                </div>
              )}
              {step.final && (
                <div className="text-accent-400 font-semibold mt-2 flex items-center gap-2">
                  {step.final}
                </div>
              )}
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Day 1 MVP terminal animation steps. */
const DAY1_STEPS = [
  { command: "npx create-next-app t3-chat-web", delay: 10 },
  { output: "✓ Created t3-chat-web", delay: 600 },
  { command: "cd t3-chat-web", delay: 800 },
  { command: "npx hustlemail create t3.chat", delay: 2000 },
  { output: "✓ mail.config.ts created", delay: 500 },
  {
    config: `export const mail = {
  domain: "t3.chat",
  boxes: ["support", "theo", "noreply"],
  routes: {
    support: ["theo"],
    noreply: ["bounce"],
  },
  auth: { provider: "convex" },
};`,
    delay: 1000,
  },
  { command: "git push", delay: 1500 },
  { output: "✓ Deployed to mail.t3.chat", delay: 500 },
  { final: `🚀 theo@t3.chat works. Cost: ${FREE_TIER.price}`, delay: 10000 },
];

/** Seed round terminal animation steps showing SSO integration. */
const SEED_STEPS = [
  { output: "# Seed round closed — time for real SSO", delay: 0 },
  { command: "# Update mail.config.ts auth provider", delay: 100 },
  {
    config: `export const mail = {
  domain: "t3.chat",
  boxes: ["support", "theo", "mark", "noreply"],
  routes: {
    support: ["theo", "mark"],
    noreply: ["bounce"],
  },
  auth: { provider: "workos" }, // or clerk, auth0
};`,
    delay: 150,
  },
  { command: "git push", delay: 120 },
  { output: "✓ SSO enabled, same mail infrastructure", delay: 50 },
  { final: "🔐 Team signs in with Google/Okta. Config unchanged.", delay: 100 },
];

/** Scale stage terminal animation steps showing 50+ employee config. */
const SCALE_STEPS = [
  { output: "# 50+ employees — scale the config", delay: 0 },
  {
    config: `export const mail = {
  domain: "t3.chat",
  boxes: [
    "support", "theo", "mark", "phase",
    "sales", "susan", "sarah", "laura",
    "noreply", "catch-all",
  ],
  routes: {
    support: ["susan", "sarah", "laura"],
    sales: ["theo", "mark"],
    "catch-all": ["theo", "phase"],
    noreply: ["bounce"],
  },
  auth: { provider: "workos" },
};`,
    delay: 200,
  },
  { command: "git push", delay: 120 },
  { output: "✓ 10 boxes, 4 routes, zero config drift", delay: 50 },
  { final: "📈 New hire? Add to routes, push. Done.", delay: 100 },
];

/**
 * Animated terminal for growth stage demonstrations.
 * @param steps - Array of terminal steps to animate through.
 * @returns The animated terminal component.
 */
function AnimatedGrowthTerminal({ steps }: { steps: typeof DAY1_STEPS }) {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = useHydratedReducedMotion();
  const [currentStep, setCurrentStep] = useState(0);
  const [showCursor, setShowCursor] = useState(true);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const interval = setInterval(() => {
      setShowCursor((prev) => !prev);
    }, 530);
    return () => clearInterval(interval);
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (prefersReducedMotion) return;
    if (currentStep < steps.length - 1) {
      const timer = setTimeout(() => {
        setCurrentStep((prev) => prev + 1);
      }, steps[currentStep].delay);
      return () => clearTimeout(timer);
    } else {
      const timer = setTimeout(() => {
        setCurrentStep(0);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [currentStep, steps, prefersReducedMotion]);

  const activeStep = reduceMotion ? steps.length - 1 : currentStep;

  return (
    <div className="w-full max-w-2xl mx-auto min-w-0">
      <div className="rounded-xl overflow-hidden border border-zinc-500 bg-black/60 backdrop-blur-xl shadow-2xl">
        <div className="flex items-center gap-2 px-4 py-3 bg-white/5 border-b border-zinc-500">
          <div className="flex gap-1.5" aria-hidden="true">
            <div className="w-3 h-3 rounded-full bg-red-500/80" />
            <div className="w-3 h-3 rounded-full bg-yellow-500/80" />
            <div className="w-3 h-3 rounded-full bg-green-500/80" />
          </div>
          <span className="text-xs text-zinc-400 ml-2 font-mono">
            ~/t3-chat-web
          </span>
        </div>
        <div
          role="region"
          aria-label="Growth stage mail.config.ts terminal"
          tabIndex={0}
          className="p-4 font-mono text-sm min-h-[480px] overflow-x-auto min-w-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400"
        >
          {steps.slice(0, activeStep + 1).map((step, index) => (
            <motion.div
              key={index}
              initial={reduceMotion ? false : { opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.2 }}
              className="mb-2"
            >
              {step.command && (
                <div className="flex items-center gap-2">
                  <span className="text-green-400" aria-hidden="true">❯</span>
                  <span className="text-zinc-100">{step.command}</span>
                  {!reduceMotion && index === activeStep && showCursor && (
                    <span className="w-2 h-4 bg-white/80 animate-pulse" aria-hidden="true" />
                  )}
                </div>
              )}
              {step.output && (
                <div className="text-zinc-400 pl-4">{step.output}</div>
              )}
              {step.config && (
                <div className="mt-2 mb-2 rounded-lg border border-accent-400/70 bg-accent-950/20 p-3">
                  <div className="text-xs text-accent-400 mb-2">
                    mail.config.ts
                  </div>
                  <pre className="text-zinc-300 text-xs whitespace-pre-wrap">
                    {step.config}
                  </pre>
                </div>
              )}
              {step.final && (
                <div className="text-accent-400 font-semibold mt-3 flex items-center gap-2">
                  {step.final}
                </div>
              )}
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Renders the mail config terminal for a specific growth stage.
 * @param stage - The growth stage to display (mvp, seed, or scale).
 * @returns The appropriate terminal component for the stage.
 */
function MailConfigBlock({ stage }: { stage: "mvp" | "seed" | "scale" }) {
  if (stage === "mvp") return <AnimatedGrowthTerminal steps={DAY1_STEPS} />;
  if (stage === "seed") return <AnimatedGrowthTerminal steps={SEED_STEPS} />;
  return <AnimatedGrowthTerminal steps={SCALE_STEPS} />;
}

/**
 * Feature card component for displaying product features.
 * @param icon - Lucide icon component to display.
 * @param title - Feature title.
 * @param description - Feature description text.
 * @param delay - Animation delay in seconds.
 * @returns The feature card element.
 */
function FeatureCard({
  icon: Icon,
  title,
  description,
  delay = 0,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay }}
      className="p-6 rounded-2xl border border-zinc-500 bg-white/[0.02]"
    >
      <div className="w-12 h-12 rounded-xl bg-accent-500/10 flex items-center justify-center mb-4">
        <Icon className="w-6 h-6 text-accent-400" aria-hidden="true" />
      </div>
      <h3 className="text-lg font-semibold text-white mb-2">{title}</h3>
      <p className="text-zinc-400 text-sm leading-relaxed">{description}</p>
    </motion.div>
  );
}

/**
 * Pricing card component for displaying plan options.
 * @param name - Plan name.
 * @param price - Price string (e.g., "$8").
 * @param period - Billing period text.
 * @param description - Short plan description.
 * @param features - Array of feature strings.
 * @param highlighted - Whether this plan is highlighted (most popular).
 * @param delay - Animation delay in seconds.
 * @param cta - Call-to-action button text.
 * @returns The pricing card element.
 */
function PricingCard({
  name,
  price,
  period,
  description,
  features,
  highlighted = false,
  delay = 0,
  cta = "Get Started",
  href = FREE_SIGNUP_HREF,
  external = false,
}: {
  name: string;
  price: string;
  period: string;
  description: string;
  features: readonly string[];
  highlighted?: boolean;
  delay?: number;
  cta?: string;
  href?: string;
  external?: boolean;
}) {
  const isHttpExternal = external && /^https?:\/\//i.test(href);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.5, delay }}
      className={`relative p-8 rounded-2xl flex flex-col ${
        highlighted
          ? "border-2 border-accent-400/70 bg-accent-950/20"
          : "border border-zinc-500 bg-white/[0.02]"
      }`}
    >
      {highlighted && (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-accent-600 rounded-full text-xs font-medium text-white whitespace-nowrap">
          Most Popular
        </div>
      )}
      <div className="mb-6">
        <h3 className="text-xl font-semibold text-white mb-1">{name}</h3>
        <p className="text-zinc-400 text-sm">{description}</p>
      </div>
      <div className="mb-6">
        <span className="text-4xl font-bold text-white">{price}</span>
        <span className="text-zinc-400 ml-2">{period}</span>
      </div>
      <ul className="space-y-3 mb-8 flex-1">
        {features.map((feature, index) => (
          <li key={index} className="flex items-start gap-3 text-sm">
            <Check
              className="w-5 h-5 text-accent-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="text-zinc-300">{feature}</span>
          </li>
        ))}
      </ul>
      <a
        href={href}
        aria-label={`${cta} — ${name} plan${isHttpExternal ? " (opens in a new tab)" : ""}`}
        {...(isHttpExternal
          ? { target: "_blank", rel: "noopener noreferrer" }
          : {})}
        className={`inline-flex items-center justify-center w-full min-h-[48px] py-3 px-4 rounded-xl font-medium transition-all text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
          highlighted
            ? "bg-accent-600 text-white hover:bg-accent-700"
            : "bg-white/5 text-white hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70"
        }`}
      >
        {cta}
      </a>
    </motion.div>
  );
}

/**
 * Growth stage tab button for switching between demo stages.
 * @param stage - The stage identifier.
 * @param active - Whether this tab is currently active.
 * @param onClick - Click handler.
 * @param label - Button label text.
 * @returns The tab button element.
 */
function GrowthStage({
  stage,
  active,
  onClick,
  label,
}: {
  stage: string;
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      data-stage={stage}
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg border text-sm font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
        active
          ? "border-accent-400 bg-accent-600 text-white"
          : "border-zinc-500 bg-white/5 text-zinc-200 hover:bg-white/10 hover:border-accent-400/70 hover:text-white"
      }`}
    >
      {label}
    </button>
  );
}

/**
 * Main landing page component.
 * Renders the full marketing page with hero, features, pricing, and CTA sections.
 * @returns The complete landing page.
 */
export default function LandingPage() {
  const heroRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = useHydratedReducedMotion();
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroOpacity = useTransform(scrollYProgress, [0, 1], [1, 0]);
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 100]);

  const [growthStage, setGrowthStage] = useState<"mvp" | "seed" | "scale">(
    "mvp",
  );

  // Mouse tracking for hero background gradient (disabled under prefers-reduced-motion)
  const [mousePos, setMousePos] = useState({ x: 0, y: 50 });
  const handleHeroMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setMousePos({ x, y });
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:inline-flex focus:items-center focus:min-h-[44px] focus:rounded-lg focus:bg-accent-600 focus:px-4 focus:py-2 focus:text-white focus:outline-2 focus:outline-offset-2 focus:outline-accent-400"
      >
        Skip to main content
      </a>

      {/* NAVIGATION */}
      <header className="fixed top-0 left-0 right-0 z-50 border-b border-zinc-500 bg-black/75 backdrop-blur-xl">
        <nav aria-label="Primary" className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="py-2.5 flex items-center justify-between gap-2">
            <a
              href="/"
              className="inline-flex items-center gap-2 min-h-[44px] min-w-[44px] rounded-lg shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-600 to-purple-600 flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4 text-white" aria-hidden="true" />
              </div>
              <span className="text-lg sm:text-xl font-bold text-white whitespace-nowrap">
                HustleMail
              </span>
            </a>
            <div className="hidden md:flex items-center md:gap-3 lg:gap-6">
              <a
                href="#how-it-works"
                className="hidden lg:inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                How It Works
              </a>
              <a
                href="/docs"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Docs
              </a>
              <a
                href="/pricing"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Pricing
              </a>
              <a
                href="/compare"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Compare
              </a>
              <a
                href="/use-cases"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Use Cases
              </a>
              <a
                href="/demo"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Demo
              </a>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <a
                href="/sign-in"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2.5 rounded-lg text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Sign In
              </a>
              <a
                href={FREE_SIGNUP_HREF}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3 sm:px-4 bg-accent-600 hover:bg-accent-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Start Free
              </a>
            </div>
          </div>

          <div className="md:hidden border-t border-zinc-500 flex flex-wrap items-center justify-between gap-1 py-1">
            <a
              href="/docs"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-xs sm:text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Docs
            </a>
            <a
              href="/pricing"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-xs sm:text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Pricing
            </a>
            <a
              href="/compare"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-xs sm:text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Compare
            </a>
            <a
              href="/use-cases"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-xs sm:text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Use Cases
            </a>
            <a
              href="/demo"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 rounded-lg text-xs sm:text-sm text-zinc-300 hover:text-white transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Demo
            </a>
          </div>
        </nav>
      </header>

      <main id="main-content">
      {/* HERO SECTION - fits above fold at 720p */}
      <section
        ref={heroRef}
        onMouseMove={handleHeroMouseMove}
        className="relative overflow-hidden min-h-dvh flex items-center pt-36 pb-8 md:pt-24 lg:pb-12"
      >
        <motion.div
          aria-hidden="true"
          className="absolute w-full h-full inset-0 -z-1 overflow-hidden text-[6em] opacity-20 mask-no-repeat translate-x-20 translate-y-20 blur-[3px] pointer-events-none"
          style={{
            maskImage: `radial-gradient(circle at ${mousePos.x}% ${mousePos.y}%, white 12%, transparent 70%)`,
            WebkitMaskImage: `radial-gradient(circle at ${mousePos.x}% ${mousePos.y}%, white 12%, transparent 70%)`,
          }}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 0.2, y: 0 }}
          transition={{ duration: 0.5 }}
          viewport={{ once: true }}
        >
          <code>
            <pre className="font-mono font-weight-[100] font-100">
              {`
export const mail = {
  domain: "t3.chat",
  boxes: ["support", "theo", "noreply"],
  routes: {
    support: ["theo"],
    noreply: ["bounce"],
  },
  auth: { provider: "convex" },
};
`}
            </pre>
          </code>
        </motion.div>
        <motion.div
          style={reduceMotion ? undefined : { opacity: heroOpacity, y: heroY }}
          className="w-full max-w-7xl mx-auto px-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8 lg:gap-12">
            {/* Left: Title, value prop, CTA */}
            <div className="lg:w-1/2 text-center lg:text-left">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-500/10 border border-accent-400/70 text-accent-400 text-sm mb-4"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                Infrastructure for founders
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.1 }}
                className="text-3xl md:text-4xl lg:text-5xl font-bold text-white leading-[1.1] mb-4"
              >
                Add email to your app like you add a database.{" "}
                <span className="bg-gradient-to-r from-accent-400 to-purple-400 bg-clip-text text-transparent">
                  Code first, config second, done.
                </span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.2 }}
                className="text-lg text-zinc-400 max-w-xl mb-3 leading-relaxed"
              >
                Your{" "}
                <code className="text-accent-400 bg-accent-500/10 px-1.5 py-0.5 rounded">
                  mail.config.ts
                </code>{" "}
                lives in your repo, deploys with your app, grows with your
                company.
              </motion.p>

              <motion.p
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.25 }}
                className="text-base text-zinc-400"
              >
                From MVP to IPO, your mail.config.ts grows with you.
              </motion.p>
            </div>

            {/* Right: Terminal demo + CTAs */}
            <div className="lg:w-1/2">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.3 }}
                className="flex justify-center lg:justify-end"
              >
                <AnimatedTerminal />
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.4 }}
                className="flex flex-col sm:flex-row gap-3 justify-center lg:justify-end mt-4"
              >
                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 bg-white/5 hover:bg-white/10 text-white font-semibold rounded-xl border border-zinc-500 hover:border-accent-400/70 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  <Github className="w-5 h-5" aria-hidden="true" />
                  View Source
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <a
                  href={PRO_SIGNUP_HREF}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 bg-white/5 hover:bg-white/10 text-white font-semibold rounded-xl border border-accent-400/70 hover:border-accent-400 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {PRO_TIER.name} ({PRO_TIER.price}/mo)
                </a>
                <a
                  href={FREE_SIGNUP_HREF}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 bg-accent-600 hover:bg-accent-700 text-white font-semibold rounded-xl transition-all group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Start Free Forever
                  <ArrowRight
                    className="w-5 h-5 group-hover:translate-x-1 transition-transform"
                    aria-hidden="true"
                  />
                </a>
              </motion.div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="py-32 relative">
        <div className="max-w-7xl mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-16"
          >
            <h2 className="text-4xl md:text-5xl font-bold text-white mb-4">
              Day 1 founder workflow
            </h2>
            <p className="text-xl text-zinc-400 max-w-2xl mx-auto">
              You have an idea. You want it to feel real. Real companies have
              company email. You shouldn&apos;t pay $600/year for 5 mailboxes
              while figuring out if it works.
            </p>
          </motion.div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <FeatureCard
              icon={Terminal}
              title="One command setup"
              description="npx hustlemail create t3.chat — creates mail.config.ts, configures DNS, generates DKIM keys. You're done."
              delay={0}
            />
            <FeatureCard
              icon={GitBranch}
              title="Lives in your repo"
              description="mail.config.ts is version controlled, reviewed in PRs, deploys with git push. No more wrestling with dashboards."
              delay={0.05}
            />
            <FeatureCard
              icon={DollarSign}
              title="Free forever (BYO keys)"
              description={`Bring your own Resend, Convex, and OpenRouter keys at ${FREE_TIER.price}/mo — or upgrade to ${PRO_TIER.price}/mo ${PRO_TIER.name} when you want managed infrastructure.`}
              delay={0.1}
            />
            <FeatureCard
              icon={Users}
              title="Unlimited mailboxes"
              description="support@, founders@, investors@, noreply@ — create as many as you need. No per-seat pricing."
              delay={0.15}
            />
            <FeatureCard
              icon={Shield}
              title="Real infrastructure"
              description="DKIM signing, SPF records, spam filtering. Your emails land in inboxes, not spam folders."
              delay={0.2}
            />
            <FeatureCard
              icon={Zap}
              title="Auth is orthogonal"
              description="Start with mock users, swap in WorkOS/Clerk/Okta when you close your seed round. Config doesn't change."
              delay={0.25}
            />
          </div>
        </div>
      </section>

      {/* GROWS WITH YOU */}
      <section
        id="grows-with-you"
        className="py-32 relative overflow-hidden min-h-dvh flex flex-col items-center justify-center"
      >
        <motion.div
          aria-hidden="true"
          className="absolute w-full h-full inset-0 -z-1 overflow-hidden text-[8em] opacity-30 mask-[radial-gradient(circle_at_left_center,white_12%,transparent_70%)] mask-no-repeat -translate-x-20 blur-[4px] pointer-events-none"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 0.3, y: 0 }}
          transition={{ duration: 0.5 }}
          viewport={{ once: true }}
        >
          <code>
            <pre className="font-mono font-weight-[100]">
              {`
export const mail = {
  domain: "t3.chat",
  boxes: ["support", "theo", "noreply"],
  routes: {
    support: ["theo"],
    noreply: ["bounce"],
  },
  auth: { provider: "convex" },
};
`}
            </pre>
          </code>
        </motion.div>
        <div className="max-w-5xl mx-auto px-6 w-full min-w-0">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-12"
          >
            <h2 className="text-4xl md:text-5xl font-bold text-white mb-4">
              From MVP to IPO
            </h2>
            <p className="text-xl text-zinc-400 max-w-2xl mx-auto">
              Your mail.config.ts grows with you. Same file, same patterns, from
              2 founders to 500 employees.
            </p>
          </motion.div>

          {/* Stage selector */}
          <motion.div
            role="group"
            aria-label="Growth stages"
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="flex flex-wrap justify-center gap-2 mb-8"
          >
            <GrowthStage
              stage="mvp"
              active={growthStage === "mvp"}
              onClick={() => setGrowthStage("mvp")}
              label="Day 1 — MVP"
            />
            <GrowthStage
              stage="seed"
              active={growthStage === "seed"}
              onClick={() => setGrowthStage("seed")}
              label="Seed Round"
            />
            <GrowthStage
              stage="scale"
              active={growthStage === "scale"}
              onClick={() => setGrowthStage("scale")}
              label="50+ Employees"
            />
          </motion.div>

          {/* Config display */}
          <motion.div
            key={growthStage}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <MailConfigBlock stage={growthStage} />
          </motion.div>

          <motion.p
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            className="text-center text-zinc-400 mt-8"
          >
            Update routes, push, done. With Okta/WorkOS connected, new hires
            auto-appear in your users table.
          </motion.p>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="py-32 relative">
        <div className="max-w-7xl mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center mb-16"
          >
            <h2 className="text-4xl md:text-5xl font-bold text-white mb-4">
              Simple, honest pricing
            </h2>
            <p className="text-xl text-zinc-400 max-w-2xl mx-auto">
              Pay per domain, not per user. Every tier gets unlimited mailboxes,
              routes, and rules.
            </p>
          </motion.div>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto">
            {PRICING_TIERS.map((tier, index) => (
              <PricingCard
                key={tier.id}
                name={tier.name}
                price={tier.price}
                period={tier.period}
                description={tier.description}
                features={tier.features}
                highlighted={tier.highlighted}
                cta={tier.cta}
                href={tier.href}
                external={tier.external}
                delay={index * 0.1}
              />
            ))}
          </div>

          <MailboxEstimator id="estimator" headingLevel="h3" sharePath="/" />

          {/* Outbound infrastructure disclaimer — resolves issue #31 */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="mt-8 max-w-3xl mx-auto"
          >
            <p className="text-center text-xs text-zinc-400 leading-relaxed px-4">
              † <strong className="text-zinc-200">Outbound delivery note:</strong>{" "}
              {OUTBOUND_DELIVERY_NOTE_FULL}
            </p>
          </motion.div>

          {/* BYO Keys Explainer */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="mt-10 max-w-3xl mx-auto"
          >
            <div className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-8">
              <div className="flex items-center gap-3 mb-4">
                <Key className="w-6 h-6 text-accent-400" aria-hidden="true" />
                <h3 className="text-lg font-semibold text-white">
                  What&apos;s &quot;Bring Your Own Keys&quot;?
                </h3>
              </div>
              <p className="text-zinc-400 mb-6">
                The {FREE_TIER.name} tier lets you own every dependency. You
                bring API keys from these providers (all have generous free
                tiers) and pay them directly. We charge nothing.
              </p>
              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
                    <Mail className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-white font-medium">Resend</div>
                    <div className="text-zinc-400">Outbound email sending</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
                    <Bot className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-white font-medium">OpenRouter</div>
                    <div className="text-zinc-400">AI spam filtering</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
                    <Server className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-white font-medium">Convex</div>
                    <div className="text-zinc-400">Real-time backend</div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
                    <Shield className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-white font-medium">Uploadthing</div>
                    <div className="text-zinc-400">Large file storage</div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-32 relative">
        <div className="max-w-4xl mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="relative p-12 md:p-16 rounded-3xl overflow-hidden text-center"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-br from-accent-600/20 via-purple-600/10 to-accent-800/20"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 border border-accent-400/70 rounded-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-40 -right-40 w-80 h-80 bg-accent-500/30 rounded-full blur-[100px]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-40 -left-40 w-80 h-80 bg-purple-500/20 rounded-full blur-[100px]"
            />

            <div className="relative">
              <h2 className="text-4xl md:text-5xl font-bold text-white mb-4">
                Email shouldn&apos;t be a business problem
              </h2>
              <p className="text-xl text-zinc-400 mb-8 max-w-2xl mx-auto">
                It should be a configuration problem. Add email to your app like
                you add a database. Code first, config second, done.
              </p>
              <a
                href={FREE_SIGNUP_HREF}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-8 py-4 bg-white text-black font-semibold rounded-xl hover:bg-zinc-100 transition-all group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Start Free Forever
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      {/* FOUNDER BIO */}
      <section className="py-16 relative">
        <div className="max-w-4xl mx-auto px-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="flex flex-col md:flex-row items-center gap-8 p-8 rounded-2xl border border-zinc-500 bg-white/[0.02]"
          >
            {/* Photo */}
            <div className="shrink-0">
              <img
                src="/michael.jpg"
                alt="Michael Hurley"
                className="w-32 h-32 rounded-2xl object-cover border border-zinc-500"
              />
            </div>

            {/* Bio */}
            <div className="text-center md:text-left">
              <h2 className="text-xl font-semibold text-white mb-2">
                Michael Hurley
              </h2>
              <p className="text-zinc-400 mb-4">
                Founder of HurleyUS, SWE and serial entrepreneur based in WNC.
                Principal at Hustle Launch.
              </p>
              <div className="flex flex-wrap items-center gap-3 justify-center md:justify-start">
                <a
                  href="https://x.com/michaelh_rley"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Michael Hurley on X (opens in a new tab)"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border border-zinc-500 bg-white/5 text-zinc-300 hover:text-white hover:bg-white/10 hover:border-accent-400/70 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  title="@michaelh_rley"
                >
                  <Twitter className="w-5 h-5" aria-hidden="true" />
                </a>
                <a
                  href="https://x.com/hustlelaunch"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Hustle Launch on X (opens in a new tab)"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border border-zinc-500 bg-white/5 text-zinc-300 hover:text-accent-400 hover:bg-white/10 hover:border-accent-400/70 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  title="@hustlelaunch"
                >
                  <Rocket className="w-5 h-5" aria-hidden="true" />
                </a>
                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="HustleMail on GitHub (opens in a new tab)"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border border-zinc-500 bg-white/5 text-zinc-300 hover:text-white hover:bg-white/10 hover:border-accent-400/70 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  title="Hustle-Launch/hustlemail"
                >
                  <Github className="w-5 h-5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </motion.div>
        </div>
      </section>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-zinc-500 py-12">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-600 to-purple-600 flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4 text-white" aria-hidden="true" />
              </div>
              <span className="text-xl font-bold text-white whitespace-nowrap">
                HustleMail
              </span>
            </div>
            <p className="text-sm text-zinc-400 shrink-0">
              © {new Date().getFullYear()} HustleMail. Infrastructure for
              founders.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <a
                href="/docs"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Docs
              </a>
              <a
                href="/docs/dns"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                DNS Guide
              </a>
              <a
                href="/docs/spam-and-routing"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Spam &amp; Routing
              </a>
              <a
                href="/docs/deliverability"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Deliverability
              </a>
              <a
                href="/docs/security"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Security
              </a>
              <a
                href="/docs/self-hosting"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Self-Hosting
              </a>
              <a
                href="/docs/api"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                API Docs
              </a>
              <a
                href="/docs/cli"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                CLI Docs
              </a>
              <a
                href="/pricing"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Pricing
              </a>
              <a
                href="/compare"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Compare
              </a>
              <a
                href="/use-cases"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Use Cases
              </a>
              <a
                href="/demo"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Demo
              </a>
              <a
                href="/privacy"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Privacy
              </a>
              <a
                href="/terms"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-lg text-sm text-zinc-400 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Terms
              </a>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="HustleMail source on GitHub (opens in a new tab)"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-zinc-400 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                <Github className="w-5 h-5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
    </MotionConfig>
  );
}
