import cycle from "../../../avenlab-server/src/assets/weather-cycle.json" with { type: "json" };
import { smooth, weatherAt, weatherPeriod, weatherSchedule } from "./weather.ts";

type Point = { x: number; y: number; z: number };
type Noise = { data: ArrayLike<number> | null; width: number; height: number };

/** Sample only the sun ray through the sky's existing cloud tile. Scene depth
 * handles rocks, tunnels and leaves; these shader-only clouds write no depth.
 * Bilinear sampling can differ slightly at the GPU's mip-filtered edges. */
export function skySunTransmission(noise: Noise, seconds: number, eye: Point, sun: readonly number[], haze = 0, horizonBand = .065) {
  const pixels = noise.data;
  if (!pixels) return 0;
  const time = seconds % weatherSchedule, phase = time / weatherSchedule;
  const e = Math.max(0, sun[1]), { front } = cycle;
  const scale = weatherPeriod * front.speedMps;
  const drift = (x: number, z: number) => [
    (x * front.x + z * front.z - time * front.speedMps) / scale,
    (-x * front.z + z * front.x) / scale,
  ];
  const billows = (u: number, v: number) => {
    const x = (u - Math.floor(u)) * noise.width - .5;
    const y = (v - Math.floor(v)) * noise.height - .5;
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const texel = (a: number, b: number) => pixels[
      ((b + noise.height) % noise.height) * noise.width + (a + noise.width) % noise.width] / 255;
    const a = texel(ix, iy) * (1 - fx) + texel(ix + 1, iy) * fx;
    const b = texel(ix, iy + 1) * (1 - fx) + texel(ix + 1, iy + 1) * fx;
    return a * (1 - fy) + b * fy;
  };
  const project = (height: number, curve: number) => {
    const reach = height / Math.sqrt(e * e + curve);
    return [eye.x + sun[0] * reach, eye.z + sun[2] * reach];
  };
  const deck = project(Math.max(75, 265 - eye.y), .0225);
  const bankWeather = weatherAt(time, deck[0], deck[1]);
  const p = drift(deck[0], deck[1]);
  const high = project(Math.max(90, 445 - eye.y), .0324);
  const ice = drift(high[0], high[1]);
  ice[0] = ice[0] * 3 + .31 + 3 * phase; ice[1] = ice[1] * 7 + .42;
  const wisps = billows(ice[0], ice[1]);
  const bank = billows(p[0] * 6 + .13 * wisps, p[1] * 6 + .13 * wisps);
  const detail = billows(p[0] * 19 + .2 * bank, p[1] * 19 + .2 * bank);
  const density = bank * .65 + detail * .23 + wisps * .12 + bankWeather.cloud * .39 - .56;
  const cover = smooth(-.035, .115, density);
  const veil = smooth(.41, .68, wisps) * (.45 + billows(ice[0] * 2 + .15 * wisps, ice[1] * 4 + .15 * wisps));
  const low = project(Math.max(32, 108 - eye.y), .0144);
  const lowWeather = weatherAt(time, low[0], low[1]);
  const scud = drift(low[0], low[1]);
  scud[0] = scud[0] * 11 - 4 * phase; scud[1] = scud[1] * 6 + .12;
  let roll = billows(scud[0] + .09 * bank, scud[1] + .09 * bank);
  roll = .72 * roll + .28 * billows(scud[0] * 4 + .17 * roll, scud[1] * 4 + .17 * roll);
  const mass = roll + .32 * lowWeather.rain + .17 * lowWeather.cloud;
  const shelf = smooth(.18, .98, lowWeather.cloud) * smooth(.59, .81, mass);
  const transmission = (1 - cover) * (1 - shelf * .88) * (1 - veil * .57 * (1 - bankWeather.cloud));
  const visibility = smooth(0, horizonBand, e) * (1 - haze * haze * .87);
  return Math.max(0, Math.min(1, transmission * visibility));
}
