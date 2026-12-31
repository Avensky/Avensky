#!/usr/bin/env node
import { parseArgs } from "node:util";
import { appItem, appItemAvailability, auditAppItemCatalog, searchAppItems } from "../frontend/src/assets/appItemCatalog.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  id: { type: "string" }, context: { type: "string" }, kind: { type: "string" }, target: { type: "string" },
  check: { type: "boolean" }, help: { type: "boolean", short: "h" },
} });
for (const [key, allowed] of [["context", ["world-layout", "personal-garage"]], ["kind", ["object", "finish"]], ["target", ["wall", "floor", "ceiling"]]]) {
  if (values[key] && !allowed.includes(values[key])) throw Error("Invalid --" + key);
}
if (values.help) {
  console.log("node scripts/app-item-catalog.mjs [search words] [--id ID] [--context world-layout|personal-garage] [--kind object|finish] [--target wall|floor|ceiling] [--check]\n" +
    "List all registered world pieces, garage items and surface finishes with their existing save bindings, aliases and collision contracts. No model downloads. Available means a registered binding and its declared resources; visual, contact, multiplayer and physical-device acceptance remain separate.");
} else if (values.check) {
  const audit = auditAppItemCatalog();
  console.log(JSON.stringify(audit, null, 2));
  if (audit.issues.length) process.exitCode = 1;
} else {
  const records = values.id ? [appItem(values.id)].filter(Boolean) : searchAppItems(positionals.join(" "), values);
  const output = records.map(record => values.context ? { ...record, availability: appItemAvailability(record, values.context, { target: values.target }) } : record);
  console.log(JSON.stringify({ schemaVersion: 1, count: output.length, records: output }, null, 2));
  if (values.id && !records.length) process.exitCode = 1;
}
