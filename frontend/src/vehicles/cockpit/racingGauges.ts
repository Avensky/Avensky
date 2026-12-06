import {
  BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry,
  Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, TorusGeometry, Vector3,
  type CanvasTexture, type Frustum, type Material, type Object3D, type WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";
import { displayPower, instrumentBrightness } from "../../ui/Dashboard/dashboardModel";
import { swiftShaderContext } from "../../world/forwardBoxDraw.ts";
import { brzDisplayMaterial, brzDisplayTexture } from "./brzDisplayMaterial";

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

/** At the seated eye each pod is about 44 pixels wide. Keep the two lines
 * inside the pointer sweep. The expanded console carries the long captions. */
function drawFace(context: CanvasRenderingContext2D, kind: GaugeKind, percent: number | null, active: boolean) {
  const x = 256, y = 256, radius = 223;
  const start = Math.PI * .75, sweep = Math.PI * 1.5;
  const ink = "#05090d";
  context.fillStyle = ink;
  context.fillRect(0, 0, 512, 512);
  context.beginPath();
  context.arc(x, y, radius, start, start + sweep);
  context.strokeStyle = "#3e4e5a";
  context.lineWidth = 18;
  context.stroke();
  if (percent !== null && percent > 0) {
    context.beginPath();
    context.arc(x, y, radius, start, start + sweep * percent / 100);
    context.strokeStyle = COLORS[kind];
    context.stroke();
  }
  // Quarter marks are still distinct when the track is only 1–2 pixels thick.
  for (let i = 0; i <= 4; i++) {
    const angle = start + sweep * i / 4;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    context.beginPath();
    context.moveTo(x + cos * 238, y + sin * 238);
    context.lineTo(x + cos * 200, y + sin * 200);
    context.strokeStyle = "#f3f7fa";
    context.lineWidth = 12;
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
  context.fillStyle = active ? ink : COLORS[kind];
  context.fillText(TITLES[kind], x, 200, 216);
  context.fillStyle = percent === null ? "#a5b5c0" : "#ffffff";
  context.font = "bold 168px Arial, sans-serif";
  context.fillText(percent === null ? "—" : `${percent}%`, x, 348, 310);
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
  const rimMaterial = ownMaterial(new MeshStandardMaterial({ color: "#818a91", roughness: .32, metalness: .82 }));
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
    const x = RACING_GAUGE_LAYOUT.center[0] + (1 - i) * RACING_GAUGE_LAYOUT.spacing;
    const pod = new Group();
    pod.name = `racing-gauge-${kind}`;
    pod.userData.racingGauge = kind;
    pod.position.set(x, RACING_GAUGE_LAYOUT.center[1], RACING_GAUGE_LAYOUT.center[2]);
    pod.rotation.set(RACING_GAUGE_LAYOUT.tilt, Math.PI, 0);
    pod.updateMatrix();
    const top = .865, base = RACING_GAUGE_LAYOUT.deckY[i] + .003;
    const footZ = RACING_GAUGE_LAYOUT.footZ;
    shells.push(
      new BoxGeometry(.042, .006, .04).translate(x, RACING_GAUGE_LAYOUT.deckY[i] + .002, footZ),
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
    return { kind, index: i, pod, canvas, context, texture, faceMaterial, face, needleMaterial, needle, standby: undefined as CanvasTexture | undefined, drawing: "", fraction: null as number | null };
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
    pods[2].pod.localToWorld(new Vector3(r, r, .002)),
    pods[0].pod.localToWorld(new Vector3(-r, -r, .002)),
    pods[2].pod.localToWorld(new Vector3(r, -r, .002)),
  ].map(point => root.worldToLocal(point));
  let illumination = -1, disposed = false;
  let waitingFrames = 0, attempted = 0, warmRenderer: WebGLRenderer | undefined;
  let unregister: (() => void) | undefined;
  function clearStandbys() {
    unregister?.(); unregister = undefined;
    for (const pod of pods) {
      if (!pod.standby) continue;
      pod.faceMaterial.map = pod.texture;
      pod.standby.dispose();
      pod.standby.image.width = pod.standby.image.height = 1;
      pod.standby = undefined;
    }
    warmRenderer = undefined; waitingFrames = attempted = 0;
  }
  function prepareRecovery(renderer: WebGLRenderer, defeated: boolean) {
    if (disposed) return;
    if (warmRenderer && warmRenderer !== renderer) clearStandbys();
    if (!defeated) { waitingFrames = 0; return; }
    // Give the first wreck frame to the crash presentation. Upload at most one
    // immutable face on alternate subsequent, authoritatively defeated frames.
    if (attempted >= 2 || ++waitingFrames % 2 !== 0) return;
    const capability = swiftShaderContext(renderer);
    if (!capability) return;
    if (!capability.enabled) { attempted = 2; return; }
    if (!unregister) {
      warmRenderer = renderer;
      capability.release.add(clearStandbys);
      unregister = () => capability.release.delete(clearStandbys);
    }
    const kind = attempted++ === 0 ? "hp" : "nos";
    const pod = pods.find(pod => pod.kind === kind)!;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawFace(ctx, kind, 100, false);
    const standby = brzDisplayTexture(canvas);
    let uploaded = false;
    standby.onUpdate = () => { uploaded = true; };
    try { renderer.initTexture(standby); }
    catch { /* The normal live face remains available when upload fails. */ }
    standby.onUpdate = null;
    if (uploaded && capability.enabled) pod.standby = standby;
    else { standby.dispose(); canvas.width = canvas.height = 1; }
  }
  return {
    group, gaugeCorners, faces, prepareRecovery,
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
        const percent = value === null ? null : Math.round(value * 100);
        const active = pod.kind === "nos" && value !== null && readings.boostActive;
        const drawing = `${percent}:${active}`;
        // Leave the last painted key intact until the face returns. Needles
        // and brightness still follow the current reading on every frame.
        if (drawing !== pod.drawing && pod.context && (!view || view.podInView(pod.index))) {
          pod.drawing = drawing;
          drawFace(pod.context, pod.kind, percent, active);
          pod.texture.needsUpdate = true; // remains ready for fallback and context recovery
        }
        pod.faceMaterial.map = pod.standby && percent === 100 && !active && pod.drawing === drawing
          ? pod.standby : pod.texture;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearStandbys();
      group.removeFromParent();
      group.clear();
      textures.forEach(texture => texture.dispose());
      materials.forEach(material => material.dispose());
      geometries.forEach(geometry => geometry.dispose());
      canvases.forEach(canvas => { canvas.width = canvas.height = 1; });
    },
  };
}
