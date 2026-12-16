/**
 * Offline only. From frontend with the catalog GLBs checked out through Git LFS,
 * install playwright-core locally (--no-save --package-lock=false). Run
 * CHROMIUM=/path/to/chromium node scripts/build-vehicle-portraits.mjs /tmp/portraits
 * Review the contact sheet before copying the WebPs into the game.
 */
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import sharp from "sharp";
import { build } from "vite";
import { stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
import catalog from "../public/models/vehicles/catalog.json" with { type: "json" };
import ids from "../src/game/heroes/fleetPortraits.json" with { type: "json" };

if (!process.argv[2] || !process.env.CHROMIUM) throw Error("Provide an output directory and CHROMIUM executable");
const output = resolve(process.argv[2]);
await mkdir(output, { recursive: true });
// Use the same encoder for cards and the atlas. Keep a release budget for both.
const webp = { quality: 76, alphaQuality: 56, effort: 6, smartSubsample: true };
const fleetModels = {
  "stage-supra-1998": "supra-1998", "stage-ah-64": "apache-ah64", "stage-ah-64-detailed": "military-helicopter-highpoly",
  "stage-rafale-m": "rafale", "stage-f-16": "f16", "stage-su47-berkut": "su47-berkut", "stage-tu222": "tu222",
  "stage-rescue-helicopter": "rescue-helicopter", "stage-uss-arizona": "arizona", "stage-uss-enterprise": "big-e",
  "stage-arleigh-burke": "burke", "stage-harbor-rib": "burke", "hornet-quadcopter": "hornet-quadcopter",
  "granad-ba1000t": "granad-ba1000t",
};
const heroes = Object.keys(catalog.assets).filter(id =>
  catalog.assets[id].group === "land" && id !== "supra-1998" || id === "hawaii-rescue" || id === "louisiana");
// Angle, elevation, exposure. The source models have different forward axes.
const angles = {
  "stage-southwest-737": [62,22,.71], "stage-rescue-helicopter": [85,23,1.21],
  "stage-f-16": [224,22,.82], "stage-rafale-m": [228,23,.84],
  "stage-uss-enterprise": [67,23,.54], "stage-arleigh-burke": [60,18,.74],
  "stage-su47-berkut": [57,24,.7], "stage-tu222": [54,24,.6],
  "stage-ah-64": [54,23,.78], "stage-ah-64-detailed": [66,13,1.2],
  "stage-harbor-rib": [54,31,.65], "granad-ba1000t": [40,28,.65], "hornet-quadcopter": [57,30,.64],
  "stage-supra-1998": [53,17,.73], "stage-nissan-gt-r-black-edition": [52,16,.71],
  "stage-marina-solo-wood-kayak": [60,31,.72], "stage-marina-tandem-wood-kayak": [58,33,.76],
  brz: [53,16,.84], mini: [53,16,.75], ae86: [53,16,.74], sierra: [53,16,1.04],
  camaro: [53,17,1.17], "hawaii-rescue": [63,18,.77], louisiana: [66,18,1.28],
};
const [{ output: [{ code }] }] = await build({ configFile: false, publicDir: false, logLevel: "error", build: {
  write: false, lib: { entry: "scripts/render-vehicle-portrait.mjs", name: "Studio", formats: ["iife"] },
} });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM,
  args: ["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"] });
try {
  const page = await browser.newPage();
  page.on("pageerror", error => console.error(error.message));
  const paths = new Set(Object.values(catalog.assets).map(asset => asset.model));
  await page.route("**/*", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Studio</title>" });
    if (paths.has(path) || /^\/draco\/draco_[\w.]+$/.test(path)) return route.fulfill({ path: resolve("public" + path) });
    return route.abort();
  });
  await page.goto("http://localhost/");
  await page.addScriptTag({ content: code });
  const tiles = [];
  let bytes = 0;
  for (const id of [...ids, ...heroes]) {
    const craft = stagingTestVehicles.find(item => item.id === id);
    const model = craft ? fleetModels[id] : id;
    const url = model && catalog.assets[model].model;
    const [angle, elevation, exposure] = angles[id] ?? (craft?.motion === "plane" || craft?.motion === "drone" ?
      [51, 29, 1] : craft?.motion === "boat" ? [62, 18, .73] : [53, 16, craft ? .72 : .89]);
    const data = await page.evaluate(args => window.Studio.portrait(args), { id, model, url, craft, angle, elevation, exposure });
    const image = sharp(Buffer.from(data, "base64")).trim({ threshold: 4 });
    const trimmed = await image.png().toBuffer({ resolveWithObject: true });
    if (trimmed.info.width < 60 || trimmed.info.height < 12) throw Error("Empty portrait for " + id);
    const height = craft ? 188 : 216;
    const input = await sharp(trimmed.data).resize(300, height-12, { fit: "contain", background: "#0000" })
      .extend({ top: 6, bottom: 6, left: 10, right: 10, background: "#0000" }).png().toBuffer();
    if (process.env.PORTRAIT_REVIEW) await sharp(trimmed.data).webp({ quality: 92 }).toFile(resolve(output, id + ".review.webp"));
    if (!craft) bytes += (await sharp(input).webp(webp).toFile(resolve(output, id + ".webp"))).size;
    const i = tiles.length;
    tiles.push({ input, left: i%6 * 320, top: Math.floor(i/6) * height });
    console.log(i, id, model ?? "illustration", trimmed.info.width, trimmed.info.height);
  }
  const sheet = (height, images, background) => sharp({ create: {width:1920, height, channels:4, background} }).composite(images);
  bytes += (await sheet(1504, tiles.slice(0, ids.length), "#0000").webp(webp).toFile(resolve(output, "fleetPortraits.webp"))).size;
  console.log("Total catalog WebP bytes", bytes);
  await sheet(1504 + Math.ceil(heroes.length/6)*216, tiles.map((tile,i) => i < ids.length ? tile :
    {...tile, top: 1504 + Math.floor((i-ids.length)/6)*216}), "#202d3b").png().toFile(resolve(output, "proof.png"));
} finally { await browser.close(); }
