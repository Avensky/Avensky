import { Float32BufferAttribute, Mesh, Vector3, type Object3D } from "three";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { telemetryDisplay, type DisplayCapability } from "./brzDisplayMaterial";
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
  ctx.setTransform(scale, 0, 0, sy, x - 100 * scale, y - 100 * sy);
}
function text(ctx: Context, value: string, x: number, y: number, size: number, color = "#eef1f4", italic = false, maxWidth?: number) {
  ctx.fillStyle = color;
  ctx.font = `${italic ? "italic " : ""}700 ${size}px ui-monospace, monospace`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(value, x, y, maxWidth);
}
function disc(ctx: Context, x: number, y: number, radius: number, fill: string, stroke: string, width: number) {
  ctx.beginPath(); ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke();
}
function arc(ctx: Context, x: number, y: number, radius: number, start: number, end: number, width: number, color: string) {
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
  for (const { value, angle, major, medium } of ticks) {
    const color = redline !== undefined && value >= redline ? "#b51b20" : ink;
    mark(ctx, 100, 100, angle, radius - (major ? 8 : medium ? 5 : 3), radius, major ? 2.2 : medium ? 1.45 : .85, color);
    if (major) text(ctx, String(value), 100 + label * Math.cos(angle), 100 + label * Math.sin(angle), size, color, true);
  }
}
function needle(ctx: Context, x: number, y: number, angle: number | null, length: number) {
  if (angle !== null) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    ctx.beginPath(); ctx.moveTo(x + length * dx, y + length * dy);
    ctx.lineTo(x - 12 * dx + 2.4 * dy, y - 12 * dy - 2.4 * dx);
    ctx.lineTo(x - 12 * dx - 2.4 * dy, y - 12 * dy + 2.4 * dx);
    ctx.closePath(); ctx.fillStyle = "#e65132"; ctx.fill();
    ctx.strokeStyle = "#ffb25e"; ctx.lineWidth = .7; ctx.stroke();
  }
  disc(ctx, x, y, 9, "#10131a", "#80362d", 1.2);
}

function paintScales(ctx: Context, maxSpeed: number, maxRpm: number, redline: number, heat: number) {
  ctx.resetTransform();
  ctx.fillStyle = "#080b10"; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const name of ["speed", "auxiliary", "rpm"] as const) {
    view(ctx, name);
    disc(ctx, 100, 100, 97, "#080b10", "#82909e", 1.8);
    disc(ctx, 100, 100, 95, "#0a0d13", "#283039", 1);
  }

  view(ctx, "speed");
  const [mph, kmh] = speedTicks(maxSpeed);
  scale(ctx, mph, 93, 77, 13);
  arc(ctx, 100, 100, 64, SPEED_START, SPEED_START + SPEED_SWEEP, .5, "#8f9aa6");
  scale(ctx, kmh, 64, 53, 8);
  text(ctx, "MPH", 95, 58, 8); text(ctx, "km/h", 95, 70, 7, "#d4dbe2");

  view(ctx, "rpm");
  arc(ctx, 100, 100, 80, RPM_START - .13, RPM_END + .13, 30, "#f1f0e8");
  arc(ctx, 100, 100, 90, rpmAngle(redline, maxRpm), RPM_END, 7, "#bb2927");
  scale(ctx, rpmTicks(maxRpm), 94, 76, 15, redline / 1000);
  text(ctx, "RPM×1000", 100, 119, 10, "#cdd4da");

  view(ctx, "auxiliary");
  arc(ctx, 121, 121, 61, 0, (1 - heat) * Math.PI / 2, 5, "#b91c35");
  for (const y of [79, 121]) {
    const start = y === 79 ? -Math.PI / 2 : 0;
    arc(ctx, 121, y, 64, start, start + Math.PI / 2, 1, "#dce6ef");
    for (let i = 0; i <= 4; i++) mark(ctx, 121, y, start + i * Math.PI / 8, 56, 64, i % 2 ? 1 : 2,
      i === 4 && y === 79 ? "#e9634f" : "#dce6ef");
  }
  text(ctx, "F", 113, 29, 12); text(ctx, "E", 178, 89, 12);
  text(ctx, "C", 113, 171, 12); text(ctx, "H", 178, 111, 12);
  text(ctx, "FUEL", 87, 42, 9, "#d4dbe2"); text(ctx, "TEMP", 87, 158, 9, "#d4dbe2");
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

