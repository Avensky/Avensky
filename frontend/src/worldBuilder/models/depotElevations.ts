import { CanvasTexture, Float32BufferAttribute, SRGBColorSpace, type BufferGeometry } from "three";
import type { DepotFrontage } from "../generation/depotFrontages";
import type { ModelAsset } from "./modelCatalog";

// One original elevation sheet per building. The structural mesh supplies the
// setbacks, balconies and roof silhouette even with the private GLB offline.
const tile = 256;

function drawElevation(ctx: CanvasRenderingContext2D, design: DepotFrontage, width: number,
    height: number, face: number) {
  const entrance = design.front === "+Z" ? 0 : 1;
  const street = face === entrance;
  const windows = street || design.returns === "all" ||
    (design.returns === "corner" && face === (entrance + 3) % 4);
  const bays = Math.max(2, Math.round(width / design.bay));
  const levels = Math.max(1, Math.round(height / 3.5));
  const bay = tile / bays, level = tile / levels;
  function panel(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  panel(0, 0, tile, tile, design.wall);
  // Fine horizontal joints across all four walls. Match their height at corners.
  const course = tile * .65 / height;
  for (let y = 0; y < tile; y += course) panel(0, y, tile, Math.min(.65, course * .08), "#786e61");
  for (let row = 0; row < levels; row++) {
    const ground = row === levels - 1, y = row * level;
    panel(0, y, tile, level * .055, design.trim);
    for (let col = 0; col < bays; col++) {
      const x = col * bay;
      if (!windows && !ground && (col % 3 !== 1 || row % 2)) continue;
      const service = !windows && ground;
      if (service && col !== Math.floor(bays / 2)) continue;
      const door = ground && (service || col === Math.floor(bays / 2));
      const inset = ground || design.returns === "all" ? .075 : .16;
      const left = x + inset * bay, top = y + level * (ground ? .22 : .17);
      const w = bay * (1 - 2 * inset), h = level * (door ? .78 : ground ? .65 : .61);
      panel(left - .6, top - .6, w + 1.2, h + 1.2, design.trim);
      panel(left, top, w, h, "#2c393b");
      const glazing = ctx.createLinearGradient(0, top, 0, top + h);
      glazing.addColorStop(0, design.glass);
      glazing.addColorStop(.52, (col + row) % 4 ? "#80999b" : "#b4afa0");
      glazing.addColorStop(.59, (col + row) % 4 ? "#698182" : "#8d9189");
      glazing.addColorStop(1, "#34484c");
      ctx.fillStyle = glazing;
      ctx.fillRect(left + .9, top + .9, Math.max(.5, w - 1.8), Math.max(.5, h - 1.8));
      panel(left + w / 2, top, Math.max(.7, bay * .035), h, "#465452");
      panel(left, top + h * .27, w, Math.max(.6, level * .03), design.trim);
      if (!ground) panel(left - .8, top + h, w + 1.6, level * .05, design.trim);
    }
    if (ground && street) {
      panel(0, y + level * .07, tile, level * .08, design.trim);
      panel(0, y + level * .15, tile, level * .04, "#635951");
    }
  }
  panel(0, 0, tile, Math.max(1, level * .075), design.trim);
}

const cache = new WeakMap<BufferGeometry, { geometry: BufferGeometry; map: CanvasTexture }>();
export function depotElevation(walls: BufferGeometry, asset: ModelAsset, design: DepotFrontage) {
  const cached = cache.get(walls);
  if (cached) return cached;
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = tile * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  for (let face = 0; face < 4; face++) {
    ctx.save();
    ctx.translate((face % 2) * tile, Math.floor(face / 2) * tile);
    ctx.beginPath();
    ctx.rect(0, 0, tile, tile);
    ctx.clip();
    drawElevation(ctx, design, asset.size[face % 2 ? 2 : 0], asset.size[1], face);
    ctx.restore();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const geometry = walls.index ? walls.toNonIndexed() : walls.clone();
  const pos = geometry.getAttribute("position"), uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 3) {
    const dx = pos.getX(i + 1) - pos.getX(i), dy = pos.getY(i + 1) - pos.getY(i), dz = pos.getZ(i + 1) - pos.getZ(i);
    const ex = pos.getX(i + 2) - pos.getX(i), ey = pos.getY(i + 2) - pos.getY(i), ez = pos.getZ(i + 2) - pos.getZ(i);
    const nx = (dy * ez - dz * ey) / asset.size[0], nz = (dx * ey - dy * ex) / asset.size[2];
    const face = Math.abs(nz) >= Math.abs(nx) ? (nz >= 0 ? 0 : 2) : (nx >= 0 ? 1 : 3);
    for (let k = i; k < i + 3; k++) {
      const along = [pos.getX(k), -pos.getZ(k), -pos.getX(k), pos.getZ(k)][face];
      uv[2 * k] = (face % 2 + .5 + along * .994) / 2;
      uv[2 * k + 1] = (1 - Math.floor(face / 2) + .003 + pos.getY(k) * .994) / 2;
    }
  }
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  const result = { geometry, map };
  cache.set(walls, result);
  return result;
}
