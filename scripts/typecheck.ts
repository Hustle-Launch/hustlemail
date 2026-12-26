import { existsSync } from "node:fs";
import { resolve } from "node:path";

const repoRoot = resolve(import.meta.dir, "..");
const tsgoBin = resolve(repoRoot, "node_modules/.bin/tsgo");
const tscBin = resolve(repoRoot, "node_modules/.bin/tsc");
const compilerBin = existsSync(tsgoBin) ? tsgoBin : tscBin;

const projects = [
  { name: "apps/web", tsconfig: "apps/web/tsconfig.json" },
  { name: "convex", tsconfig: "convex/tsconfig.json" },
  { name: "packages/config", tsconfig: "packages/config/tsconfig.json" },
  { name: "packages/cli", tsconfig: "packages/cli/tsconfig.json" },
] as const;

const startedAt = performance.now();

const results = await Promise.all(
  projects.map(async (project) => {
    const t0 = performance.now();
    const proc = Bun.spawn([compilerBin, "-p", project.tsconfig, "--noEmit"], {
      cwd: repoRoot,
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return {
      ...project,
      exitCode,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      durationMs: performance.now() - t0,
    };
  })
);

let failed = false;
for (const result of results) {
  const status = result.exitCode === 0 ? "ok" : "FAIL";
  console.log(
    `[typecheck] ${result.name}: ${status} (${(result.durationMs / 1000).toFixed(2)}s)`
  );
  if (result.exitCode !== 0) {
    failed = true;
    if (result.stdout) console.error(result.stdout);
    if (result.stderr) console.error(result.stderr);
  }
}

const totalSec = ((performance.now() - startedAt) / 1000).toFixed(2);
console.log(
  `[typecheck] ${failed ? "FAILED" : "PASSED"} (${projects.length} projects in ${totalSec}s via ${existsSync(tsgoBin) ? "tsgo" : "tsc"})`
);

if (failed) {
  process.exit(1);
}