// At the normal seat the entire face measures about 114 × 50 CSS pixels.
// Keep the tach sweep and the three original wells. Give the numeric readings
// the space used by the dual printed speed scales in the close-up view.
// Stop the compact sweep above the lower message strip, even at zero RPM.
const drivingAngle = (angle: number) => RPM_END - (RPM_END - angle) * .9;
function drivingPlate(ctx: Context, maxRpm: number, redline: number) {
  ctx.resetTransform();
  ctx.fillStyle = "#080b10"; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const name of ["speed", "auxiliary", "rpm"] as const) {
    view(ctx, name);
    disc(ctx, 100, 100, 97, "#06090d", "#788695", 3);
  }
  arc(ctx, 100, 100, 88, drivingAngle(RPM_START), RPM_END, 13, "#e3e7eb");
  arc(ctx, 100, 100, 88, drivingAngle(rpmAngle(redline, maxRpm)), RPM_END, 13, "#ff433b");
  for (const tick of rpmTicks(maxRpm)) {
    if (tick.major) mark(ctx, 100, 100, drivingAngle(tick.angle), 84, 95, 3, "#070b12");
  }
}

function drivingReadings(ctx: Context, data: {
  speed: string; unit: string; gear: string; mode: string; rpm: number | null;
  fuel: number | null; temp: number | null; heat: number; maxRpm: number;
  redline: number; flags: number; absOff: boolean; tracOff: boolean;
  live: boolean; on: boolean; sport: boolean; message: string; notice: boolean; alert: boolean;
}) {
  const white = "#ffffff", amber = "#ffca77", red = "#ff6556";
  function read(value: string, x: number, y: number, size: number, width: number, color = white) {
    ctx.font = `bold ${size}px Arial, sans-serif`;
    ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(value, x, y, width);
  }
  view(ctx, "rpm");
  if (data.rpm !== null) {
    mark(ctx, 100, 100, drivingAngle(rpmAngle(data.rpm, data.maxRpm)), 73, 96, 12, "#fd3118");
  }
  if (data.on) {
    read(data.speed, 100, 82, 85, 134);
    read(data.unit, 100, 126, 31, 96, amber);
  }
  // Keep the lamp independent of the clock, trip and warning messages.
  const warnings: [string, string][] = [];
  if (data.notice) warnings.push([data.message, data.alert ? red : amber]);
  if (!data.live && data.on) warnings.push(["SIGNAL —", amber]);
  if (data.absOff) warnings.push(["ABS OFF", amber]);
  if (data.tracOff) warnings.push(["TRAC OFF", amber]);
  for (const [label, bit, color] of drivingLamps) {
    if (data.flags & bit && bit !== ClusterFlags.DOOR_OPEN) warnings.push([label, color]);
  }
  if (!warnings.length && data.message) read(data.message, 100, 157, 32, 128, amber);
  if (warnings.length === 1) read(warnings[0][0], 100, 157, 32, 129, warnings[0][1]);
  if (warnings.length > 1) {
    const columns = Math.ceil(warnings.length / 2);
    const width = 126 / columns;
    warnings.forEach(([label, color], i) => {
      read(label, 37 + width * (i % columns + .5), 149 + Math.floor(i / columns) * 21, 22, width - 3, color);
    });
  }

  view(ctx, "speed");
  if (data.on) {
    read("RPM", 100, 36, 38, 103, "#cfdae6");
    read(data.rpm === null ? "—" : String(Math.round(data.rpm)), 100, 80, 65, 161,
      data.rpm !== null && data.rpm >= data.redline ? red : white);
    if (data.sport) {
      read("VSC", 100, 122, 40, 106, sportGreen);
      read("SPORT", 100, 156, 40, 130, sportGreen);
    }
  }
  view(ctx, "auxiliary");
  if (!data.on) return;
  read(data.gear, 100, 57, 77, 88, amber);
  read(data.mode, 100, 101, 34, 118);
  function level(name: string, y: number, fraction: number | null, color: string) {
    read(name, 48, y, 26, 24);
    ctx.fillStyle = "#39434d"; ctx.fillRect(67, y - 7, 89, 14);
    if (fraction === null) read("—", 110, y, 26, 60);
    else { ctx.fillStyle = color; ctx.fillRect(67, y - 7, 89 * fraction, 14); }
  }
  level("F", 131, data.fuel, data.flags & ClusterFlags.LOW_FUEL ? amber : white);
  level("T", 157, data.temp, data.temp !== null && data.temp >= data.heat ? red : "#76dcff");
}

