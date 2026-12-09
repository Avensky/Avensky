import {
  Float32BufferAttribute, Mesh, Vector3, type Object3D,
} from "three";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { telemetryDisplay, type DisplayCapability } from "./brzDisplayMaterial";
import type { Point } from "../../navigation/roadNavigation";
import { instrumentBrightness } from "../../ui/Dashboard/dashboardModel";
import { racingGaugeReadings, type RacingGaugeHealth } from "./racingGauges";
import type { NativeConsoleNavigationView } from "./nativeConsoleNavigation";
import { sanitizeNativeMapRange, type NativeMapRange } from "./brzMapRange";

export type NativeConsoleTab = "nav" | "radio" | "car";
export type NativeConsoleOptions = {
  tab: NativeConsoleTab;
  brightness: number;
  highContrast?: boolean;
  combatAllowed: boolean;
  health?: RacingGaugeHealth;
  units?: "mph" | "kmh";
  navigation?: NativeConsoleNavigationView;
  /** Brief station banner on NAV; expires without any timer or added canvas. */
  stationNotice?: string;
  mapRange?: NativeMapRange;
  rating?: number;
  compactRadio?: boolean;
  radio?: {
    powered: boolean; playing: boolean; title: string; artist: string; station: string;
    track: string; muted: boolean; volume: number;
  };
};
/** Screen UV (top-left origin). DOM input targets share these exact regions;
 * the source vehicle mesh supplies every visible pixel. */
export const NATIVE_CONSOLE_REGIONS = {
  heart: { x: 0, y: .47, width: .21, height: .29 },
  dislike: { x: .79, y: .47, width: .21, height: .29 },
  readout: { x: 0, y: 0, width: 1, height: .84 },
  nav: { x: 0, y: .84, width: 1 / 3, height: .16 },
  radio: { x: 1 / 3, y: .84, width: 1 / 3, height: .16 },
  car: { x: 2 / 3, y: .84, width: 1 / 3, height: .16 },
} as const;
const WIDTH = 1024, HEIGHT = 480, CONTENT_HEIGHT = HEIGHT * NATIVE_CONSOLE_REGIONS.readout.height;
const SCREEN = { minX: -.0815363, maxX: .0682518, minY: .671834, maxY: .738714 } as const;
const percentage = (value: number | null) => value === null ? "—" : `${Math.round(value * 100)}%`;

function gpsReady(view: NativeConsoleNavigationView | undefined): view is NativeConsoleNavigationView & { x: number; z: number } {
  return !!view?.available && Number.isFinite(view.x) && Number.isFinite(view.z);
}
function sameItems<T>(a: readonly T[], b: readonly T[], same: (left: T, right: T) => boolean) {
  return a === b || (a.length === b.length && a.every((item, i) => same(item, b[i])));
}
function samePoint(a: Point | null, b: Point | null) {
  return a === b || (a !== null && b !== null && a.x === b.x && a.z === b.z);
}
const copyPoint = (point: Point | null) => point && { x: point.x, z: point.z };
type PaintedNavigation = {
  view: NativeConsoleNavigationView; revision: number; units: "mph" | "kmh"; key: string;
  stationNotice: string; mapRange: NativeMapRange;
  destination: Point | null; objective: Point | null;
};
type ChartRect = Point & { hx: number; hz: number };
function sameRect(a: ChartRect, b: ChartRect) {
  return a.x === b.x && a.z === b.z && a.hx === b.hx && a.hz === b.hz;
}
// Immutable navigation snapshots can rebuild equivalent graph arrays on
// reconnect. Compare the painter's ordered primitives only after the cheap
// moving-marker, label, distance and route checks have succeeded.
function sameNavigation(previous: PaintedNavigation, b: NativeConsoleNavigationView) {
  const a = previous.view;
  return a.x === b.x && a.z === b.z && a.yaw === b.yaw && a.title === b.title && a.metres === b.metres &&
    samePoint(previous.destination, b.destination) && samePoint(previous.objective, b.objective) &&
    (a.route === b.route || (a.route !== null && b.route !== null && sameItems(a.route, b.route, samePoint))) &&
    sameItems(a.roads, b.roads, sameRect) && sameItems(a.blocks, b.blocks, sameRect) &&
    sameItems(a.lanes, b.lanes, (left, right) => left.mode === right.mode && samePoint(left.start, right.start) && samePoint(left.end, right.end));
}

