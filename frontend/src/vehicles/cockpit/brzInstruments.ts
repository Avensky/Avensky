import { CanvasTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial, SRGBColorSpace, type Object3D } from "three";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { displayPower, instrumentBrightness } from "../../ui/Dashboard/dashboardModel";
import { ClusterFlags } from "../../store/telemetry/clusterMasks";
import { VehicleFlags } from "../../store/input/protocol/inputMasks";

const WIDTH = 1024, HEIGHT = 512;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const instrumentFraction = (value: number | null, min: number, max: number) =>
  value !== null && Number.isFinite(value) && max > min ? clamp((value - min) / (max - min)) : null;

/** Replace only the authored gauge face, retaining its real geometry and trim.
 * UVs are measured from that face, so the dials remain attached through camera,
 * chassis and alignment changes. No screen-space duplicate is required. */
export function prepareBrzInstruments(root: Object3D) {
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
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new MeshBasicMaterial({ map: texture, toneMapped: false });
  mesh.geometry = geometry; mesh.material = material;
  mesh.userData.dynamic = true;
  let previous = "";
  let disposed = false;

  function text(value: string, x: number, y: number, size: number, color = "#ecebe6") {
    ctx!.fillStyle = color; ctx!.font = `600 ${size}px system-ui, sans-serif`;
    ctx!.textAlign = "center"; ctx!.textBaseline = "middle"; ctx!.fillText(value, x, y);
  }
  function dial(x: number, y: number, radius: number, maximum: number, major: number, value: number | null, light = false) {
    const ink = light ? "#1a1b1b" : "#dededa";
    ctx!.fillStyle = light ? "#e5e3dc" : "#101214";
    ctx!.beginPath(); ctx!.arc(x, y, radius, 0, Math.PI * 2); ctx!.fill();
    const steps = Math.round(maximum / major) * 5;
    for (let i = 0; i <= steps; i++) {
      const angle = Math.PI * .75 + i / steps * Math.PI * 1.5;
      const big = i % 5 === 0, r = radius * .91;
      ctx!.strokeStyle = ink; ctx!.lineWidth = big ? 4 : 2;
      ctx!.beginPath(); ctx!.moveTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
      const tick = radius * (big ? .095 : .043);
      ctx!.lineTo(x + Math.cos(angle) * (r - tick), y + Math.sin(angle) * (r - tick)); ctx!.stroke();
      if (big) text(String(Math.round(i / steps * maximum)), x + Math.cos(angle) * radius * .71, y + Math.sin(angle) * radius * .71, Math.round(radius * .118), ink);
    }
    const fraction = instrumentFraction(value, 0, maximum);
    if (fraction !== null) needle(x, y, radius * .77, fraction);
  }
  function needle(x: number, y: number, length: number, fraction: number) {
    const angle = Math.PI * .75 + fraction * Math.PI * 1.5;
    ctx!.strokeStyle = "#ff873b"; ctx!.lineWidth = 6;
    ctx!.beginPath(); ctx!.moveTo(x, y); ctx!.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length); ctx!.stroke();
    ctx!.fillStyle = "#24272a"; ctx!.beginPath(); ctx!.arc(x, y, 10, 0, Math.PI * 2); ctx!.fill();
  }
  function smallGauge(x: number, y: number, fraction: number | null, label: string, low: string, high: string) {
    ctx!.strokeStyle = "#c1c5c3"; ctx!.lineWidth = 3;
    ctx!.beginPath(); ctx!.arc(x, y, 67, Math.PI * .75, Math.PI * 2.25); ctx!.stroke();
    text(low, x - 59, y + 61, 21); text(high, x + 59, y + 61, 21); text(label, x, y - 35, 20);
    if (fraction !== null) needle(x, y, 61, fraction);
    else text("—", x, y + 25, 27);
  }
  return {
    update(data: VehicleTelemetry, options: { units: "mph" | "kmh"; brightness: number; highContrast: boolean }) {
      if (disposed) return;
      const power = displayPower(data), on = power === "on" || power === "running" || power === "cranking";
      const live = data.signal === "live" && on;
      const key = JSON.stringify([data.signal, power, data.speedKph, data.rpm, data.gear, data.fuelLiters, data.tempC,
        data.clusterMask, data.vehicleMask, data.cockpitMask, data.absEnabled, data.tcsEnabled, data.config, options]);
      if (key === previous) return;
      previous = key;
      ctx.fillStyle = "#0d1012"; ctx.fillRect(0, 0, WIDTH, HEIGHT);
      const maxSpeed = options.units === "mph" ? 160 : 260;
      const speed = live && data.speedKph !== null && Number.isFinite(data.speedKph)
        ? data.speedKph / (options.units === "mph" ? 1.609344 : 1) : null;
      // The source face has a curved left shoulder and a lower center cutout.
      // Keep the complete speed scale clear of both that edge and the large
      // white tach face; an oversized left dial loses its high-speed ticks.
      dial(150, 300, 140, maxSpeed, 20, speed);
      text(options.units === "mph" ? "MPH" : "KM/H", 150, 260, 20);
      smallGauge(847, 173, live && data.config.fuelCapacityLiters ? instrumentFraction(data.fuelLiters, 0, data.config.fuelCapacityLiters) : null, "FUEL", "E", "F");
      smallGauge(847, 372, live ? instrumentFraction(data.tempC, data.config.minTempC, data.config.criticalC) : null, "COOLANT", "C", "H");
      dial(512, 256, 225, 9, 1, live && data.rpm !== null ? data.rpm / 1000 : null, true);
      text("RPM × 1000", 512, 173, 24, "#1c1f21");
      ctx.fillStyle = "#20190e"; ctx.fillRect(482, 288, 204, 95);
      text(speed === null ? "—" : String(Math.round(speed)), 584, 333, 68, on ? "#ffd697" : "#433b30");
      text(options.units === "mph" ? "MPH" : "KM/H", 584, 367, 20, on ? "#ffd697" : "#433b30");
      ctx.fillStyle = "#20190e"; ctx.fillRect(425, 396, 196, 57);
      const park = data.cockpitMask !== null && Boolean(data.cockpitMask & 64) && ((data.cockpitMask >>> 7) & 15) === 8;
      const gear = !live ? "—" : park ? "P" : data.gear === null ? "—" : data.gear === -1 ? "R" : data.gear === 0 ? "N" : String(data.gear);
      text(`GEAR  ${gear}`, 523, 426, 36, on ? "#ffd697" : "#433b30");
      if (live) {
        if (data.vehicleMask & (VehicleFlags.BLINKER_LEFT | VehicleFlags.HAZARDS)) text("◀", 415, 211, 27, "#369953");
        if (data.vehicleMask & (VehicleFlags.BLINKER_RIGHT | VehicleFlags.HAZARDS)) text("▶", 609, 211, 27, "#369953");
        const lamps = [
          ["HI", ClusterFlags.HIGH_BEAM, "#5696ff"], ["DOOR", ClusterFlags.DOOR_OPEN, "#ff6656"],
          ["CRUISE", ClusterFlags.CRUISE_ON, "#7adb8b"], ["TIRES", ClusterFlags.TIRE_PRESSURE_LOW, "#ffb956"],
          ["EPS", ClusterFlags.EPS_WARNING, "#ffb956"], ["OIL", ClusterFlags.LOW_OIL, "#ff6656"],
          ["BATT", ClusterFlags.LOW_BATTERY, "#ff6656"], ["CHECK", ClusterFlags.ENGINE_WARNING, "#ffb956"],
          ["BELT", ClusterFlags.SEATBELT, "#ff6656"], ["BRAKE", ClusterFlags.PARK_BRAKE, "#ff6656"],
          ["SLIP", ClusterFlags.TRACTION_ACTIVE, "#ffb956"], ["FOG", ClusterFlags.FOG_LIGHT, "#7adb8b"],
          ["FUEL", ClusterFlags.LOW_FUEL, "#ffb956"],
        ] as const;
        const lit = lamps.filter(([, bit]) => data.clusterMask !== null && Boolean(data.config.clusterFields & bit) && Boolean(data.clusterMask & bit));
        lit.forEach(([label, , color], i) => text(label, 75 + (i % 3) * 80, 323 + Math.floor(i / 3) * 25, 17, color));
        if (!data.absEnabled) text("ABS OFF", 850, 479, 17, "#ffb956");
        if (!data.tcsEnabled) text("TRAC OFF", 850, 499, 17, "#ffb956");
      }
      if (on && data.signal !== "live") text("SIGNAL —", 512, 453, 20, "#e5a45d");
      material.color.setScalar(instrumentBrightness(options.brightness, on, options.highContrast));
      texture.needsUpdate = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mesh.geometry = sourceGeometry; mesh.material = sourceMaterial;
      if (sourceDynamic === undefined) delete mesh.userData.dynamic;
      else mesh.userData.dynamic = sourceDynamic;
      geometry.dispose(); material.dispose(); texture.dispose();
    },
  };
}
