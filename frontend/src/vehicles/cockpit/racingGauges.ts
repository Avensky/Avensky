import {
  BufferGeometry, CanvasTexture, CircleGeometry, CylinderGeometry,
  Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, SRGBColorSpace, TorusGeometry,
  type Material, type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { displayPower } from "../../ui/Dashboard/dashboardModel";

export type RacingGaugePlacement = "console";
export type RacingGaugeOptions = {
  placement: RacingGaugePlacement;
  combatAllowed: boolean;
  brightness: number;
  visible?: boolean;
};
type GaugeKind = "special" | "car" | "nitrous";
const KINDS: GaugeKind[] = ["special", "car", "nitrous"];
const COLORS = { special: "#b896ff", car: "#f2bd72", nitrous: "#70d7ef" };
const TITLES = { special: "SPECIAL", car: "CAR", nitrous: "NITROUS" };
const FACE_RADIUS = .026; // 52 mm faces in the source BRZ's metre-scale frame.
const BODY_DEPTH = .004;
// Measured against Mesh119's center vent fascia in the complete BRZ source.
// +X is driver left, +Z forward. One shallow bezel follows the original stack's
// slope; the gauges sit in that bezel instead of pointing out of raised pods.
export const RACING_GAUGE_FASCIA = {
  center: [.001, .794, .379],
  width: .31,
  height: .074,
  depth: .010,
  tilt: Math.atan(.28),
  spacing: .063,
} as const;

function fraction(value: number | null) {
  return value !== null && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : null;
}

/** Resource meaning stays distinct: CAR is mechanical condition, not combat HP;
 * its small engine line is measured coolant temperature, never an HP estimate. */
export function racingGaugeReadings(data: VehicleTelemetry, combatAllowed: boolean) {
  const power = displayPower(data);
  const powered = power === "on" || power === "cranking" || power === "running";
  const live = powered && data.signal === "live";
  return {
    powered,
    special: live && combatAllowed ? fraction(data.ultimateFraction) : null,
    car: live ? fraction(data.conditionFraction) : null,
    nitrous: live ? fraction(data.boostFraction) : null,
    temperature: live && data.tempC !== null && Number.isFinite(data.tempC) ? data.tempC : null,
    boostActive: live && data.boostActive,
  };
}

function drawFace(
  context: CanvasRenderingContext2D, kind: GaugeKind, value: number | null,
  temperature: number | null, hot: boolean, boostActive: boolean,
) {
  const size = 256, x = 128, y = 122, radius = 106;
  context.clearRect(0, 0, size, size);
  context.fillStyle = "#080d13";
  context.fillRect(0, 0, size, size);
  context.beginPath();
  context.arc(x, y, radius, Math.PI * .75, Math.PI * 2.25);
  context.strokeStyle = "#303b49";
  context.lineWidth = 4;
  context.stroke();
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (let i = 0; i <= 20; i++) {
    const angle = Math.PI * (.75 + i / 20 * 1.5), major = i % 5 === 0;
    context.beginPath();
    context.moveTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    context.lineTo(x + Math.cos(angle) * (radius - (major ? 16 : 9)), y + Math.sin(angle) * (radius - (major ? 16 : 9)));
    context.strokeStyle = major ? "#d9e1eb" : "#6d7a89";
    context.lineWidth = major ? 3 : 2;
    context.stroke();
    if (i % 10 === 0) {
      context.fillStyle = "#bac5d1";
      context.font = "500 16px sans-serif";
      context.fillText(String(i * 5), x + Math.cos(angle) * 78, y + Math.sin(angle) * 78);
    }
  }
  context.font = "700 18px sans-serif";
  context.fillStyle = COLORS[kind];
  context.fillText(TITLES[kind], x, 84);
  context.fillStyle = value === null ? "#73808e" : "#edf3f7";
  context.font = "600 34px monospace";
  context.fillText(value === null ? "—" : `${Math.round(value * 100)}%`, x, 157);
  context.fillStyle = "#9aa8b7";
  context.font = "600 12px sans-serif";
  context.fillText(kind === "car" ? "CONDITION" : kind === "special" ? "CHARGE" : boostActive ? "ACTIVE" : "RESERVE", x, 185);
  if (kind === "car") {
    context.fillStyle = hot ? "#ff996e" : "#adb9c6";
    context.font = "600 13px sans-serif";
    context.fillText(`ENGINE ${temperature === null ? "—" : Math.round(temperature)}°C`, x, 211);
  }
}

/** Creates one owned, optional center-fascia insert. Call only for the local
 * full-detail BRZ. No listeners, telemetry subscription, or input owner is added.
 * The car's source geometry is never changed. All faces use shared telemetry. */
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
  const bodyMaterial = ownMaterial(new MeshStandardMaterial({ color: "#15191f", roughness: .78, metalness: .22 }));
  const rimMaterial = ownMaterial(new MeshStandardMaterial({ color: "#69727c", roughness: .3, metalness: .8 }));
  const ventMaterial = ownMaterial(new MeshStandardMaterial({ color: "#05080c", roughness: .96, metalness: 0 }));
  const fascia = new Group();
  fascia.name = "racing-gauges-console-fascia";
  fascia.position.fromArray(RACING_GAUGE_FASCIA.center);
  fascia.rotation.set(RACING_GAUGE_FASCIA.tilt, Math.PI, 0);
  const { width, height, depth } = RACING_GAUGE_FASCIA;
  const bezel = new Mesh(ownGeometry(new RoundedBoxGeometry(width, height, depth, 2, .004)), rimMaterial);
  const insert = new Mesh(ownGeometry(new RoundedBoxGeometry(width - .003, height - .003, depth, 2, .003)), bodyMaterial);
  insert.position.z = .0008;
  fascia.add(bezel, insert);
  // Small slotted vents share the same fascia and leave the face area between
  // them clear. These are visual details, with no nonfunctional climate UI.
  const ventGeometry = ownGeometry(new RoundedBoxGeometry(.039, .047, .002, 2, .004));
  const louvreGeometry = ownGeometry(new RoundedBoxGeometry(.035, .0025, .0015, 1, .0006));
  for (const x of [-.126, .126]) {
    const vent = new Mesh(ventGeometry, ventMaterial);
    vent.position.set(x, 0, depth / 2 + .0015);
    fascia.add(vent);
    for (let i = -2; i <= 2; i++) {
      const louvre = new Mesh(louvreGeometry, bodyMaterial);
      louvre.position.set(x, i * .008, depth / 2 + .003);
      fascia.add(louvre);
    }
  }
  group.add(fascia);
  const bodyGeometry = ownGeometry(new CylinderGeometry(.029, .027, BODY_DEPTH, 32));
  bodyGeometry.rotateX(Math.PI / 2);
  bodyGeometry.translate(0, 0, -BODY_DEPTH / 2);
  const rimGeometry = ownGeometry(new TorusGeometry(.0274, .0015, 6, 48));
  const faceGeometry = ownGeometry(new CircleGeometry(FACE_RADIUS, 48));
  const hubGeometry = ownGeometry(new CircleGeometry(.0027, 16));
  const needleGeometry = ownGeometry(new BufferGeometry());
  needleGeometry.setAttribute("position", new Float32BufferAttribute([
    -.0013, -.003, 0, .0013, -.003, 0, 0, .021, 0,
  ], 3));
  needleGeometry.computeVertexNormals();
  const pods = KINDS.map(kind => {
    const pod = new Group();
    pod.name = `racing-gauge-${kind}`;
    pod.userData.racingGauge = kind;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    canvases.push(canvas);
    const context = canvas.getContext("2d");
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    textures.push(texture);
    const faceMaterial = ownMaterial(new MeshBasicMaterial({ map: texture, toneMapped: false }));
    const needleMaterial = ownMaterial(new MeshBasicMaterial({ color: COLORS[kind], toneMapped: false }));
    const body = new Mesh(bodyGeometry, bodyMaterial);
    const rim = new Mesh(rimGeometry, rimMaterial);
    const face = new Mesh(faceGeometry, faceMaterial);
    const needle = new Mesh(needleGeometry, needleMaterial);
    const hub = new Mesh(hubGeometry, bodyMaterial);
    face.position.z = .001;
    needle.position.z = .002;
    hub.position.z = .0025;
    needle.name = `racing-gauge-${kind}-needle`;
    needle.visible = false;
    pod.add(body, rim, face, needle, hub);
    pod.position.z = depth / 2 + .001;
    fascia.add(pod);
    return { kind, pod, context, texture, faceMaterial, needleMaterial, needle, drawing: "", fraction: null as number | null };
  });

  root.add(group);
  let combat: boolean | null = null;
  let illumination = -1, disposed = false;

  return {
    group,
    update(data: VehicleTelemetry, options: RacingGaugeOptions) {
      if (disposed) return;
      group.visible = options.visible !== false;
      if (!group.visible) return;
      const readings = racingGaugeReadings(data, options.combatAllowed);
      if (combat !== options.combatAllowed) {
        combat = options.combatAllowed;
        for (let i = 0; i < pods.length; i++) {
          const { pod, kind } = pods[i];
          pod.visible = kind !== "special" || combat;
          pod.position.x = combat ? (i - 1) * RACING_GAUGE_FASCIA.spacing
            : kind === "car" ? -.036 : .036;
        }
      }
      const gain = Number.isFinite(options.brightness) ? Math.max(0, Math.min(1, options.brightness)) : 1;
      const nextIllumination = gain * (readings.powered ? 1 : .24);
      if (nextIllumination !== illumination) {
        illumination = nextIllumination;
        for (const pod of pods) {
          pod.faceMaterial.color.setScalar(illumination);
          pod.needleMaterial.color.set(COLORS[pod.kind]).multiplyScalar(illumination);
        }
      }
      for (const pod of pods) {
        if (!pod.pod.visible) continue;
        const value = readings[pod.kind];
        pod.needle.visible = value !== null;
        if (pod.fraction !== value) {
          pod.fraction = value;
          if (value !== null) pod.needle.rotation.z = Math.PI * (.75 - value * 1.5);
        }
        const temperature = pod.kind === "car" ? readings.temperature : null;
        const hot = temperature !== null && temperature >= data.config.overheatC;
        const active = pod.kind === "nitrous" && readings.boostActive;
        const drawing = `${value === null ? "?" : Math.round(value * 100)}:${temperature === null ? "?" : Math.round(temperature)}:${hot}:${active}`;
        if (drawing !== pod.drawing && pod.context) {
          pod.drawing = drawing;
          drawFace(pod.context, pod.kind, value, temperature, hot, active);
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