/** Bind only the authored head-unit screen (Mesh116's lower 36 vertices).
 * Its separate upper 12-vertex CD slot keeps the source material. UVs and input
 * corners derive from this actual screen, not a larger floating overlay plane. */
export function prepareNativeConsole(root: Object3D, capability?: DisplayCapability) {
  const mesh = root.getObjectByName("Mesh116__Color_B05_1_0");
  if (!(mesh instanceof Mesh) || Array.isArray(mesh.material)) return;
  const sourceGeometry = mesh.geometry, sourceMaterial = mesh.material;
  const sourceDynamic = mesh.userData.dynamic;
  const positions = sourceGeometry.getAttribute("position");
  if (!positions || positions.count !== 48) return;
  const faceVertices = Array.from({ length: positions.count }, (_, i) => i).filter(i => positions.getY(i) < .741);
  if (faceVertices.length !== 36) return;
  const minX = Math.min(...faceVertices.map(i => positions.getX(i))), maxX = Math.max(...faceVertices.map(i => positions.getX(i)));
  const minY = Math.min(...faceVertices.map(i => positions.getY(i))), maxY = Math.max(...faceVertices.map(i => positions.getY(i)));
  if (Math.abs(minX - SCREEN.minX) > .001 || Math.abs(maxX - SCREEN.maxX) > .001 ||
      Math.abs(minY - SCREEN.minY) > .001 || Math.abs(maxY - SCREEN.maxY) > .001) return;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const initialContext = canvas.getContext("2d");
  if (!initialContext) return;
  let context = initialContext;
  const geometry = sourceGeometry.clone();
  const sourceUV = sourceGeometry.getAttribute("uv");
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    const face = positions.getY(i) < .741;
    uv[2 * i] = face ? (positions.getX(i) - minX) / (maxX - minX) : sourceUV?.getX(i) ?? 0;
    uv[2 * i + 1] = face ? (positions.getY(i) - minY) / (maxY - minY) : sourceUV?.getY(i) ?? 0;
  }
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.clearGroups();
  const index = geometry.getIndex(), count = index?.count ?? positions.count;
  let start = 0, previousMaterial = -1;
  for (let i = 0; i < count; i += 3) {
    const face = [0, 1, 2].every(offset => positions.getY(index ? index.getX(i + offset) : i + offset) < .741);
    const material = face ? 1 : 0;
    if (material !== previousMaterial) {
      if (i > start) geometry.addGroup(start, i - start, previousMaterial);
      start = i; previousMaterial = material;
    }
  }
  geometry.addGroup(start, count - start, previousMaterial);
  const display = telemetryDisplay(canvas, initialContext, capability);
  const { material } = display;
  mesh.geometry = geometry; mesh.material = [sourceMaterial, material];
  mesh.userData.dynamic = true;
  root.updateWorldMatrix(true, true);
  // The surface is slightly curved across X (<0.5 mm). Fit its actual plane
  // along Y; the input homography uses these exact UV bounds with no enlargement.
  const lower = faceVertices.filter(i => positions.getY(i) < minY + .003);
  const upper = faceVertices.filter(i => positions.getY(i) > maxY - .003);
  const meanZ = (indices: number[]) => indices.reduce((sum, i) => sum + positions.getZ(i), 0) / indices.length;
  const lowerZ = meanZ(lower), upperZ = meanZ(upper);
  const point = (x: number, y: number) => root.worldToLocal(mesh.localToWorld(new Vector3(
    x, y, lowerZ + (upperZ - lowerZ) * (y - minY) / (maxY - minY),
  )));
  const screenCorners = [point(minX, maxY), point(maxX, maxY), point(minX, minY), point(maxX, minY)];
  let previous: readonly unknown[] | undefined;
  let lastMap: PaintedNavigation | undefined;
  let revision = 0;
  let illumination = -1, disposed = false;
  function text(value: string, x: number, y: number, size: number, color = "#f3f7fa", maxWidth = WIDTH - 72) {
    context!.fillStyle = color; context!.font = `700 ${size}px system-ui, sans-serif`;
    context!.textAlign = "center"; context!.textBaseline = "middle";
    context!.fillText(value, x, y, maxWidth);
  }
  // Avoid squeezing long titles into a single unreadable row. The radio
  // always has a touch target for opening the full track information.
  function radioText(value: string, y: number, size: number, color: string, maxWidth = WIDTH - 48, x = WIDTH / 2) {
    context!.font = `700 ${size}px system-ui, sans-serif`;
    const width = (line: string) => context!.measureText?.(line).width ?? line.length * size * .59;
    if (width(value) > maxWidth) {
      const chars = Array.from(value);
      let lo = 0, hi = chars.length;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >>> 1;
        if (width(chars.slice(0, mid).join("") + "…") <= maxWidth) lo = mid;
        else hi = mid;
      }
      value = chars.slice(0, lo).join("").trimEnd() + "…";
    }
    text(value, x, y, size, color, maxWidth);
  }
  function compactRadioFace([station, title, , status]: readonly string[], playing: boolean) {
    if (!status) {
      text("RADIO OFF", 512, 240, 168);
      return;
    }
    context!.fillStyle = "#123244";
    context!.fillRect(0, 0, WIDTH, 175);
    radioText(station, 85, 114, "#a9f2ff", 675, 360);
    if (status === "MUTE") text(status, 860, 85, 108, "#ffd18f", 284);
    else {
      // A canvas triangle stays monochrome even on phones that render ▶ as emoji.
      context!.fillStyle = "#ffffff";
      if (playing) {
        context!.beginPath(); context!.moveTo(734, 40); context!.lineTo(808, 85);
        context!.lineTo(734, 130); context!.fill();
      } else {
        context!.fillRect(734, 40, 25, 90); context!.fillRect(779, 40, 25, 90);
      }
      text(status, 908, 85, 113, "#ffffff", 164);
    }
    radioText(title, 320, 148, "#ffffff");
  }
  function radioFace([station, title, artist, status]: readonly string[], rating?: number) {
    context!.fillStyle = "#03090e"; context!.fillRect(0, 0, WIDTH, CONTENT_HEIGHT);
    if (!status) {
      text("RADIO OFF", 512, 134, 110, "#effaff");
      text("TAP TO OPEN RADIO", 512, 246, 72, "#7de5ff");
      return;
    }
    context!.fillStyle = "#0e2633"; context!.fillRect(0, 0, WIDTH, 80);
    radioText(station + "  ·  CATALOG ›", 39, 64, "#9beaff");
    radioText(title, 142, 100, "#ffffff");
    const { heart, dislike } = NATIVE_CONSOLE_REGIONS;
    const detailWidth = rating === undefined ? WIDTH - 48 : (dislike.x - heart.x - heart.width) * WIDTH - 16;
    radioText(artist, 233, 68, "#d8e7f5", detailWidth);
    text(status, 512, 319, 63, "#8cecff", detailWidth);
    if (rating !== undefined) {
      text(rating === 1 ? "♥" : "♡", (heart.x + heart.width / 2) * WIDTH, (heart.y + heart.height / 2) * HEIGHT,
        106, rating === 1 ? "#ff5075" : "#b7d1da", heart.width * WIDTH);
      text("↓", (dislike.x + dislike.width / 2) * WIDTH, (dislike.y + dislike.height / 2) * HEIGHT,
        107, rating === -1 ? "#ff857f" : "#b7d1da", dislike.width * WIDTH);
    }
  }
  function line(points: readonly { x: number; z: number }[], px: (x: number) => number, py: (z: number) => number, color: string, width: number) {
    if (points.length < 2) return;
    context!.beginPath(); context!.moveTo(px(points[0].x), py(points[0].z));
    for (const point of points.slice(1)) context!.lineTo(px(point.x), py(point.z));
    context!.strokeStyle = color; context!.lineWidth = width; context!.lineJoin = "round"; context!.stroke();
  }
  function stationBanner(name: string) {
    if (!name) return;
    context!.fillStyle = "rgba(7,22,31,.86)";
    context!.fillRect(601, 57, 409, 46);
    text(name.toUpperCase(), 805, 80, 30, "#a9f2ff", 380);
  }
  function navigation(view: NativeConsoleNavigationView | undefined, units: "mph" | "kmh", notice = "",
    selectedRange: NativeMapRange = 480) {
    if (!gpsReady(view)) {
      text("NAVIGATION", 512, 135, 72);
      text("WAITING FOR GPS", 512, 244, 48, "#9eafba");
      stationBanner(notice);
      return;
    }
    // Scale is a persisted cockpit preference; it never changes world routing.
    const range = selectedRange, scale = CONTENT_HEIGHT / range;
    const px = (x: number) => WIDTH / 2 + (x - view.x!) * scale;
    const py = (z: number) => CONTENT_HEIGHT / 2 + (z - view.z!) * scale;
    context!.save(); context!.beginPath(); context!.rect(0, 0, WIDTH, CONTENT_HEIGHT); context!.clip();
    context!.fillStyle = "#111f28"; context!.fillRect(0, 0, WIDTH, CONTENT_HEIGHT);
    for (const road of view.roads) {
      if (Math.abs(road.x - view.x) > WIDTH / scale / 2 + road.hx || Math.abs(road.z - view.z) > range / 2 + road.hz) continue;
      context!.fillStyle = "#425d6d";
      context!.fillRect(px(road.x - road.hx), py(road.z - road.hz), road.hx * 2 * scale, road.hz * 2 * scale);
    }
    for (const block of view.blocks) {
      if (Math.abs(block.x - view.x) > WIDTH / scale / 2 + block.hx || Math.abs(block.z - view.z) > range / 2 + block.hz) continue;
      context!.fillStyle = "#26333c";
      context!.fillRect(px(block.x - block.hx), py(block.z - block.hz), block.hx * 2 * scale, block.hz * 2 * scale);
    }
    for (const lane of view.lanes) {
      if (Math.min(lane.start.x, lane.end.x) > view.x + WIDTH / scale / 2 || Math.max(lane.start.x, lane.end.x) < view.x - WIDTH / scale / 2 ||
          Math.min(lane.start.z, lane.end.z) > view.z + range / 2 || Math.max(lane.start.z, lane.end.z) < view.z - range / 2) continue;
      line([lane.start, lane.end], px, py, lane.mode === "road" ? "#829aa6" : "#69bca6", lane.mode === "road" ? 3 : 2);
    }
    if (view.route) line(view.route, px, py, "#78e4ff", 9);
    for (const [point, color] of [[view.objective, "#f6db88"], [view.destination, "#ffc275"]] as const) {
      if (!point) continue;
      context!.beginPath(); context!.arc(px(point.x), py(point.z), 12, 0, Math.PI * 2);
      context!.fillStyle = color; context!.fill();
    }
    // Same north-up projection as the full GPS: vehicle forward +Z points down
    // on the map at yaw zero. Only the car marker turns with authoritative yaw.
    const angle = (180 - (view.yaw ?? 0)) * Math.PI / 180;
    const arrow = [[0, -23], [16, 17], [0, 10], [-16, 17]];
    context!.beginPath();
    arrow.forEach(([x, y], i) => {
      const ax = WIDTH / 2 + x * Math.cos(angle) - y * Math.sin(angle), ay = CONTENT_HEIGHT / 2 + x * Math.sin(angle) + y * Math.cos(angle);
      if (i === 0) context!.moveTo(ax, ay); else context!.lineTo(ax, ay);
    });
    context!.closePath(); context!.fillStyle = "#f8fcff"; context!.fill(); context!.strokeStyle = "#07121a"; context!.lineWidth = 5; context!.stroke();
    // Translucent compact labels leave road geometry visible behind them.
    context!.fillStyle = "rgba(6,13,19,.82)";
    context!.fillRect(0, 0, WIDTH, 48);
    context!.fillRect(0, CONTENT_HEIGHT - 42, WIDTH, 42);
    text(view.title.toUpperCase(), 470, 24, 34, "#f3f7fa", 830);
    text("N", 970, 24, 32, "#a5c2d0", 54);
    text(`${range} M`, 884, 25, 25, "#a5c2d0", 108);
    const distance = view.metres === null ? view.destination ? "NO ROUTE" : "TAP TO SET DESTINATION"
      : view.metres < 8 ? "ARRIVED" : units === "mph" ? view.metres >= 1609.344 ? `${(view.metres / 1609.344).toFixed(1)} MI` : `${Math.round(view.metres * 3.28084)} FT`
      : view.metres >= 1000 ? `${(view.metres / 1000).toFixed(1)} KM` : `${Math.round(view.metres)} M`;
    text(distance, 512, CONTENT_HEIGHT - 21, 33, "#b6eafa");
    stationBanner(notice);
    context!.restore();
  }
  return {
    screenCorners,
    face: { get canvas() { return display.canvas; }, material, corners: screenCorners },
    // Centers of the two round 16.6 mm controls on Mesh116_black1_0.
    tuneDial: root.worldToLocal(mesh.localToWorld(new Vector3(-.1001, .7271, -.4178))),
    volumeDial: root.worldToLocal(mesh.localToWorld(new Vector3(.0856, .7275, -.418))),
    update(data: VehicleTelemetry, options: NativeConsoleOptions) {
      if (disposed) return;
      const readings = racingGaugeReadings(data, options.combatAllowed, options.health);
      const gain = instrumentBrightness(options.brightness, readings.powered, !!options.highContrast);
      if (gain !== illumination) { illumination = gain; material.color.setScalar(gain); }
      // Cache the pixels of this page, not entire telemetry/radio stores.
      // Illumination is a material uniform; it needs no canvas/GPU upload.
      let radioLines: readonly [string, string, string, string] | undefined;
      let car: { resources: { label: string; value: string; caption: string; color: string }[];
        engine: string; warning: boolean } | undefined;
      let key: readonly unknown[];
      const view = options.navigation, units = options.units ?? "mph";
      const mapRange = sanitizeNativeMapRange(options.mapRange);
      const waiting = options.tab === "nav" && !gpsReady(view);
      const retain = !!capability?.()?.enabled;
      const stationNotice = options.tab === "nav" ? options.stationNotice ?? "" : "";
      if (options.tab === "nav") key = retain
        ? waiting ? ["nav-waiting", stationNotice, mapRange] : ["nav", view, view?.revision, units, stationNotice, mapRange]
        : ["nav", view?.revision, units, stationNotice, mapRange];
      else if (options.tab === "radio") {
        const radio = options.radio;
        const volume = Math.round(Math.max(0, Math.min(1, radio?.volume ?? 0)) * 100);
        const compact = !!options.compactRadio;
        radioLines = !radio?.powered ? ["RADIO OFF", "RADIO OFF", "", ""] : [
          radio.station || "RADIO", radio.title || radio.track || "NO SOURCE",
          compact ? "" : radio.artist || "SELECT A SOURCE",
          compact ? radio.muted ? "MUTE" : String(volume)
            : `${radio.playing ? "PLAYING" : "PAUSED"}  ·  ${radio.muted ? "MUTED" : `VOL ${volume}`}`,
        ];
        const showPlay = radio?.powered && !radio.muted && radio.playing;
        key = ["radio", compact, ...radioLines, compact ? !!showPlay : options.rating];
      } else {
        car = {
          resources: [
            { label: "NOS", value: percentage(readings.nos), caption: readings.boostActive ? "ACTIVE" : "RESERVE", color: "#7de6ff" },
            { label: "HP", value: percentage(readings.hp), caption: options.combatAllowed ? "HEALTH" : "CONDITION", color: "#ffd28b" },
            { label: "ULT", value: percentage(readings.ult), caption: options.combatAllowed ? "BUILDUP" : "UNAVAILABLE", color: "#c6a9ff" },
          ],
          engine: `ENGINE ${readings.temperature === null ? "—" : Math.round(readings.temperature)}°C`,
          warning: readings.temperature !== null && readings.temperature >= data.config.overheatC,
        };
        key = ["car", ...car.resources.flatMap(resource => [resource.value, resource.caption]), car.engine, car.warning];
      }
      if (previous?.length === key.length && key.every((value, index) => Object.is(value, previous?.[index]))) return;
      previous = key;
      let paintKey: string;
      if (retain && waiting) {
        paintKey = "nav-waiting/" + stationNotice + "/" + mapRange;
      } else if (retain && options.tab === "nav" && view) {
        paintKey = lastMap && lastMap.units === units && lastMap.stationNotice === stationNotice &&
          lastMap.mapRange === mapRange &&
          lastMap.revision === lastMap.view.revision && sameNavigation(lastMap, view)
          ? lastMap.key : String(++revision);
        // Destinations can be resubmitted by reference after their coordinates
        // change. Remember the marker positions that actually reached the canvas.
        lastMap = { view, revision: view.revision, units, key: paintKey, stationNotice, mapRange,
          destination: copyPoint(view.destination), objective: copyPoint(view.objective) };
      } else {
        lastMap = undefined;
        paintKey = String(++revision);
      }
      const paint = display.paint(!waiting, paintKey);
      if (!paint) return;
      context = paint;
      context.fillStyle = "#080f15"; context.fillRect(0, 0, WIDTH, HEIGHT);
      if (options.tab === "nav") navigation(options.navigation, options.units ?? "mph", stationNotice, mapRange);
      else if (radioLines && options.compactRadio) {
        compactRadioFace(radioLines, !!options.radio?.playing);
        return;
      } else if (radioLines) radioFace(radioLines, options.rating);
      else if (car) {
        car.resources.forEach(({ label, value, color, caption }, i) => {
          const x = WIDTH * (i + .5) / 3;
          text(label, x, 64, 57, color, 290);
          text(value, x, 162, 98, "#f3f7fa", 306);
          text(caption, x, 245, 28, "#aebfc9", 300);
        });
        text(car.engine, 512, 322, 45, car.warning ? "#ff987a" : "#aebfc9");
      }
      for (const tab of ["nav", "radio", "car"] as const) {
        const region = NATIVE_CONSOLE_REGIONS[tab], x = region.x * WIDTH, width = region.width * WIDTH;
        context.fillStyle = options.tab === tab ? "#9eeaff" : "#10222e";
        context.fillRect(x + 2, CONTENT_HEIGHT + 2, width - 4, HEIGHT - CONTENT_HEIGHT - 2);
        text(tab.toUpperCase(), x + width / 2, CONTENT_HEIGHT + (HEIGHT - CONTENT_HEIGHT) / 2, 78,
          options.tab === tab ? "#051725" : "#effaff", width - 22);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mesh.geometry = sourceGeometry; mesh.material = sourceMaterial;
      if (sourceDynamic === undefined) delete mesh.userData.dynamic;
      else mesh.userData.dynamic = sourceDynamic;
      previous = undefined; lastMap = undefined;
      geometry.dispose(); material.dispose(); display.dispose();
    },
  };
}
