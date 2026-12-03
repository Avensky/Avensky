import {
  BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, CylinderGeometry,
  Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, SRGBColorSpace, TorusGeometry, Vector3,
  type Material, type Object3D,
} from "three";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { displayPower, instrumentBrightness } from "../../ui/Dashboard/dashboardModel";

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
type GaugeKind = "nos" | "hp" | "ult";
const KINDS: GaugeKind[] = ["nos", "hp", "ult"];
const COLORS = { nos: "#7de6ff", hp: "#ffd28b", ult: "#c6a9ff" };
const TITLES = { nos: "NOS", hp: "HP", ult: "ULT" };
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
  deckY: [.831, .841, .829],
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
  return {
    powered,
    nos: live ? fraction(data.boostFraction) : null,
    hp: live ? combatAllowed ? combatHp : fraction(data.conditionFraction) : null,
    ult: live && combatAllowed ? fraction(data.ultimateFraction) : null,
    hpSource: combatAllowed ? "combat" : "condition",
    temperature: live && data.tempC !== null && Number.isFinite(data.tempC) ? data.tempC : null,
    boostActive: live && data.boostActive,
  };
}

function drawFace(context: CanvasRenderingContext2D, kind: GaugeKind, value: number | null, caption: string) {
  const size = 512, x = 256, y = 256, radius = 226;
  context.clearRect(0, 0, size, size);
  context.fillStyle = "#080c10";
  context.fillRect(0, 0, size, size);
  context.beginPath();
  context.arc(x, y, radius, Math.PI * .75, Math.PI * 2.25);
  context.strokeStyle = "#34434f";
  context.lineWidth = 6;
  context.stroke();
  if (value !== null && value > 0) {
    context.beginPath();
    context.arc(x, y, radius, Math.PI * .75, Math.PI * (.75 + value * 1.5));
    context.strokeStyle = COLORS[kind];
    context.lineWidth = 10;
    context.stroke();
  }
  for (let i = 0; i <= 10; i++) {
    const angle = Math.PI * (.75 + i / 10 * 1.5), major = i % 5 === 0;
    context.beginPath();
    context.moveTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    context.lineTo(x + Math.cos(angle) * (radius - (major ? 25 : 14)), y + Math.sin(angle) * (radius - (major ? 25 : 14)));
    context.strokeStyle = major ? "#f3f7fa" : "#879aa7";
    context.lineWidth = major ? 6 : 4;
    context.stroke();
  }
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "800 78px sans-serif";
  context.fillStyle = COLORS[kind];
  context.fillText(TITLES[kind], x, 166);
  context.fillStyle = value === null ? "#a5b5c0" : "#ffffff";
  context.font = "700 116px sans-serif";
  context.fillText(value === null ? "—" : `${Math.round(value * 100)}%`, x, 283);
  context.fillStyle = "#bccbd5";
  context.font = "700 29px sans-serif";
  context.fillText(caption, x, 374);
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
  const rimMaterial = ownMaterial(new MeshStandardMaterial({ color: "#818a91", roughness: .32, metalness: .82 }));
  const bodyGeometry = ownGeometry(new CylinderGeometry(.048, .043, BODY_DEPTH, 48));
  bodyGeometry.rotateX(Math.PI / 2);
  bodyGeometry.translate(0, 0, -BODY_DEPTH / 2);
  const rimGeometry = ownGeometry(new TorusGeometry(.0468, .002, 8, 64));
  const faceGeometry = ownGeometry(new CircleGeometry(FACE_RADIUS, 64));
  const bracketGeometry = ownGeometry(new BoxGeometry(1, 1, 1));
  // A short real pointer follows the outer scale. It cannot cross the large
  // percentage in the center, even at half charge or in a hard steering turn.
  const needleGeometry = ownGeometry(new BufferGeometry());
  needleGeometry.setAttribute("position", new Float32BufferAttribute([
    -.0022, .033, 0, .0022, .033, 0, 0, .0432, 0,
  ], 3));
  needleGeometry.computeVertexNormals();
  const pods = KINDS.map((kind, i) => {
    const x = RACING_GAUGE_LAYOUT.center[0] + (1 - i) * RACING_GAUGE_LAYOUT.spacing;
    const pod = new Group();
    pod.name = `racing-gauge-${kind}`;
    pod.userData.racingGauge = kind;
    pod.position.set(x, RACING_GAUGE_LAYOUT.center[1], RACING_GAUGE_LAYOUT.center[2]);
    pod.rotation.set(RACING_GAUGE_LAYOUT.tilt, Math.PI, 0);
    const foot = new Mesh(bracketGeometry, bodyMaterial);
    foot.name = `racing-gauge-${kind}-foot`;
    foot.scale.set(.042, .006, .04);
    foot.position.set(x, RACING_GAUGE_LAYOUT.deckY[i] + .002, RACING_GAUGE_LAYOUT.footZ);
    const stem = new Mesh(bracketGeometry, bodyMaterial);
    const top = .865, base = RACING_GAUGE_LAYOUT.deckY[i] + .003;
    stem.scale.set(.013, top - base, .017);
    stem.position.set(x, (top + base) / 2, RACING_GAUGE_LAYOUT.footZ);
    group.add(foot, stem, pod);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    canvases.push(canvas);
    const context = canvas.getContext("2d");
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    textures.push(texture);
    const faceMaterial = ownMaterial(new MeshBasicMaterial({ map: texture, toneMapped: false }));
    const needleMaterial = ownMaterial(new MeshBasicMaterial({ color: COLORS[kind], toneMapped: false }));
    const body = new Mesh(bodyGeometry, bodyMaterial);
    const rim = new Mesh(rimGeometry, rimMaterial);
    const face = new Mesh(faceGeometry, faceMaterial);
    const needle = new Mesh(needleGeometry, needleMaterial);
    face.position.z = .001;
    needle.position.z = .0018;
    needle.name = `racing-gauge-${kind}-needle`;
    needle.visible = false;
    pod.add(body, rim, face, needle);
    return { kind, pod, context, texture, faceMaterial, needleMaterial, needle, drawing: "", fraction: null as number | null };
  });
  root.add(group);
  group.traverse(object => { object.userData.dynamic = true; });
  root.updateWorldMatrix(true, true);
  // Projection metadata shares the physical face transforms. It cannot drift
  // when the model or vehicle chassis is scaled, turned or moved.
  const r = RACING_GAUGE_LAYOUT.outerRadius;
  const gaugeCorners = [
    pods[0].pod.localToWorld(new Vector3(-r, r, .002)),
    pods[2].pod.localToWorld(new Vector3(r, r, .002)),
    pods[0].pod.localToWorld(new Vector3(-r, -r, .002)),
    pods[2].pod.localToWorld(new Vector3(r, -r, .002)),
  ].map(point => root.worldToLocal(point));
  let illumination = -1, disposed = false;
  return {
    group, gaugeCorners,
    update(data: VehicleTelemetry, options: RacingGaugeOptions) {
      if (disposed) return;
      group.visible = options.visible !== false;
      if (!group.visible) return;
      const readings = racingGaugeReadings(data, options.combatAllowed, options.health);
      const nextIllumination = instrumentBrightness(options.brightness, readings.powered, !!options.highContrast);
      if (nextIllumination !== illumination) {
        illumination = nextIllumination;
        for (const pod of pods) {
          pod.faceMaterial.color.setScalar(illumination);
          pod.needleMaterial.color.set(COLORS[pod.kind]).multiplyScalar(illumination);
        }
      }
      for (const pod of pods) {
        const value = readings[pod.kind];
        pod.needle.visible = value !== null;
        if (pod.fraction !== value) {
          pod.fraction = value;
          if (value !== null) pod.needle.rotation.z = Math.PI * (.75 - value * 1.5);
        }
        const caption = pod.kind === "nos" ? readings.boostActive ? "ACTIVE" : "RESERVE"
          : pod.kind === "hp" ? options.combatAllowed ? "HEALTH" : "CONDITION"
          : options.combatAllowed ? "BUILDUP" : "UNAVAILABLE";
        const drawing = `${value === null ? "?" : Math.round(value * 100)}:${caption}`;
        if (drawing !== pod.drawing && pod.context) {
          pod.drawing = drawing;
          drawFace(pod.context, pod.kind, value, caption);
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
