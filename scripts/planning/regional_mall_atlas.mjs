// Run with Node 24 from the repository root. The diagram uses the same
// bay orientations, parking count and walking grid as the editor.
import { writeFileSync } from "node:fs";
import { regionalCourts } from "../../frontend/src/worldBuilder/generation/regionalCourts.ts";
import { courtTemplate, parkingCount, frontParking } from "../../frontend/src/worldBuilder/generation/courtGeometry.ts";

const escapeText = s => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const label = (x, y, size, content, color = "#19363b", weight = 400) =>
  '<text x="' + x + '" y="' + y + '" font-size="' + size + '" fill="' + color +
    '" font-weight="' + weight + '">' + escapeText(content) + '</text>';
const rect = (x, y, w, h) => "M" + x + " " + y + "h" + w + "v" + h + "h-" + w + "Z";
const path = (d, fill) => d ? '<path fill="' + fill + '" d="' + d + '"/>' : "";
const move = (x, y) => '<g transform="translate(' + x + ' ' + y + ')">';
const ink = "#153538", light = "#f8f6f0", muted = "#496569", gold = "#eab053";
const colors = { food: "#c46039", shops: "#28706d", leisure: "#534982", lobby: "#576a76",
  garden: "#85b163", water: "#53b4c9", roof: "#c2d3d3", door: "#ffffff" };

function plate(site, i) {
  const { bays } = courtTemplate(site);
  const w = site.rows[0].length * 12, edge = site.rows.length * 12 - 6;
  const levels = site.upper.length + 1;
  const signature = bays.find(b => b.tenant === site.signature[1]);
  const unit = signature.level ? "L" + signature.level : "G";
  const fills = new Map();
  const paint = (key, d) => fills.set(key, (fills.get(key) ?? "") + d);
  let zones = "";
  zones += path(rect(0, -6, w, edge + 6) + rect(-5, edge, w + 10, 4), "#eadfcb");
  zones += path(rect(-5, edge + 4, w + 10, 14), "#4d6065");
  let stripe = "";
  const cinema = site.id === "sd-chula-vista-center";
  if (cinema) {
    zones += path(rect(-15, -56, 10, 140) + rect(w+5, -56, 10, 140) + rect(-5, -56, w+10, 40), "#4d6065");
    zones += path(rect(-5, -16, w+10, 2) + rect(-5, -14, 5, 4), "#dfcfac");
    for (const z of [-53, -39, -33, -19]) for (let n = 0; n <= 13; n++) for (const side of [-1, 1]) {
      stripe += "M" + (w / 2 + side * (3 + 3 * n)) + " " + (z - 3) + "v6";
    }
    for (let k = 0; k < 21; k++) paint("door", rect(w / 2 - 2, -55 + k * 1.85, 4, .85));
  }
  for (let n = 0; n <= frontParking(site) / 2; n++) for (const side of [-1, 1]) {
    stripe += "M" + (w / 2 + side * (3 + 3 * n)) + " " + (edge + 4) + "v6";
  }
  zones += '<path stroke="#ebeee8" stroke-width=".38" d="' + stripe + '"/>';
  for (let k = 0; k < 7; k++) paint("door", rect(w / 2 - 2, edge + 5 + k * 1.8, 4, .8));
  if (levels > 1) {
    zones += path(rect(-5, -10, 5, edge + 10), "#dfcfac");
    zones += path(rect(0, -10, w, 4), gold);
    if (site.parkingRamp) zones += path(rect(w, 10, 5, edge - 10), gold);
  }
  site.rows.forEach((row, r) => [...row].forEach((key, c) => {
    const x = c * 12, z = r * 12;
    if ("+:".includes(key)) paint("roof", rect(x, z - 6, 12, 12));
    if ("o:~".includes(key)) paint(key === "~" ? "water" : "garden", rect(x + 3, z - 2, 6, 4));
  }));
  let upper = "";
  for (let n = 1; n < levels; n++) {
    const z = (cinema ? -47 : -2) - 20 * n;
    upper += path(rect(0, z + 6, w, 3), "#dfcfac");
    upper += label(-10, z + 2, 5, "L" + n, muted, 700);
  }
  for (const bay of bays) {
    const x = w / 2 + bay.x, z = bay.level ? (cinema ? -47 : -2) - 20 * bay.level : bay.z;
    const key = "DF".includes(bay.key) ? "food" : "CG".includes(bay.key) ? "leisure" :
      bay.key === "L" ? "lobby" : "shops";
    paint(key, rect(x - 6 * bay.span + .3, z - 5.7, 12 * bay.span - .6, 11.4));
    const a = Math.round(Math.sin(bay.yaw * Math.PI / 180));
    const b = Math.round(Math.cos(bay.yaw * Math.PI / 180));
    paint("door", rect(x + 5 * a - (a ? 1 : 2), z + 5 * b - (b ? 1 : 2), a ? 2 : 4, b ? 2 : 4));
    if (bay === signature) upper += '<circle cx="' + x + '" cy="' + z + '" r="2.4" fill="' + gold + '" stroke="white" stroke-width=".5"/>';
  }
  const marks = [...fills].sort(([a], [b]) => Number(a === "door") - Number(b === "door"))
    .map(([key, d]) => path(d, colors[key])).join("");
  const top = levels === 1 ? -6 : (cinema ? -53 : -8) - 20 * (levels - 1);
  const scale = Math.min(3.8, 440 / (w + 20), 332 / (edge + 18 - top));
  const plan = '<g transform="translate(282 271) scale(' + scale.toFixed(4) +
    ') translate(' + (-w / 2) + ' ' + (-(top + edge + 18) / 2) + ')">' + zones + marks + upper + '</g>';
  return move(44 + (i % 2) * 566, 228 + 536 * Math.floor(i / 2)) +
    path(rect(0, 0, 546, 516), "#fffefa") + path(rect(0, 0, 546, 5), site.accent) +
    label(22, 36, 15, String(i + 1).padStart(2, "0") + "   /   " + site.title.toUpperCase(), site.accent, 700) +
    label(22, 73, 27, site.name, ink, 700) + plan +
    label(22, 467, 18, site.signature[1] + "  ·  " + unit + "   /   " + site.landmark + " court", ink, 700) +
    label(22, 495, 17, bays.length + " units    ·    " + levels + (levels === 1 ? " level" : " levels") +
      "    ·    " + parkingCount(site) + " surface bays", muted) + "</g>";
}

