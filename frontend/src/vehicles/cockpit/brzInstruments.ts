import { Float32BufferAttribute, Mesh, Vector3, type Object3D } from "three";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { prepareBrzInstrumentLayers } from "./brzInstrumentLayers";
import { fillReadouts, paintDialWell, paintLcdHousing, paintPivot, tachometerEnamel } from "./brzDialFinish";
import { createBrzLampAtlas } from "./brzLampAtlas";
import { displayPower, instrumentBrightness } from "../../ui/Dashboard/dashboardModel";
import { ClusterFlags } from "../../store/telemetry/clusterMasks";
import { ResourceFlags } from "../../store/telemetry/resourceMasks";
import { VehicleFlags } from "../../store/input/protocol/inputMasks";
import { unpackCockpit } from "../../store/input/protocol/cockpitMasks";
import {
  MPH_TO_KPH, RPM_END, RPM_START, SPEED_START, SPEED_SWEEP,
  rpmAngle, rpmFaceMax, rpmTicks, speedAngle, speedFaceMax, speedTicks, type DialTick,
} from "../../ui/Dashboard/gaugeGeometry";

const WIDTH = 1024, HEIGHT = 512;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const instrumentFraction = (value: number | null, min: number, max: number) =>
  value !== null && Number.isFinite(value) && max > min ? clamp((value - min) / (max - min)) : null;

// The original SVG artwork uses a separate 200×200 viewBox for each dial.
// Give the side dials room under the two shoulders of the actual BRZ face.
// Compensate for its 265 × 117 mm proportions in the 2:1 texture.
const dials = {
  speed: [170, 300, 1.64],
  rpm: [512, 234, 2.03],
  auxiliary: [854, 300, 1.64],
} as const;
type Context = CanvasRenderingContext2D;
function view(ctx: Context, name: keyof typeof dials) {
  const [x, y, scale] = dials[name], sy = scale * 1.131;
  const density = ctx.canvas.width / WIDTH;
  ctx.setTransform(scale * density, 0, 0, sy * density,
    (x - 100 * scale) * density, (y - 100 * sy) * density);
}
function text(ctx: Context, value: string, x: number, y: number, size: number, color = "#eef1f4", italic = false, maxWidth?: number) {
  ctx.fillStyle = color;
  ctx.font = italic ? `italic 700 ${size}px Arial, sans-serif` : `700 ${size}px ui-monospace, monospace`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(value, x, y, maxWidth);
}
function arc(ctx: Context, x: number, y: number, radius: number, start: number, end: number, width: number, color: string | CanvasGradient) {
  ctx.beginPath(); ctx.arc(x, y, radius, start, end);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}
function mark(ctx: Context, x: number, y: number, angle: number, inner: number, outer: number, width: number, color: string) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  ctx.beginPath(); ctx.moveTo(x + dx * inner, y + dy * inner); ctx.lineTo(x + dx * outer, y + dy * outer);
  ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
}
function scale(ctx: Context, ticks: readonly DialTick[], radius: number, label: number, size: number, redline?: number) {
  const ink = redline === undefined ? "#f1f5f9" : "#171a20";
  // Evenly spaced majors start at zero. Reserve room for italic overhang
  // between three-digit labels at the top of the arc without shrinking their height.
  const next = ticks.find(tick => tick.major && tick.value > 0);
  const spacing = next && 2 * label * Math.sin((next.angle - ticks[0].angle) / 2);
  const maxWidth = spacing === undefined ? undefined : spacing * .78;
  for (const { value, angle, major, medium } of ticks) {
    const hot = redline !== undefined && value >= redline;
    const color = hot ? "#b51b20" : ink;
    mark(ctx, 100, 100, angle, radius - (major ? 9 : medium ? 6 : 3.7), radius,
      major ? 2.65 : medium ? 1.7 : 1.05, hot ? "#fff5e7" : color);
    if (major) text(ctx, String(value), 100 + label * Math.cos(angle), 100 + label * Math.sin(angle), size, color, true, maxWidth);
  }
}
const mainHub = 10.5, auxiliaryHub = 7.5;
function needle(ctx: Context, x: number, y: number, angle: number | null, length: number) {
  if (angle === null) return;
  const small = length < 70;
  const hub = small ? auxiliaryHub : mainHub;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const half = small ? 1.65 : 2.4;
  // A dark edge keeps the illuminated blade distinct on white enamel.
  ctx.beginPath();
  ctx.moveTo(x + length * dx - .7 * dy, y + length * dy + .7 * dx);
  ctx.lineTo(x + length * dx + .7 * dy, y + length * dy - .7 * dx);
  ctx.lineTo(x + hub * dx + half * dy, y + hub * dy - half * dx);
  ctx.lineTo(x + hub * dx - half * dy, y + hub * dy + half * dx);
  ctx.closePath();
  ctx.strokeStyle = "#5a100d"; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = "#ff4423"; ctx.fill();
  mark(ctx, x, y, angle, hub, length - 1, small ? .8 : 1.2, "#ffb25e");
}

