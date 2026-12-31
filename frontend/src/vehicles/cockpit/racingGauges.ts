import { linePressure } from "../nitrousInventory.ts";
import {
  BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry,
  Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, TorusGeometry, Vector3,
  type CanvasTexture, type Frustum, type Material, type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { displayPower, gaugeAlerts, GaugeAlert, instrumentBrightness, RESERVE } from "../../ui/Dashboard/dashboardModel";
import { brzDisplayMaterial } from "./brzDisplayMaterial";

export type RacingGaugePlacement = "console";
export type RacingGaugeHealth = { hp: number; max: number } | null;
export type RacingGaugeOptions = {
  placement: RacingGaugePlacement;
  combatAllowed: boolean;
  /** Validated current local entity health. Never inferred from mechanical condition. */
  health?: RacingGaugeHealth;
  brightness: number;
  highContrast?: boolean;
  visible?: boolean;
};
const KINDS = ["nos", "hp", "ult", "temp"] as const;
type GaugeKind = typeof KINDS[number] | "fuel" | "condition";
const COLORS = { nos: "#7de6ff", hp: "#ffd28b", condition: "#ffd28b", ult: "#c6a9ff", fuel: "#9df2c2", temp: "#ffae80" };
const TITLES = { nos: "NOS", hp: "HP", condition: "COND", ult: "ULT", fuel: "FUEL", temp: "TEMP" };
const FACE_RADIUS = .045;
const BODY_DEPTH = .034;
/** Measured against the complete BRZ's original center vents (top y=.84865).
 * +X is driver left, +Z forward. Separate pods sit above the vents, with small
 * feet on the original dash; no fascia or fake louvres cover the authored ones. */
export const RACING_GAUGE_LAYOUT = {
  center: [.001, .897, .418],
  radius: FACE_RADIUS,
  outerRadius: .049,
  tilt: Math.atan(.2),
  spacing: .104,
  footZ: .444,
  // Surface samples at each foot center and its 42 × 40 mm perimeter on
  // Mesh119_black1_0. The outer shoulders drop away from the vent crown.
  deckY: [.81465, .83808, .83785, .80739],
  slopeX: [-.406, -.12, .119, .377],
  slopeZ: [-.106, -.159, -.16, -.142],
} as const;

function fraction(value: number | null | undefined) {
  return value !== null && value !== undefined && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : null;
}

/** HP reads car condition in unarmed road rooms and authoritative combat HP in
 * eligible matches. Unknown match health stays unknown; room capability never
 * installs weapons or grants an ultimate. */
export function racingGaugeReadings(data: VehicleTelemetry, combatAllowed: boolean, health?: RacingGaugeHealth) {
  const power = displayPower(data);
  const powered = power === "on" || power === "cranking" || power === "running";
  const live = powered && data.signal === "live";
  const combatHp = health && Number.isFinite(health.hp) && Number.isFinite(health.max) && health.max > 0
    ? fraction(health.hp / health.max) : null;
  const { fuelCapacityLiters, minTempC, criticalC } = data.config;
  const temperature = live && data.tempC !== null && Number.isFinite(data.tempC) ? data.tempC : null;
  return {
    powered,
    nos: live ? fraction(data.boostFraction) : null,
    hp: live ? combatAllowed ? combatHp : fraction(data.conditionFraction) : null,
    ult: live && combatAllowed ? fraction(data.ultimateFraction) : null,
    hpSource: combatAllowed ? "combat" : "condition",
    temperature,
    temp: temperature !== null && criticalC > minTempC ? fraction((temperature - minTempC) / (criticalC - minTempC)) : null,
    fuel: live && data.fuelLiters !== null && fuelCapacityLiters !== null && fuelCapacityLiters > 0
      ? fraction(data.fuelLiters / fuelCapacityLiters) : null,
    boostActive: live && data.boostActive,
  };
}

function podFinish(ctx: CanvasRenderingContext2D) {
  const face = ctx.createRadialGradient(256, 205, 0, 256, 256, 256);
  face.addColorStop(0, "#1d2933");
  face.addColorStop(.73, "#080e15");
  face.addColorStop(.92, "#111a22");
  face.addColorStop(1, "#020409");
  const rim = ctx.createLinearGradient(160, 0, 352, 512);
  rim.addColorStop(0, "#d6dce1"); rim.addColorStop(.2, "#89949b");
  rim.addColorStop(.46, "#3c474f"); rim.addColorStop(.72, "#88959e"); rim.addColorStop(1, "#e4ecf1");
  return { face, rim };
}

/** At the seated eye each pod is about 44 pixels wide. Keep the two lines
 * inside the pointer sweep. The expanded console carries the long captions. */
function drawFace(context: CanvasRenderingContext2D, finish: ReturnType<typeof podFinish>,
  kind: GaugeKind, percent: number | null, reading: string, active: boolean, warning: boolean,
  { minTempC, overheatC, criticalC }: VehicleTelemetry["config"]) {
  const x = 256, y = 256, radius = 223;
  const start = Math.PI * .75, sweep = Math.PI * 1.5;
  const ink = "#05090d", accent = warning ? "#ff674f" : COLORS[kind];
  context.fillStyle = finish.face;
  context.fillRect(0, 0, 512, 512);
  context.beginPath();
  context.arc(x, y, 249, 0, 2 * Math.PI);
  context.strokeStyle = finish.rim;
  context.lineWidth = 9;
  context.stroke();
  context.beginPath();
  context.arc(x, y, radius, start, start + sweep);
  context.strokeStyle = "#3e4e5a";
  context.lineWidth = 18;
  context.stroke();
  if (percent !== null && percent > 0) {
    context.beginPath();
    context.arc(x, y, radius, start, start + sweep * percent / 100);
    context.strokeStyle = accent;
    context.stroke();
  }
  if (kind === "fuel" || kind === "temp") {
    const heat = fraction((overheatC - minTempC) / (criticalC - minTempC)) ?? 1;
    context.beginPath();
    context.arc(x, y, 209, kind === "fuel" ? start : start + sweep * heat, start + sweep * (kind === "fuel" ? RESERVE : 1));
    context.lineWidth = 6;
    context.strokeStyle = "#f45f49";
    context.stroke();
  }
  // Batch the fine dividers and the five bright quarter marks by ink.
  for (const major of [false, true]) {
    const inner = major ? 196 : 218;
    context.beginPath();
    for (let i = 0; i <= 40; i++) {
      if ((i % 10 === 0) !== major) continue;
      const angle = start + sweep * i / 40;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      context.moveTo(x + cos * 238, y + sin * 238);
      const reach = !major && i % 5 === 0 ? 208 : inner;
      context.lineTo(x + cos * reach, y + sin * reach);
    }
    context.strokeStyle = major ? "#f3f7fa" : "#b5c7d3";
    context.lineWidth = major ? 10 : 3;
    context.stroke();
  }
  if (active) {
    // Invert the NOS badge during boost without adding another line of text.
    context.fillStyle = COLORS.nos;
    context.beginPath();
    context.arc(184, 161, 51, Math.PI / 2, Math.PI * 1.5);
    context.arc(328, 161, 51, -Math.PI / 2, Math.PI / 2);
    context.fill();
  }
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.font = "bold 112px Arial, sans-serif";
  context.fillStyle = active ? ink : accent;
  context.fillText(TITLES[kind], x, 200, 216);
  context.fillStyle = percent === null ? "#a5b5c0" : warning ? accent : "#ffffff";
  context.font = "bold 168px Arial, sans-serif";
  context.fillText(reading, x, 348, 310);
  context.font = "bold 38px Arial, sans-serif";
  context.fillStyle = "#bdcbd2";
  if (kind === "nos" && percent !== null) {
    context.fillText(linePressure(percent/100,active) + " PSI", x, 439, 208);
    return;
  }
  context.fillText(kind === "temp" ? String(Math.round(minTempC)) : kind === "fuel" ? "E" : "0", 174, 439, 74);
  context.fillText(kind === "temp" ? String(Math.round(criticalC)) : kind === "fuel" ? "F" : "100", 338, 439, 74);
}

type GaugeView = {
  readonly revision: number;
  readonly frustum: Frustum | undefined;
  podInView(index: number): boolean;
};

// Keep each fixed part's original culling sphere. Trim whole parts from either
// end of the index buffer on head turns without copying or uploading vertices.
function hardwareBatch(parts: BufferGeometry[], material: Material) {
  let offset = 0;
  const spans = parts.map(part => {
    part.computeBoundingSphere();
    const start = offset;
    offset += part.index!.count;
    return { start, end: offset, sphere: part.boundingSphere! };
  });
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  const mesh = new Mesh(geometry, material);
  return {
    mesh,
    fit(frustum?: Frustum) {
      let first = 0, last = spans.length - 1;
      if (frustum) {
        while (first <= last && !frustum.intersectsSphere(spans[first].sphere)) first++;
        while (last > first && !frustum.intersectsSphere(spans[last].sphere)) last--;
      }
      mesh.visible = first <= last;
      if (mesh.visible) geometry.setDrawRange(spans[first].start, spans[last].end - spans[first].start);
    },
  };
}

/** Owned physical pods for the local full-detail car. Reads shared telemetry;
 * adds no input owner, subscription or timer, and never changes source vents. */
export function prepareRacingGauges(root: Object3D) {
  const group = new Group();
  group.name = "racing-gauges";
  group.visible = false;
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures: CanvasTexture[] = [];
  const canvases: HTMLCanvasElement[] = [];
  const ownGeometry = <T extends BufferGeometry>(value: T) => { geometries.add(value); return value; };
  const ownMaterial = <T extends Material>(value: T) => { materials.add(value); return value; };
  const bodyMaterial = ownMaterial(new MeshStandardMaterial({ color: "#111820", roughness: .72, metalness: .18 }));
  const rimMaterial = ownMaterial(new MeshStandardMaterial({ color: "#aab4bb", roughness: .41, metalness: .72 }));
  const shells: BufferGeometry[] = [], rims: BufferGeometry[] = [];
  const faceGeometry = ownGeometry(new CircleGeometry(FACE_RADIUS, 64));
  // A short real pointer follows the outer scale. It cannot cross the large
  // percentage in the center, even at half charge or in a hard steering turn.
  const needleGeometry = ownGeometry(new BufferGeometry());
  needleGeometry.setAttribute("position", new Float32BufferAttribute([
    -.0022, .033, 0, .0022, .033, 0, 0, .0432, 0,
  ], 3));
  needleGeometry.computeVertexNormals();
  const pods = KINDS.map((kind, i) => {
    const x = RACING_GAUGE_LAYOUT.center[0] + ((KINDS.length - 1) / 2 - i) * RACING_GAUGE_LAYOUT.spacing;
    const pod = new Group();
    pod.name = `racing-gauge-${kind}`;
    pod.userData.racingGauge = kind;
    pod.position.set(x, RACING_GAUGE_LAYOUT.center[1], RACING_GAUGE_LAYOUT.center[2]);
    pod.rotation.set(RACING_GAUGE_LAYOUT.tilt, Math.PI, 0);
    pod.updateMatrix();
    const top = .865, base = RACING_GAUGE_LAYOUT.deckY[i] + .003;
    const footZ = RACING_GAUGE_LAYOUT.footZ;
    shells.push(
      new BoxGeometry(.042, .006, .04)
        .applyMatrix4(new Matrix4().makeShear(RACING_GAUGE_LAYOUT.slopeX[i], 0, 0, 0, 0, RACING_GAUGE_LAYOUT.slopeZ[i]))
        .translate(x, RACING_GAUGE_LAYOUT.deckY[i], footZ),
      new BoxGeometry(.013, top - base, .017).translate(x, (top + base) / 2, footZ),
      new CylinderGeometry(.048, .043, BODY_DEPTH, 48).rotateX(Math.PI / 2)
        .translate(0, 0, -BODY_DEPTH / 2).applyMatrix4(pod.matrix),
    );
    rims.push(new TorusGeometry(.0468, .002, 8, 64).applyMatrix4(pod.matrix));
    group.add(pod);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    canvases.push(canvas);
    const context = canvas.getContext("2d");
    const { texture, material: faceMaterial } = brzDisplayMaterial(canvas);
    textures.push(texture);
    materials.add(faceMaterial);
    const needleMaterial = ownMaterial(new MeshBasicMaterial({ color: COLORS[kind], toneMapped: false, fog: false }));
    const face = new Mesh(faceGeometry, faceMaterial);
    const needle = new Mesh(needleGeometry, needleMaterial);
    face.position.z = .001;
    needle.position.z = .0018;
    needle.name = `racing-gauge-${kind}-needle`;
    needle.visible = false;
    pod.add(face, needle);
    return { kind, index: i, pod, canvas, context, finish: context && podFinish(context), texture, faceMaterial, face, needleMaterial, needle, drawing: "", fraction: null as number | null };
  });
  const hardware = [hardwareBatch(shells, bodyMaterial), hardwareBatch(rims, rimMaterial)];
  for (const { mesh } of hardware) {
    ownGeometry(mesh.geometry);
    group.add(mesh);
  }
  let lastView: GaugeView | undefined, revision = -1;
  root.add(group);
  group.traverse(object => { object.userData.dynamic = true; });
  root.updateWorldMatrix(true, true);
  // Projection metadata shares the physical face transforms. It cannot drift
  // when the model or vehicle chassis is scaled, turned or moved.
  const faces = pods.map(({ kind, canvas, face, needle }) => ({
    kind, canvas, face, needle, material: face.material,
    // Canvas bounds in model space, TL, TR, BL, BR, excluding the metal rim.
    corners: [
      new Vector3(-FACE_RADIUS, FACE_RADIUS, 0), new Vector3(FACE_RADIUS, FACE_RADIUS, 0),
      new Vector3(-FACE_RADIUS, -FACE_RADIUS, 0), new Vector3(FACE_RADIUS, -FACE_RADIUS, 0),
    ].map(point => root.worldToLocal(face.localToWorld(point))),
  }));
  const r = RACING_GAUGE_LAYOUT.outerRadius;
  const gaugeCorners = [
    pods[0].pod.localToWorld(new Vector3(-r, r, .002)),
    pods[pods.length - 1].pod.localToWorld(new Vector3(r, r, .002)),
    pods[0].pod.localToWorld(new Vector3(-r, -r, .002)),
    pods[pods.length - 1].pod.localToWorld(new Vector3(r, -r, .002)),
  ].map(point => root.worldToLocal(point));
  let illumination = -1, disposed = false;
  return {
    group, gaugeCorners, faces,
    update(data: VehicleTelemetry, options: RacingGaugeOptions, view?: GaugeView) {
      if (disposed) return;
      group.visible = options.visible !== false;
      if (!group.visible) return;
      if (lastView !== view || revision !== (view?.revision ?? -1)) {
        for (const batch of hardware) batch.fit(view?.frustum);
        lastView = view;
        revision = view?.revision ?? -1;
      }
      const readings = racingGaugeReadings(data, options.combatAllowed, options.health);
      const { minTempC, criticalC, overheatC } = data.config;
      const warnings = readings.powered && data.signal === "live"
        ? gaugeAlerts(readings.fuel, readings.temperature, minTempC, overheatC, criticalC, data.clusterMask ?? 0, data.resourceMask)
        : 0;
      const nextIllumination = instrumentBrightness(options.brightness, readings.powered, !!options.highContrast);
      if (nextIllumination !== illumination) {
        illumination = nextIllumination;
        for (const pod of pods) pod.faceMaterial.color.setScalar(illumination);
      }
      for (const pod of pods) {
        const kind = !options.combatAllowed && pod.kind === "ult" ? "fuel"
          : !options.combatAllowed && pod.kind === "hp" ? "condition" : pod.kind;
        const value = readings[kind === "condition" ? "hp" : kind];
        const warning = Boolean(kind === "temp" ? warnings & GaugeAlert.hot : kind === "fuel" && (warnings & GaugeAlert.reserve));
        pod.needleMaterial.color.set(warning ? "#ff674f" : COLORS[kind]).multiplyScalar(illumination);
        pod.needle.visible = value !== null;
        if (pod.fraction !== value) {
          pod.fraction = value;
          if (value !== null) pod.needle.rotation.z = Math.PI * (.75 - value * 1.5);
        }
        const percent = value === null ? null : Math.round(value * 100);
        const active = pod.kind === "nos" && value !== null && readings.boostActive;
        const reading = percent === null ? "—" : kind === "temp" && readings.temperature !== null
          ? `${Math.round(readings.temperature)}°C` : `${percent}%`;
        const scale = kind === "temp" ? `${minTempC}:${criticalC}:${overheatC}` : "";
        const drawing = `${kind}:${percent}:${reading}:${active}:${warning}:${scale}`;
        // Leave the last painted key intact until the face returns. Needles
        // and brightness still follow the current reading on every frame.
        if (drawing !== pod.drawing && pod.context && pod.finish && (!view || view.podInView(pod.index))) {
          pod.drawing = drawing;
          drawFace(pod.context, pod.finish, kind, percent, reading, active, warning, data.config);
          pod.texture.needsUpdate = true;
        }
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      group.clear();
      textures.forEach(texture => texture.dispose());
      materials.forEach(material => material.dispose());
      geometries.forEach(geometry => geometry.dispose());
      canvases.forEach(canvas => { canvas.width = canvas.height = 1; });
    },
  };
}
