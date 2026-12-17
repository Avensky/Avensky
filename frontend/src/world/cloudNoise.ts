import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from "three";

// Subdivide a repeating grid and add progressively finer detail. The banks,
// their lit edges and rain shafts all sample this one 64 KiB height field.
export function cloudNoise() {
  const size = 256;
  let grid = new Float32Array(4);
  let seed = 8191, weight = 1, total = 0;
  for (let n = 4; n <= size; n *= 2) {
    const next = new Float32Array(n * n);
    const width = n / 2;
    for (let y = 0; y < n; y++) {
      const a = (y >> 1) * width, b = (((y + 1) >> 1) % width) * width;
      for (let x = 0; x < n; x++) {
        const left = x >> 1, right = ((x + 1) >> 1) % width;
        const mean = (grid[a + left] + grid[a + right] + grid[b + left] + grid[b + right]) * .25;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        next[y * n + x] = mean + weight * (seed / 4294967296);
      }
    }
    grid = next;
    total += weight;
    weight *= .64;
  }
  const texels = new Uint8Array(grid.length);
  for (let i = 0; i < grid.length; i++) texels[i] = Math.round(255 * grid[i] / total);
  const texture = new DataTexture(texels, size, size, RedFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