function paintScales(ctx: Context, maxSpeed: number, maxRpm: number, redline: number, heat: number,
  units: "mph" | "kmh", speedScale: "single" | "dual") {
  ctx.resetTransform();
  ctx.fillStyle = "#080b10"; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const name of ["speed", "auxiliary", "rpm"] as const) {
    view(ctx, name);
    paintDialWell(ctx, name !== "auxiliary");
    if (name !== "auxiliary") paintPivot(ctx, 100, 100, mainHub);
  }

  view(ctx, "speed");
  const [mph, kmh] = speedTicks(maxSpeed);
  if (speedScale === "dual") {
    // Original showroom option retains both physically calibrated scales.
    scale(ctx, mph, 93, 77, 13);
    arc(ctx, 100, 100, 64, SPEED_START, SPEED_START + SPEED_SWEEP, .5, "#8f9aa6");
    scale(ctx, kmh, 64, 53, 8);
    text(ctx, "MPH", 95, 58, 8); text(ctx, "km/h", 95, 70, 7, "#d4dbe2");
  } else {
    // Reuse the full outer ring for the selected physical UNIT setting.
    scale(ctx, units === "mph" ? mph : kmh, 93, 75, 15);
    text(ctx, units === "mph" ? "MPH" : "KM/H", 95, 67, 10, "#eef1f4");
  }

  view(ctx, "rpm");
  arc(ctx, 100, 100, 79, RPM_START - .14, RPM_END + .08, 30, tachometerEnamel(ctx));
  // The red enamel and index line share the calibrated needle angle.
  const limit = rpmAngle(redline, maxRpm);
  arc(ctx, 100, 100, 88, limit, RPM_END + .08, 12, "#bb2927");
  arc(ctx, 100, 100, 64, limit, RPM_END + .08, 2.4, "#ef3e36");
  mark(ctx, 100, 100, limit, 74, 94, 2.8, "#ef3e36");
  scale(ctx, rpmTicks(maxRpm), 94, 76, 15, redline / 1000);
  // Keep the dial center open; the original design has dedicated speed/gear LCDs.
  text(ctx, "RPM×1000", 100, 55, 9, "#cdd4da");

  paintLcdHousing(ctx);

  view(ctx, "auxiliary");
  for (const y of [79, 121]) {
    const start = y === 79 ? -Math.PI / 2 : 0;
    paintPivot(ctx, 121, y, auxiliaryHub);
    arc(ctx, 121, y, 60, start, start + Math.PI / 2, 7, "#35424e");
  }
  arc(ctx, 121, 79, 60, -Math.PI / 16, 0, 7, "#c02b31");
  arc(ctx, 121, 121, 60, Math.PI * .42, Math.PI / 2, 7, "#397cb0");
  arc(ctx, 121, 121, 61, 0, (1 - heat) * Math.PI / 2, 5, "#b91c35");
  for (const y of [79, 121]) {
    const start = y === 79 ? -Math.PI / 2 : 0;
    arc(ctx, 121, y, 64, start, start + Math.PI / 2, 1, "#dce6ef");
    for (let i = 0; i <= 4; i++) mark(ctx, 121, y, start + i * Math.PI / 8, 56, 64, i % 2 ? 1 : 2,
      i === 4 && y === 79 ? "#e9634f" : "#dce6ef");
  }
  text(ctx, "F", 113, 29, 12); text(ctx, "E", 178, 89, 12);
  text(ctx, "C", 113, 171, 12); text(ctx, "H", 178, 111, 12);
  text(ctx, "FUEL", 87, 41, 10, "#e1e8ee"); text(ctx, "TEMP", 87, 156, 10, "#e1e8ee");
  ctx.fillStyle = "#52616a"; ctx.fillRect(110, 99, 63, .8);
}

