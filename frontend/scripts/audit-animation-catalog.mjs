#!/usr/bin/env node
// Source-only inventory. No Vite server, asset fetch, renderer or mixer required.
// node scripts/audit-animation-catalog.mjs --format json|markdown
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Node 24 strips the project's erasable TypeScript; resolve offline source imports. */
export async function withAnimationSourceImports(load) {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith(".") && context.parentURL?.startsWith("file:") && !extname(specifier)) {
        const candidate = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(candidate)) return next(candidate.href, context);
      }
      return next(specifier, context);
    },
  });
  try { return await load(); }
  finally { hooks.deregister(); }
}

export async function loadAnimationCatalog() {
  return withAnimationSourceImports(async () => {
    const catalog = await import("../src/game/characters/animations/catalog/animationCatalog.ts");
    const audit = await import("../src/game/characters/animations/catalog/auditAnimationCatalog.ts");
    return { ...catalog, ...audit };
  });
}

export function readSourceRevision() {
  const cwd = fileURLToPath(new URL("../../", import.meta.url));
  try {
    const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    const status = execFileSync("git", ["status", "--porcelain", "--untracked-files=normal"], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { commit, workingTree: status.trim() ? "modified" : "clean" };
  } catch { return { commit: "unknown", workingTree: "unknown" }; }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--format" || !["json", "markdown"].includes(args[1]))) {
    console.error("Usage: node scripts/audit-animation-catalog.mjs [--format json|markdown]");
    process.exitCode = 2;
  } else {
    const { buildAnimationCatalog, auditAnimationCatalog, formatAnimationCatalogMarkdown } = await loadAnimationCatalog();
    const report = auditAnimationCatalog(buildAnimationCatalog(), readSourceRevision());
    console.log(args[1] === "markdown" ? formatAnimationCatalogMarkdown(report) : JSON.stringify(report, null, 2));
    if (!report.validation.passed) process.exitCode = 1;
  }
}
