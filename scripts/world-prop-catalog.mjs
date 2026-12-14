#!/usr/bin/env node
import { parseArgs } from "node:util";
import { searchWorldProps, worldProp } from "../frontend/src/worldBuilder/props/worldPropCatalog.ts";

const {values, positionals} = parseArgs({allowPositionals: true, options: {
  id: {type: "string"}, family: {type: "string"}, help: {type: "boolean", short: "h"},
}});
if (values.help) {
  console.log("node scripts/world-prop-catalog.mjs [search words] [--family family-id] [--id piece-id]\n" +
    "Print a JSON catalog ordered by search match and asset evidence. With no arguments, list every World Builder piece.");
} else {
  const hits = values.id ? [worldProp(values.id)].filter(Boolean) : searchWorldProps(positionals.join(" "));
  const records = hits.filter(record => !values.family || record.family === values.family);
  console.log(JSON.stringify({schemaVersion: 1, count: records.length, records}, null, 2));
  if (values.id && !records.length) process.exitCode = 1;
}
