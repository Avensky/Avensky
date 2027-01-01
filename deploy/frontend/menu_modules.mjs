// Read Vite output as source only. Never link, import or evaluate a prior build.
// A running page has already loaded the static imports of its module entry.
// A lazy menu can import them back, but it doesn't need to fetch them again.
import { readFileSync } from "node:fs";
import { SourceTextModule } from "node:vm";

const { modules, entries, roots, groups } = JSON.parse(readFileSync(0, "utf8"));
const edges = new Map();
function closure(start, loaded = new Set()) {
  const needed = new Set();
  const pending = [...start];
  while (pending.length) {
    const name = pending.pop();
    if (loaded.has(name) || needed.has(name)) continue;
    if (!Object.hasOwn(modules, name)) throw new Error("Missing original module");
    needed.add(name);
    if (!edges.has(name)) {
      const parsed = new SourceTextModule(modules[name]);
      const imports = parsed.dependencySpecifiers.map(specifier => {
        // Only the flat, hashed Vite output from this publication is eligible.
        if (specifier.startsWith("./")) return "assets/" + specifier.slice(2);
        if (specifier.startsWith("/assets/")) return specifier.slice(1);
        throw new Error("Unsupported staging import");
      });
      edges.set(name, imports);
    }
    for (const child of edges.get(name)) pending.push(child);
  }
  return needed;
}
const loaded = closure(entries);
const menus = [...new Set([...roots, ...closure(roots, loaded)])];
const result = { menus };
const mounted = new Set(loaded);
// GameUI is lazy. Once the player can see the garage, its static imports
// are resident too. Keep its own graph separately for tabs still starting.
for (const key of ["startup", "actions", "workshop", "driving"]) {
  try {
    const group = [...new Set([...groups[key], ...closure(groups[key], mounted)])];
    result[key] = group;
    if (key === "startup") for (const name of group) mounted.add(name);
  } catch {
    // An incomplete optional route must not defeat the other menus.
  }
}
process.stdout.write(JSON.stringify(result));