const speedLamps = [
  ["HI", ClusterFlags.HIGH_BEAM, "#5696ff"], ["DOOR", ClusterFlags.DOOR_OPEN, "#ff6656"],
  ["CRUISE", ClusterFlags.CRUISE_ON, "#7adb8b"], ["TIRES", ClusterFlags.TIRE_PRESSURE_LOW, "#ffb956"],
] as const;
const auxiliaryLamps = [
  ["EPS", ClusterFlags.EPS_WARNING, "#ffb956"], ["OIL", ClusterFlags.LOW_OIL, "#ff6656"],
  ["BATT", ClusterFlags.LOW_BATTERY, "#ff6656"], ["CHECK", ClusterFlags.ENGINE_WARNING, "#ffb956"],
  ["BELT", ClusterFlags.SEATBELT, "#ff6656"], ["BRAKE", ClusterFlags.PARK_BRAKE, "#ff6656"],
  ["SLIP", ClusterFlags.SKID_ACTIVE, "#ffb956"], ["FOG", ClusterFlags.FOG_LIGHT, "#7adb8b"],
  ["FUEL", ClusterFlags.LOW_FUEL, "#ffb956"],
] as const;

const drivingLamps = [...speedLamps, ...auxiliaryLamps];
const lampMask = drivingLamps.reduce((mask, [, bit]) => mask | bit, 0);
const bothArrows = VehicleFlags.BLINKER_LEFT | VehicleFlags.BLINKER_RIGHT;
const sportGreen = "#54f58e";

/** Replace only the authored gauge face, retaining its real geometry and trim.
 * UVs are measured from that face, so the dials remain attached through camera,
 * chassis and alignment changes. */
