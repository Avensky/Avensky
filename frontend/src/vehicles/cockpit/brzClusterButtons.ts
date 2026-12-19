import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3, type Object3D } from "three";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import type { BrzAction } from "./brzActions";
import { brzDisplayMaterial } from "./brzDisplayMaterial";

// Physical centers of the three caps immediately outboard of the BRZ cluster.
// Their faces slope up with the dash and yaw in toward the driver's seat.
const centers = [
  new Vector3(.529, .741, .410),
  new Vector3(.529, .726, .4065),
  new Vector3(.529, .711, .403),
] as const;
const labels = ["UNIT", "TRIP", "DIM", "STOP", "CLR"];
type Unit = "kmh" | "mph";

/** A trip belongs to this occupied vehicle. Ignore gaps in the feed and
 * recovery teleports. Speed is unsigned and includes distance in reverse. */
export function createBrzTrip() {
  let mode: "idle" | "recording" | "stopped" = "idle";
  let metres = 0, last = NaN, lastSpeed = 0;
  let lastX: number | null = null, lastZ: number | null = null;
  return {
    get mode() { return mode; },
    cycle() {
      mode = mode === "idle" ? "recording" : mode === "recording" ? "stopped" : "idle";
      if (mode === "idle") metres = 0;
      last = NaN;
    },
    sample(data: VehicleTelemetry, now: number) {
      const { speedKph, positionX: x, positionZ: z } = data;
      if (mode !== "recording" || data.signal !== "live" || speedKph === null ||
          !Number.isFinite(speedKph) || speedKph < 0 || !Number.isFinite(now)) {
        last = NaN;
        return;
      }
      const dt = now - last, speed = speedKph / 3.6;
      if (dt > 0 && dt <= .5) {
        const distance = (lastSpeed + speed) * .5 * dt;
        // X/Z are sampled on a different cadence than the render clock.
        const jump = x !== null && z !== null && lastX !== null && lastZ !== null &&
          Math.hypot(x - lastX, z - lastZ) > Math.max(8, Math.max(speed, lastSpeed) * (dt + .25) * 2);
        if (!jump) metres += distance;
      }
      last = now; lastSpeed = speed; lastX = x; lastZ = z;
    },
    read(unit: Unit) {
      if (mode === "idle") return undefined;
      const value = metres / (unit === "mph" ? 1609.344 : 1000);
      return `${mode === "recording" ? "TRIP" : "END"} ${value.toFixed(value < 100 ? 2 : 1)} ${unit === "mph" ? "MI" : "KM"}`;
    },
  };
}

