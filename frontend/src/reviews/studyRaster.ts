// Offline inspection only. Draw the indexed triangles with a CPU depth buffer
// so Playwright workers and phones without WebGL get the same camera framing.
import type { V3 } from "../worldBuilder/document/layoutDocument.ts";

export type Face = [V3, V3, V3, number];

const unit = (x: number, y: number, z: number): V3 => {
  const d = Math.hypot(x, y, z);
  return [x / d, y / d, z / d];
};

export function drawStudy(image: ImageData, depth: Float32Array, faces: Face[], eye: V3, look: V3, fov: number) {
  const { data, width, height } = image;
  const f = width / (2 * Math.tan(Math.PI * fov / 360));
  const [fx, fy, fz] = unit(look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]);
  const [rx, , rz] = unit(-fz, 0, fx);
  const horizon = height / 2 + f * fy / Math.hypot(fx, fz);
  depth.fill(0);
  for (let y = 0, i = 0; y < height; y++) {
    const a = Math.min(1, Math.max(0, (horizon - y) / (f * .47)));
    const red = 244 - 158 * a, green = 232 - 66 * a, blue = 210 + 11 * a;
    for (let x = 0; x < width; x++) {
      data[i++] = red;
      data[i++] = green;
      data[i++] = blue;
      data[i++] = 255;
    }
  }

  function view([x, y, z]: V3): V3 {
    x -= eye[0]; y -= eye[1]; z -= eye[2];
    const across = x * rx + z * rz;
    const flat = x * rz - z * rx;
    return [across, flat * fy - y * Math.hypot(fx, fz), x * fx + y * fy + z * fz];
  }

  const near = .4;
  function cut(a: V3, b: V3): V3 {
    const s = (near - a[2]) / (b[2] - a[2]);
    return [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1]), near];
  }
  function project([x, y, z]: V3): V3 {
    return [width / 2 + f * x / z, height / 2 + f * y / z, 1 / z];
  }

  // Scanline interpolation uses reciprocal depth. Clip only to the near
  // plane in view space. Pixel bounds clip the other four sides.
  function triangle(a: V3, b: V3, c: V3, color: number) {
    if (b[1] < a[1]) [a, b] = [b, a];
    if (c[1] < b[1]) [b, c] = [c, b];
    if (b[1] < a[1]) [a, b] = [b, a];
    const r = color >> 16, g = (color >> 8) & 255, blue = color & 255;
    const end = Math.min(height, Math.ceil(c[1]));
    for (let y = Math.max(0, Math.ceil(a[1])); y < end; y++) {
      const lo = y < b[1] ? a : b, hi = y < b[1] ? b : c;
      const u = (y - a[1]) / (c[1] - a[1]), v = (y - lo[1]) / (hi[1] - lo[1]);
      const x1 = a[0] + u * (c[0] - a[0]), x2 = lo[0] + v * (hi[0] - lo[0]);
      const left = Math.max(0, Math.ceil(Math.min(x1, x2)));
      const right = Math.min(width, Math.ceil(Math.max(x1, x2)));
      if (left >= right) continue;
      const d1 = a[2] + u * (c[2] - a[2]), d2 = lo[2] + v * (hi[2] - lo[2]);
      const step = (d2 - d1) / (x2 - x1);
      let d = d1 + step * (left - x1);
      for (let x = left, i = y * width + left; x < right; x++, i++, d += step) {
        if (d <= depth[i]) continue;
        depth[i] = d;
        const haze = Math.max(0, 1 / (1 + d * 370) - .04);
        data[4*i] = r + (241 - r) * haze;
        data[4*i+1] = g + (230 - g) * haze;
        data[4*i+2] = blue + (209 - blue) * haze;
      }
    }
  }

  for (const [p, q, s, color] of faces) {
    const a = view(p), b = view(q), c = view(s);
    if (Math.max(a[2], b[2], c[2]) < near) continue;
    if (Math.min(a[2], b[2], c[2]) >= near) {
      triangle(project(a), project(b), project(c), color);
      continue;
    }
    const clipped: V3[] = [];
    let last = c;
    for (const next of [a, b, c]) {
      if ((last[2] < near) !== (next[2] < near)) clipped.push(project(cut(last, next)));
      if (next[2] >= near) clipped.push(project(next));
      last = next;
    }
    for (let i = 2; i < clipped.length; i++) triangle(clipped[0], clipped[i-1], clipped[i], color);
  }
}
