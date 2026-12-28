import { resolve } from "node:path";

const repoRoot = resolve(import.meta.dir, "..");
const webRoot = resolve(repoRoot, "apps/web");

const rawArgs = process.argv.slice(2);
const webOnly = rawArgs.includes("--web-only");
const forwardedArgs = rawArgs.filter((arg) => arg !== "--web-only");

if (forwardedArgs.length > 0) {
  const proc = Bun.spawn(["bun", "test", ...forwardedArgs], {
    cwd: webOnly ? webRoot : repoRoot,
    stdout: "inherit",
    stderr: "inherit",
    stdin: "inherit",
  });
  process.exit(await proc.exited);
}

interface TestTarget {
  label: string;
  cwd: string;
  file: string;
}

const webTargets: TestTarget[] = [
  { label: "apps/web/acquisition.test.js", cwd: webRoot, file: "acquisition.test.js" },
  { label: "apps/web/billing.test.js", cwd: webRoot, file: "billing.test.js" },
  { label: "apps/web/domains.test.js", cwd: webRoot, file: "domains.test.js" },
  { label: "apps/web/mail.test.js", cwd: webRoot, file: "mail.test.js" },
  { label: "apps/web/proxy.test.js", cwd: webRoot, file: "proxy.test.js" },
];

const targets: TestTarget[] = webOnly
  ? webTargets
  : [
      ...webTargets,
      { label: "packages/cli/cli.test.js", cwd: repoRoot, file: "packages/cli/cli.test.js" },
      { label: "tests/convex.test.js", cwd: repoRoot, file: "tests/convex.test.js" },
    ];

const startedAt = performance.now();

// Run each test file in an isolated `bun test` process in parallel so:
// 1. CPU cores run all suites concurrently instead of sequentially.
// 2. Next.js global module state (e.g. next/og vs AppRouterContext) cannot leak across files.
const results = await Promise.all(
  targets.map(async (target) => {
    const t0 = performance.now();
    const proc = Bun.spawn(["bun", "test", target.file], {
      cwd: target.cwd,
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return {
      ...target,
      exitCode,
      stdout,
      stderr,
      durationMs: performance.now() - t0,
    };
  })
);

let failed = false;
for (const r of results) {
  const combined = `${r.stdout}\n${r.stderr}`;
  const summaryLine =
    combined
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.startsWith("Ran ")) ?? "";
  const status = r.exitCode === 0 ? "PASS" : "FAIL";
  console.log(
    `[test] ${status} ${r.label} (${(r.durationMs / 1000).toFixed(2)}s)${summaryLine ? ` — ${summaryLine}` : ""}`
  );
  if (r.exitCode !== 0) {
    failed = true;
    if (r.stdout.trim()) console.error(r.stdout.trim());
    if (r.stderr.trim()) console.error(r.stderr.trim());
  }
}

const totalSec = ((performance.now() - startedAt) / 1000).toFixed(2);
console.log(
  `[test] ${failed ? "FAILED" : "PASSED"} (${targets.length} files in parallel in ${totalSec}s)`
);

if (failed) {
  process.exit(1);
}
