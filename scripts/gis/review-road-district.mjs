import { readFileSync } from "node:fs";
import { reviewRoadDistrict } from "../../frontend/src/worldBuilder/roads/districtRoadReview.ts";

const [file] = process.argv.slice(2);
if (!file) throw Error("Usage: node scripts/gis/review-road-district.mjs DISTRICT.json");
const { network, probe } = JSON.parse(readFileSync(file, "utf8"));
if (![network?.nodes, network?.links, network?.destinations].every(Array.isArray))
  throw Error("Expected authored district nodes, links and destinations. Raw survey data cannot be routed.");
const report = reviewRoadDistrict(network, probe);
console.log(JSON.stringify({ status: "design_review_only", ...report }, null, 2));
if (report.issues.length) process.exitCode = 1;