export function prepareBrzInstruments(root: Object3D) {
  const mesh = root.getObjectByName("Mesh127__Color_A08_5_0");
  if (!(mesh instanceof Mesh) || mesh.geometry.getAttribute("position").count !== 144) return;
  const sourceGeometry = mesh.geometry, sourceMaterial = mesh.material;
  const sourceDynamic = mesh.userData.dynamic;
  const geometry = sourceGeometry.clone();
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  if (Math.abs(min.x + .49377) > .005 || Math.abs(max.x + .22862) > .005 ||
      Math.abs(min.y - .70341) > .005 || Math.abs(max.y - .82064) > .005) {
    geometry.dispose();
    return;
  }
  const positions = geometry.getAttribute("position");
  const uv = new Float32Array(positions.count * 2);
  for (let i = 0; i < positions.count; i++) {
    uv[i * 2] = (positions.getX(i) - min.x) / (max.x - min.x);
    uv[i * 2 + 1] = (positions.getY(i) - min.y) / (max.y - min.y);
  }
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  const z = (min.z + max.z) / 2;
  const corners = [
    new Vector3(min.x, max.y, z), new Vector3(max.x, max.y, z),
    new Vector3(min.x, min.y, z), new Vector3(max.x, min.y, z),
  ].map(point => root.worldToLocal(mesh.localToWorld(point)));
  // The real face has depth. Keep its entire measured box in model space
  // with a millimeter of margin at the viewport edge.
  const toModel = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const bounds = geometry.boundingBox!.clone().applyMatrix4(toModel).expandByScalar(.001);
  const layers = prepareBrzInstrumentLayers(WIDTH, HEIGHT);
  if (!layers) { geometry.dispose(); return; }
  const { material, liveContext: ctx, staticContext: backing } = layers;
  mesh.geometry = geometry; mesh.material = material;
  mesh.userData.dynamic = true;
  let previousScales = "", previous = "", disposed = false, lastMinute = -1, clock = "";
  const icons = createBrzLampAtlas(() => { previous = ""; });
  const lamp = (label: string, color: string, x: number, y: number) => icons.draw(ctx, label, color, x, y);

  return {
    face: { get canvas() { return layers.detailCanvas; }, corners, material, bounds },
    update(data: VehicleTelemetry, options: {
      compact?: boolean;
      units: "mph" | "kmh"; speedScale?: "single" | "dual";
      brightness: number; highContrast: boolean;
      trip?: string; door?: "open" | "locked" | "unlocked" | "moving";
    }) {
      if (disposed) return;
      const power = displayPower(data), on = power === "on" || power === "running" || power === "cranking";
      const live = data.signal === "live" && on;
      layers.setBrightness(instrumentBrightness(options.brightness, on || !!options.door, options.highContrast));
      const config = data.config;
      const maxSpeed = speedFaceMax(config.speedMaxKph), maxRpm = rpmFaceMax(config.maxRpm);
      const redline = config.redlineRpm ?? 7500;
      const heat = instrumentFraction(config.overheatC, config.minTempC, config.criticalC) ?? 1;
      const compact = !!options.compact;
      // Other direct adapters retain dual as a safe legacy default.
      const scaleMode = options.speedScale ?? "dual";
      const scales = [maxSpeed, maxRpm, redline, heat, scaleMode,
        scaleMode === "single" ? options.units : "dual"].join("/");
      const speed = live && Number.isFinite(data.speedKph) ? data.speedKph : null;
      const value = speed === null ? "—" : String(Math.round(speed / (options.units === "mph" ? MPH_TO_KPH : 1)));
      const rpm = live && Number.isFinite(data.rpm) ? data.rpm : null;
      const fuel = live && config.fuelCapacityLiters ? instrumentFraction(data.fuelLiters, 0, config.fuelCapacityLiters) : null;
      const temp = live ? instrumentFraction(data.tempC, config.minTempC, config.criticalC) : null;
      let flags = live ? (data.clusterMask ?? 0) & config.clusterFields & lampMask : 0;
      if (live && data.resourceMask & (ResourceFlags.LOW_FUEL | ResourceFlags.STARVED)) flags |= ClusterFlags.LOW_FUEL;
      const signals = live ? data.vehicleMask : 0;
      const turn = signals & VehicleFlags.HAZARDS ? bothArrows : signals & bothArrows;
      const absOff = live && !data.absEnabled, tracOff = live && !data.tcsEnabled;
      const selector = live && data.cockpitMask !== null ? unpackCockpit(data.cockpitMask) : null;
      const sport = selector?.assist === 1;
      const gear = !live ? "—" : selector?.automatic && selector.gear === 8 ? "P" :
        data.gear === null || !Number.isInteger(data.gear) ? "—" : data.gear === -1 ? "R" : data.gear === 0 ? "N" : String(data.gear);
      const mode = !selector ? "GEAR" : selector.automatic ? "AUTO" : "MAN";
      if (options.door === "open") flags |= ClusterFlags.DOOR_OPEN;
      const door = options.door ?? (flags & ClusterFlags.DOOR_OPEN ? "open" : undefined);
      const trip = on ? options.trip : undefined;
      // Telltales have their own bank. They never replace the LCD clock.
      const clockVisible = on && !door && !trip;
      const minute = clockVisible ? Math.floor(Date.now() / 60000) : 0;
      // The compact speed readout is digital. Only the close-up speed needle
      // moves between integer readings. All other analog inputs stay precise.
      // Skip subpixel changes at a normal driving distance; no change to
      // actual telemetry, network updates, or the vehicle's physical state.
      const speedPaint = speed === null ? null : compact ? Math.round(speed * 2) / 2 : speed;
      const rpmPaint = rpm === null ? null : compact ? Math.round(rpm / 32) * 32 : rpm;
      const fuelPaint = fuel === null ? null : compact ? Math.round(fuel * 128) / 128 : fuel;
      const tempPaint = temp === null ? null : compact ? Math.round(temp * 128) / 128 : temp;
      const key = [scales, compact, on, live, value, speedPaint, rpmPaint, gear, mode, sport, minute, door,
        door ? undefined : trip, fuelPaint, tempPaint, flags, turn, absOff, tracOff, on ? options.units : undefined].join("/");
      if (key === previous) return;
      previous = key;

      // The printed face is static. Telemetry only repaints the moving parts
      // and readouts, using the live texture and the existing mesh draw.
      if (scales !== previousScales) {
        paintScales(backing, maxSpeed, maxRpm, redline, heat, options.units, scaleMode);
        layers.markStatic();
        previousScales = scales;
      }
      layers.resizeLive(compact);
      layers.beginLive();
      const unit = options.units === "mph" ? "MPH" : "KM/H";
      const alert = door === "open" || door === "moving";
      if (minute !== lastMinute) {
        lastMinute = minute;
        const now = new Date(minute * 60000);
        clock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      }
      const message = door ? { open: "DOOR OPEN", moving: "STOP FIRST", locked: "LOCKED", unlocked: "UNLOCKED" }[door]
        : trip ?? (on ? clock : "");
      {
        view(ctx, "speed");
        needle(ctx, 100, 100, speedPaint === null ? null : speedAngle(Math.max(0, Math.min(maxSpeed, speedPaint)), maxSpeed), 90);
        // Each telltale stays put when another warning switches on or off.
        speedLamps.forEach(([label, bit, color], i) => {
          if (flags & bit && !lamp(label, color, 151, 73 + i * 18))
            text(ctx, label, 151, 73 + i * 18, 9, color);
        });
        view(ctx, "auxiliary");
        needle(ctx, 121, 79, fuelPaint === null ? null : -fuelPaint * Math.PI / 2, 60);
        needle(ctx, 121, 121, tempPaint === null ? null : (1 - tempPaint) * Math.PI / 2, 60);
        auxiliaryLamps.forEach(([label, bit, color], i) => {
          if (flags & bit && !lamp(label, color, 47 + (i % 2) * 37, 59 + Math.floor(i / 2) * 14))
            text(ctx, label, 47 + (i % 2) * 37, 59 + Math.floor(i / 2) * 14, 9, color);
        });
        // Fixed auxiliary telltale bank: warnings do not crowd the tach.
        const amber = "#ffb956";
        if (absOff) {
          const icon = lamp("ABS", amber, 27, 129);
          text(ctx, icon ? "OFF" : "ABS OFF", 51, 129, 10, amber, false, 59);
        }
        if (tracOff) {
          const icon = lamp("TRAC", amber, 27, 145);
          text(ctx, icon ? "OFF" : "TRAC OFF", 51, 145, 10, amber, false, 62);
        }
        if (sport) text(ctx, "VSC SPORT", 49, 171, 10, sportGreen, false, 75);

        view(ctx, "rpm");
        const tachAngle = rpmPaint === null ? null : rpmAngle(rpmPaint, maxRpm);
        needle(ctx, 100, 100, tachAngle, 90);
        // The original speed LCD is upper-right; gear/clock is below the hub.
        // These areas must not cover the redline, analog scales or indicator lights.
        if (!on) {
          ctx.fillStyle = "#120c08";
          fillReadouts(ctx);
        }
        if (message) text(ctx, message, door || trip ? 106 : 96, 142, trip && !door ? 11 : 12,
          alert ? "#ff9279" : "#ffca77", false, 68);
        if (on) {
          const lcd = "#ffbc56";
          // Enlarge existing readouts, never create a floating center number.
          text(ctx, value, 157, 123, 26, "#ffe9b4", false, 52);
          text(ctx, unit, 134, 135, 8, lcd, false, 29);
          text(ctx, "GEAR", 84, 157, 8, lcd, false, 34);
          text(ctx, gear, 132, 165, 24, lcd, false, 27);
          text(ctx, mode, 84, 172, 8, lcd, false, 34);
          if (!live) text(ctx, "SIGNAL —", 100, 131, 10, "#e5a45d");
        }
      }
      view(ctx, "rpm");
      if (turn & VehicleFlags.BLINKER_LEFT) text(ctx, "◀", 6, 33, 19, "#76e892");
      if (turn & VehicleFlags.BLINKER_RIGHT) text(ctx, "▶", 194, 33, 19, "#76e892");
      layers.finishLive();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      icons.dispose();
      mesh.geometry = sourceGeometry; mesh.material = sourceMaterial;
      if (sourceDynamic === undefined) delete mesh.userData.dynamic;
      else mesh.userData.dynamic = sourceDynamic;
      layers.dispose();
      geometry.dispose();
    },
  };
}
