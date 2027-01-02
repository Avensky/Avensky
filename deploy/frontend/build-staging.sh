#!/usr/bin/env bash
# Build a fresh staging snapshot. TypeScript and the smoke tests run on a
# separate checkout and must pass before the publisher can use this archive.
set -euo pipefail
(cd frontend && ./node_modules/.bin/vite build --mode staging)
test -s frontend/dist-staging/index.html
diff --recursive frontend/public/world-builder frontend/dist-staging/world-builder
test -z "$(find frontend/dist-staging -type f -iname '*.glb' -print -quit)"
test ! -e frontend/dist-staging/.asset-release
test ! -e frontend/dist-staging/audio/radio
mkdir snapshot
cp frontend/.asset-release/staging.json snapshot/asset-release.json
mv frontend/dist-staging snapshot/web
node --input-type=module -e '
  import { writeFileSync, readFileSync } from "node:fs";
  const release = JSON.parse(readFileSync("frontend/.asset-release/staging.json", "utf8"));
  const reviews = readFileSync("snapshot/web/reviews.html", "utf8");
  const index = readFileSync("snapshot/web/index.html", "utf8");
  const version = JSON.parse(readFileSync("snapshot/web/review-build.json", "utf8"));
  if (!process.env.GITHUB_SHA || version.commit !== process.env.GITHUB_SHA ||
      !index.includes("/reviews.html") || !reviews.includes("type=\"module\"")) {
    throw new Error("Road review entry or revision missing from the staging build");
  }
  console.log("Packaged staging reviews for " + version.commit);
  const pin = process.env.VITE_PRIVATE_REGIONAL_SURFACE_SHA256;
  if (pin && (!/^[0-9a-f]{64}$/.test(pin)
    || release.assets?.["/models/regional-surface/" + pin + ".bin"]?.sha256 !== pin)) {
    throw new Error("Selected private regional surface is missing from the staging asset release or has the wrong digest");
  }
  writeFileSync("snapshot/bundle.json", JSON.stringify({
    environment: "staging", commit: process.env.GITHUB_SHA,
    assetRelease: release.id,
    frontendAssets: "frontend-assets.json",
  }));'