const height = 228 + Math.ceil(regionalCourts.length / 2) * 536 + 78;
const legend = [["shops", "Retail"], ["food", "Dining"], ["leisure", "Cinema / games"], ["lobby", "Lobby"],
  ["garden", "Planting"], ["water", "Water"], ["roof", "Shade"]];
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ' + height + '" width="1200" height="' + height +
    '" font-family="Arial, Helvetica, sans-serif" role="img" aria-labelledby="title">',
  '<title id="title">Avensky regional shopping centers · floor studies</title>',
  path(rect(0, 0, 1200, height), "#e8ede9"), path(rect(0, 0, 1200, 206), ink),
  label(44, 37, 16, "AVENSKY     /     SAN DIEGO   +   TIJUANA                                        WORLD BUILDER     /     DESIGN STUDIES", "#a8d8cd", 700),
  label(44, 94, 45, "Regional shopping centers", light, 700),
  label(44, 128, 19, "White gaps mark entries. Gold dots mark featured tenants. Gold paths are ramps. Upper floors sit above ground plans.", light),
  ...legend.map(([key, name], i) => {
    const x = [44, 174, 316, 536, 662, 808, 943][i];
    return path(rect(x, 162, 17, 17), colors[key]) + label(x + 27, 177, 17, name, light);
  }),
  ...regionalCourts.map(plate),
  label(44, height - 47, 18, "Original game layouts  /  Each standard bay spans 12 m. Diagram scales vary. Site placement and native routes remain open.", muted),
  "</svg>", "",
].join("\n");
writeFileSync("docs/world-builder/regional-mall-atlas.svg", svg);