export function prepareBrzClusterButtons(root: Object3D) {
  const cluster = root.getObjectByName("Mesh127__Color_A08_5_0");
  if (!(cluster instanceof Mesh) || cluster.geometry.getAttribute("position")?.count !== 144) return;
  const atlas = document.createElement("canvas");
  atlas.width = 512; atlas.height = 128 * labels.length;
  const ctx = atlas.getContext("2d");
  if (!ctx) return;
  // Both resting and actuated faces share a single immutable texture.
  for (let row = 0; row < labels.length; row++) {
    for (const down of [false, true]) {
      const x = down ? 256 : 0, y = row * 128;
      ctx.fillStyle = "#0b1016"; ctx.fillRect(x, y, 256, 128);
      ctx.fillStyle = down ? "#ffcb80" : "#707d89"; ctx.fillRect(x + 7, y + 8, 242, 110);
      ctx.fillStyle = down ? "#553111" : "#171d23"; ctx.fillRect(x + 12, y + 14, 232, 98);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = down ? "#ffe8c3" : row === 3 ? "#74ead2" : "#f1f6ff";
      ctx.font = "bold 74px system-ui, sans-serif";
      ctx.fillText(labels[row], x + 128, y + 65, 207);
    }
  }

  const geometry = new BufferGeometry();
  const position = new Float32BufferAttribute(new Float32Array(3 * 8 * 3), 3);
  const uv = new Float32BufferAttribute(new Float32Array(3 * 8 * 2), 2);
  const index: number[] = [];
  // Four beveled edges and an opaque face per cap, all in one draw.
  const trip = createBrzTrip();
  const until = [0, 0, 0], previous = [-1, -1, -1];
  let now = 0, stopped = false;
  function setCap(i: number, down: boolean, reduced: boolean) {
    const row = i !== 1 || trip.mode === "idle" ? i : trip.mode === "recording" ? 3 : 4;
    const state = row * 4 + (down ? reduced ? 1 : 2 : 0);
    if (previous[i] === state) return;
    previous[i] = state;
    const center = centers[i];
    for (let j = 0; j < 8; j++) {
      const back = j >= 4, right = j & 1, bottom = j & 2;
      const dx = (right ? -1 : 1) * (back ? .015 : .014);
      const dy = (bottom ? -1 : 1) * (back ? .0075 : .007);
      const dz = dy * .22 - dx * .12 + (back ? .012 : down && !reduced ? .0018 : 0);
      position.setXYZ(i * 8 + j, center.x + dx, center.y + dy, center.z + dz);
      uv.setXY(i * 8 + j, ((down ? 256 : 0) + (right ? 254 : 2)) / 512,
        1 - (row + (bottom ? .985 : .015)) / labels.length);
    }
    position.needsUpdate = uv.needsUpdate = true;
  }
  for (let i = 0; i < centers.length; i++) {
    setCap(i, false, false);
    const k = i * 8;
    index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    for (const [a, b] of [[0, 1], [1, 3], [3, 2], [2, 0]])
      index.push(k + a, k + b, k + a + 4, k + b, k + b + 4, k + a + 4);
  }
  geometry.setAttribute("position", position); geometry.setAttribute("uv", uv);
  geometry.setIndex(index);
  const { material, texture } = brzDisplayMaterial(atlas);
  const mesh = new Mesh(geometry, material);
  mesh.name = "driver-cluster-buttons"; mesh.userData.dynamic = true;
  mesh.visible = false; root.add(mesh);
  const actions: BrzAction[] = centers.map((point, i) => ({
    point, radius: .014, id: ["cluster-unit", "cluster-trip", "cluster-dim"][i],
    label: ["Toggle mph and km/h; hold for classic dual scale", "Start, stop or clear trip distance", "Cycle dashboard brightness"][i],
    activateHeld: i === 0 ? () => {
      if (stopped || !mesh.visible) return;
      until[i] = now + .16;
      const prefs = usePreferencesStore.getState();
      prefs.update({ frsAnalogScale: prefs.frsAnalogScale === "dual" ? "single" : "dual" });
    } : undefined,
    activate() {
      if (stopped || !mesh.visible) return;
      until[i] = now + .16;
      const prefs = usePreferencesStore.getState();
      if (i === 0) prefs.update({ speedUnit: prefs.speedUnit === "mph" ? "kmh" : "mph" });
      else if (i === 1) trip.cycle();
      else prefs.update({ dashboardBrightness: prefs.dashboardBrightness > .75 ? .65 : prefs.dashboardBrightness > .45 ? .35 : 1 });
    },
  }));
  return {
    actions,
    get trip() { return trip.read(usePreferencesStore.getState().speedUnit); },
    update(data: VehicleTelemetry, elapsedSeconds: number, driverView: boolean, reducedMotion: boolean) {
      if (stopped) return;
      trip.sample(data, elapsedSeconds);
      mesh.visible = driverView; now = elapsedSeconds;
      if (driverView) for (let i = 0; i < centers.length; i++) setCap(i, now < until[i], reducedMotion);
    },
    dispose() {
      if (stopped) return;
      stopped = true; mesh.removeFromParent();
      geometry.dispose(); material.dispose(); texture.dispose();
      atlas.width = atlas.height = 1;
    },
  };
}
