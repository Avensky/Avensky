import frame from "../../worldBuilder/generation/binationalFrame.json" with { type: "json" };

// A planning marker only. Never copy a physical NAVD88 height into a game spawn.
export const loganSite = {
  id: "logan-home-05-site", mapId: "binational_practice", revision: 1,
  status: "provisional", playable: false, roadId: null, gameY: null,
  crs: "EPSG:6340", originEN: [484724.6151178514, 3619815.1366035114],
  east: 487716, north: 3618204, longitude: -117.13105847, latitude: 32.70150373,
  width: 41.4528, depth: 42.672, yawDegrees: 0,
  driveway: { offsetX: -11.073384, width: 8, length: 17 },
  survey: { tile: "487618", verticalDatum: "NAVD88", min: 31.93484, max: 32.45945 },
} as const;

export function sitePlan() {
  const { east, north, originEN, width, depth, driveway } = loganSite;
  const x = east - originEN[0], z = originEN[1] - north;
  const front = z + depth / 2, bay = x + driveway.offsetX;
  return {
    x, z,
    // X east, Z south. Bounds are metres in the incoming 1:1 frame only.
    lot: [x - width / 2, z - depth / 2, x + width / 2, front],
    approach: [bay - driveway.width / 2, front, bay + driveway.width / 2, front + driveway.length],
  };
}

// The previous BRZ test belongs only to the original, compressed installation.
export function legacyHomeFrame(f = frame) {
  return f.horizontalScale === 0.125 && f.verticalScale === 0.28 &&
    f.origin[0] === -117.163 && f.origin[1] === 32.716;
}

export function originalApproach(position: number[], size: number[], yaw: number) {
  const expected = [172.68596, 2.80619, 209.74506, 42.80551, .6, 9, -22.363085];
  const values = [...position, ...size, yaw];
  return position.length === 3 && size.length === 3 &&
    expected.every((value, i) => Math.abs(values[i] - value) < .001);
}
