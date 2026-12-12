#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { join, resolve } from "node:path";
import { layoutJSON } from "../src/worldBuilder/document/layoutDocument.ts";
import { shoppingMallReviewLayout, shoppingMallReviewRoute } from "../src/worldBuilder/generation/shoppingMallScene.ts";

const { values } = parseArgs({ options: {
  output: { type: "string" }, map: { type: "string", default: "road_precision" },
  origin: { type: "string", default: "0,0,0" }, yaw: { type: "string", default: "0" },
} });
if (!values.output) throw Error("Use --output DIRECTORY [--map road_precision] [--origin x,y,z] [--yaw degrees].");
const origin = values.origin.split(",").map(value => value.trim() ? Number(value) : NaN);
const yaw = values.yaw.trim() ? Number(values.yaw) : NaN;
if (origin.length !== 3 || !origin.every(Number.isFinite) || !Number.isFinite(yaw)) throw Error("Enter a finite origin and yaw.");
const layout = shoppingMallReviewLayout({ mapId: values.map, origin, yaw });
const route = shoppingMallReviewRoute(layout);
const output = resolve(values.output);
await mkdir(output, { recursive: true });
await writeFile(join(output, "shopping-mall.layout.json"), layoutJSON(layout));
await writeFile(join(output, "shopping-mall.review.json"), JSON.stringify(route, null, 2) + "\n");
console.log("Wrote an editable shopping mall layout and measured review itinerary to " + output);
