import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { Plugin } from "vite";

function sha(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

// Only wrap the pinned React plugin's per-file Babel pass. Vite still resolves
// imports, substitutes release defines, bundles, minifies and emits every build.
export function cacheStagingReact(plugins: Plugin[], root: string, directory: string) {
  const hook = plugins.find(plugin => plugin.name === "vite:react-babel")?.transform;
  if (!hook || typeof hook !== "object" || typeof hook.handler !== "function") return;
  const transform = hook.handler;
  const source = resolve(root, "src") + sep;
  const version = sha(JSON.stringify([
    process.version, process.platform, process.arch, process.env.NODE_ENV, process.env.BABEL_ENV,
    ...["package-lock.json", "vite.config.ts", "scripts/staging-react-cache.mts"]
      .map(file => sha(readFileSync(join(root, file), "utf8"))),
  ]));
  try {
    mkdirSync(directory, { recursive: true });
  } catch {
    console.warn("React transform cache unavailable. Compiling all modules.");
    return;
  }

  let hits = 0, misses = 0, writesFailed = 0;
  hook.handler = async function (code, id, options) {
    if (options?.ssr || !id.startsWith(source) || !/^[^?\0]+\.tsx?$/.test(id)) {
      return transform.call(this, code, id, options);
    }
    // Replace the previous revision of this module rather than accumulating
    // entries for every edit. A malformed or stale record is a normal miss.
    const file = join(directory, sha(id) + ".json");
    const key = sha(version + sha(id) + code);
    try {
      const entry = JSON.parse(readFileSync(file, "utf8"));
      if (entry.key === key && typeof entry.result?.code === "string" &&
          entry.digest === sha(key + JSON.stringify(entry.result))) {
        hits++;
        return entry.result;
      }
    } catch { /* missing or damaged cache */ }

    misses++;
    const result = await transform.call(this, code, id, options);
    if (result && typeof result === "object" && typeof result.code === "string") {
      try {
        const digest = sha(key + JSON.stringify(result));
        writeFileSync(file + ".tmp", JSON.stringify({ key, digest, result }));
        renameSync(file + ".tmp", file);
      } catch {
        writesFailed++;
      }
    }
    return result;
  };
  plugins.push({
    name: "staging-react-cache-stats",
    buildEnd() {
      console.log(`React transforms: ${hits} reused, ${misses} compiled, ${writesFailed} cache write failures`);
    },
  });
}