/** Replace only the authored gauge face, retaining its real geometry and trim.
 * UVs are measured from that face, so the dials remain attached through camera,
 * chassis and alignment changes. */
export function prepareBrzInstruments(root: Object3D, capability?: DisplayCapability) {
  const mesh = root.getObjectByName("Mesh127__Color_A08_5_0");
  if (!(mesh instanceof Mesh) || mesh.geometry.getAttribute("position").count !== 144) return;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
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
  const display = telemetryDisplay(canvas, ctx, capability);
  const { material } = display;
  const z = (min.z + max.z) / 2;
  const corners = [
    new Vector3(min.x, max.y, z), new Vector3(max.x, max.y, z),
    new Vector3(min.x, min.y, z), new Vector3(max.x, min.y, z),
  ].map(point => root.worldToLocal(mesh.localToWorld(point)));
  // The real face has depth. Keep its entire measured box in model space
  // with a millimeter of margin at the viewport edge.
  const toModel = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const bounds = geometry.boundingBox!.clone().applyMatrix4(toModel).expandByScalar(.001);
  mesh.geometry = geometry; mesh.material = material;
  mesh.userData.dynamic = true;
  const plate = document.createElement("canvas");
  plate.width = WIDTH; plate.height = HEIGHT;
  const backing = plate.getContext("2d");
  let previousScales = "", disposed = false, lastMinute = -1, clock = "";

  return {
    leaveCockpit: display.leaveCockpit,
    face: { get canvas() { return display.canvas; }, corners, material, bounds },
    update(data: VehicleTelemetry, options: {
      compact?: boolean;
      units: "mph" | "kmh"; brightness: number; highContrast: boolean;
      trip?: string; door?: "open" | "locked" | "unlocked" | "moving";
    }, allowNewFace = true) {
      if (disposed) return;
      const power = displayPower(data), on = power === "on" || power === "running" || power === "cranking";
      const live = data.signal === "live" && on;
      material.color.setScalar(instrumentBrightness(options.brightness, on || !!options.door, options.highContrast));
      const config = data.config;
      const maxSpeed = speedFaceMax(config.speedMaxKph), maxRpm = rpmFaceMax(config.maxRpm);
      const redline = config.redlineRpm ?? 7500;
      const heat = instrumentFraction(config.overheatC, config.minTempC, config.criticalC) ?? 1;
      const compact = !!options.compact;
      const scales = [maxSpeed, maxRpm, redline, heat, compact].join("/");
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
      const clockVisible = on && !door && !trip && (!compact || (live && !flags && !absOff && !tracOff));
      const minute = clockVisible ? Math.floor(Date.now() / 60000) : 0;
      // The compact speed readout is digital. Only the close-up speed needle
      // moves between integer readings. All other analog inputs stay precise.
      const key = [scales, on, live, compact ? value : speed, rpm, gear, mode, sport, minute, door,
        door ? undefined : trip, fuel, temp, flags, turn, absOff, tracOff, on ? options.units : undefined].join("/");
      const ctx = display.paint(live, key, allowNewFace);
      if (!ctx) return;

      // The printed face is static. Telemetry only repaints the moving parts
      // and readouts on the existing mesh.
      if (!backing || scales !== previousScales) {
        if (compact) drivingPlate(backing ?? ctx, maxRpm, redline);
        else paintScales(backing ?? ctx, maxSpeed, maxRpm, redline, heat);
        previousScales = scales;
      }
      ctx.resetTransform();
      if (backing) ctx.drawImage(plate, 0, 0);
      const unit = options.units === "mph" ? "MPH" : "KM/H";
      const alert = door === "open" || door === "moving";
      if (minute !== lastMinute) {
        lastMinute = minute;
        const now = new Date(minute * 60000);
        clock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      }
      const message = door ? { open: "DOOR OPEN", moving: "STOP FIRST", locked: "LOCKED", unlocked: "UNLOCKED" }[door]
        : trip ?? (on ? clock : "");
      if (compact) {
        drivingReadings(ctx, { speed: value, unit, gear, mode, rpm, fuel, temp, heat, maxRpm, redline, flags,
          absOff, tracOff, live, on, sport, message, notice: !!(door || trip), alert });
      } else {
        view(ctx, "speed");
        needle(ctx, 100, 100, speed === null ? null : speedAngle(Math.max(0, Math.min(maxSpeed, speed)), maxSpeed), 90);
        // Each telltale stays put when another warning switches on or off.
        speedLamps.forEach(([label, bit, color], i) => {
          if (flags & bit) text(ctx, label, 151, 73 + i * 18, 9, color);
        });
        view(ctx, "auxiliary");
        needle(ctx, 121, 79, fuel === null ? null : -fuel * Math.PI / 2, 60);
        needle(ctx, 121, 121, temp === null ? null : (1 - temp) * Math.PI / 2, 60);
        auxiliaryLamps.forEach(([label, bit, color], i) => {
          if (flags & bit) text(ctx, label, 47 + (i % 2) * 37, 59 + Math.floor(i / 2) * 14, 9, color);
        });
        if (absOff) text(ctx, "ABS OFF", 65, 129, 9, "#ffb956");
        if (tracOff) text(ctx, "TRAC OFF", 65, 142, 9, "#ffb956");

        view(ctx, "rpm");
        const tachAngle = rpm === null ? null : rpmAngle(rpm, maxRpm);
        needle(ctx, 100, 100, tachAngle, 90);
        if (tachAngle !== null) mark(ctx, 100, 100, tachAngle, 65, 90, 3.2, "#ea3b1f");
        // Keep the moving needle behind the LCD and the tip on the printed band.
        ctx.fillStyle = alert ? "#500d05" : on || door ? "#211105" : "#120c08";
        ctx.fillRect(49, 139, 102, 26);
        if (message) text(ctx, message, 100, 152, door ? 17 : trip ? 15 : 19, alert ? "#fff6dc" : "#ffca77", false, 98);
        if (sport) {
          ctx.fillStyle = "#060e0b"; ctx.fillRect(41, 106, 118, 28);
          text(ctx, "VSC SPORT", 100, 120, 25, sportGreen, false, 115);
        }
        ctx.fillStyle = on ? "#211105" : "#120c08";
        ctx.save();
        ctx.beginPath(); ctx.arc(100, 100, 65, 0, 2 * Math.PI); ctx.clip();
        ctx.fillRect(52, 44, 96, 47);
        ctx.fillStyle = "#080b10"; ctx.fillRect(114, 44, 2, 47);
        ctx.restore();
        if (on) {
          const lcd = "#ffbc56";
          text(ctx, value, 84, 66, 39, "#ffe9b4", false, 55);
          text(ctx, unit, 84, 85, 12, lcd);
          text(ctx, gear, 131, 66, 37, lcd, false, 27);
          text(ctx, mode, 131, 85, 11, lcd);
          if (!live) text(ctx, "SIGNAL —", 100, 131, 10, "#e5a45d");
        }
      }
      view(ctx, "rpm");
      if (turn & VehicleFlags.BLINKER_LEFT) text(ctx, "◀", 6, 33, 19, "#76e892");
      if (turn & VehicleFlags.BLINKER_RIGHT) text(ctx, "▶", 194, 33, 19, "#76e892");
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mesh.geometry = sourceGeometry; mesh.material = sourceMaterial;
      if (sourceDynamic === undefined) delete mesh.userData.dynamic;
      else mesh.userData.dynamic = sourceDynamic;
      geometry.dispose(); material.dispose(); display.dispose();
      plate.width = plate.height = 1;
    },
  };
}
