/** Angles are radians. Longitude is positive east of Greenwich. */
export const region = { lon: -117.14 * Math.PI / 180, lat: 32.63 * Math.PI / 180 };
export const home = { lon: -2.36, lat: .39, zoom: 1 };
export type View = typeof home;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function move(view: View, x: number, y: number, factor = 1): View {
  return {
    lon: view.lon - x / view.zoom,
    lat: clamp(view.lat + y / view.zoom, -1.35, 1.35),
    zoom: clamp(view.zoom * factor, .82, 1.85),
  };
}

export function approach(view: View, t: number): View {
  const delta = region.lon - view.lon;
  const k = t * t * (3 - 2 * t);
  return {
    lon: view.lon + Math.atan2(Math.sin(delta), Math.cos(delta)) * k,
    lat: view.lat + (region.lat - view.lat) * k,
    zoom: view.zoom + (3.4 - view.zoom) * k * k,
  };
}

export function project(view: View) {
  const delta = region.lon - view.lon;
  const y = Math.sin(region.lat), z = Math.cos(region.lat) * Math.cos(delta);
  return {
    x: Math.cos(region.lat) * Math.sin(delta),
    y: y * Math.cos(view.lat) - z * Math.sin(view.lat),
    visible: y * Math.sin(view.lat) + z * Math.cos(view.lat) > .08,
  };
}
