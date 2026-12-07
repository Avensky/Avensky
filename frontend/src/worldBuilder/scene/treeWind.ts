import { gust } from "../../world/landscapeWeather.ts";

type CanopyWeather = { windX: number; windZ: number; windMps: number; rain: number };
type MatrixArray = { [index: number]: number };

// A coherent, bounded crown displacement per metre of tree height. Wet leaves
// sag even in still air. A gust bends a rain-loaded crown farther downwind.
export function applyTreeWind(matrix: MatrixArray, offset: number, height: number, weather: CanopyWeather,
  motionSeconds: number, x: number, z: number, flexibility = 1) {
  const load = .0068 * flexibility * (1 + .22 * weather.rain) * gust(motionSeconds, x, z);
  const bend = Math.min(load, .18 / Math.max(.01, weather.windMps));
  const dx = weather.windX * bend, dz = weather.windZ * bend;
  matrix[offset+4] = height * dx;
  matrix[offset+5] = height * (Math.sqrt(Math.max(0, 1 - dx*dx - dz*dz)) - .029 * weather.rain * flexibility);
  matrix[offset+6] = height * dz;
}
