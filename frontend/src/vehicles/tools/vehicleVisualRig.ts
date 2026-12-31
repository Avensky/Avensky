import {
  Box3,
  Group,
  Material,
  Mesh,
  Object3D,
  Quaternion,
  Vector3,
} from "three";
import { ae86Scale, seatFactoryHub } from "./factoryWheelFit.ts";
import { prepareSocketAxis, registerWheelHub } from "./wheelAxis.ts";

/** Place a detached clone in the GLB scene frame, including parent empties. */
export function restorePartTransform(part: Object3D, source: Object3D) {
  source.updateWorldMatrix(true, false);
  const world = source.matrixWorld.clone();
  part.removeFromParent();
  world.decompose(part.position, part.quaternion, part.scale);
  part.updateMatrix();
}

/** Compute the axle once at load time. An exported mesh origin may be offset
 * from the tire center. Keep imported transforms below a neutral physics hub. */
export function measuredWheelHub(tire: Object3D | undefined, rolling: Object3D[], fixed: Object3D[] = []) {
  const carrier = new Group();
  const spin = new Group();
  if (tire) {
    tire.updateWorldMatrix(true, true);
    const bounds = new Box3().setFromObject(tire, true);
    if (!bounds.isEmpty()) bounds.getCenter(carrier.position);
  }
  registerWheelHub(carrier);
  carrier.add(spin);
  for (const part of rolling) spin.attach(part);
  for (const part of fixed) carrier.attach(part);
  carrier.updateMatrix();
  return { carrier, spin, previewMatrix: carrier.matrix.clone() };
}

// Keep the raw Y for body alignment. The preview and live snapshot each
// compensate once for the smaller tire radius, in their own coordinate frame.
export function measuredAe86Hub(corner: string, wheel: Object3D, caliper?: Object3D) {
  const rig = measuredWheelHub(wheel, [wheel], caliper ? [caliper] : []);
  seatFactoryHub("ae86", corner, rig.carrier.position);
  rig.carrier.scale.set(...ae86Scale);
  const center = rig.carrier.position.clone();
  center.y *= ae86Scale[1];
  rig.previewMatrix.compose(center, rig.carrier.quaternion, rig.carrier.scale);
  return rig;
}

export type WheelCorner = "fl" | "fr" | "rl" | "rr";

// Snapshot "fl" is on +X (driver left when the nose is +Z). Socket exports
// and the Supra's geometry buckets use "fl" for -X. Swap IDs only at that boundary.
export function socketWheelIndex(id: string): number {
  switch (id.toLowerCase()) {
    case "fr": return 0;
    case "fl": return 1;
    case "rr": return 2;
    case "rl": return 3;
    default: return -1;
  }
}

export type WheelVisualAssembly = {
  /** Moves with suspension and steering, but does not spin. */
  carrier: Object3D;
  /** Tire, rim, nuts/trim and rotor children that spin around the axle. */
  spinner: Group;
  /** Imported carrier rotation retained as the model-specific correction. */
  restRotation: Quaternion;
  /** Optional imported axle in the carrier frame, for multipart wheel collections. */
  axleAxis?: Vector3;
};

export type WheelAssemblySpec = {
  model?: string;
  corner: WheelCorner;
  rootNames: readonly string[];
  isFixedPart?: (object: Object3D) => boolean;
};

const DEFAULT_STEERING_AXIS = new Vector3(0, 1, 0);
const DEFAULT_AXLE_AXIS = new Vector3(1, 0, 0);
const scratchBaseRotation = new Quaternion();
const scratchSteerRotation = new Quaternion();

function descendantCount(root: Object3D) {
  let count = 0;
  root.traverse(() => {
    count += 1;
  });
  return count;
}

/**
 * Finds the largest matching object. This handles exports where a wheel root
 * and its nested caliper mesh have the same name.
 */
export function findLargestNamedObject(
  root: Object3D,
  names: readonly string[]
) {
  const accepted = new Set(names.map((name) => name.toLowerCase()));
  const matches: Object3D[] = [];

  root.traverse((object) => {
    if (accepted.has(object.name.toLowerCase())) matches.push(object);
  });

  return (
    matches.sort((a, b) => descendantCount(b) - descendantCount(a))[0] ?? null
  );
}

function materialMatches(
  material: Material,
  object: Object3D,
  predicate: (materialName: string, objectName: string) => boolean
) {
  return predicate(material.name ?? "", object.name ?? "");
}

/**
 * Replaces only matching material slots. Multi-material window meshes keep
 * their surrounds, seals, lights and painted trim intact.
 */
export function applyDynamicMaterial(
  root: Object3D,
  replacement: Material,
  predicate: (materialName: string, objectName: string) => boolean
) {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;

    if (Array.isArray(object.material)) {
      object.material = object.material.map((material) =>
        materialMatches(material, object, predicate) ? replacement : material
      );
      return;
    }

    if (materialMatches(object.material, object, predicate)) {
      object.material = replacement;
    }
  });
}

/**
 * Extracts one imported wheel corner while preserving its world-space pose.
 * Fixed parts remain on the carrier; all other direct children are placed in
 * a rotating subgroup. Rotors intentionally spin, while calipers do not.
 */
export function extractWheelAssembly(
  visualRoot: Object3D,
  spec: WheelAssemblySpec
): WheelVisualAssembly | null {
  visualRoot.updateWorldMatrix(true, true);
  const carrier = findLargestNamedObject(visualRoot, spec.rootNames);
  if (!carrier) return null;

  carrier.updateWorldMatrix(true, true);
  const importedWorld = carrier.matrixWorld.clone();
  carrier.removeFromParent();
  importedWorld.decompose(carrier.position, carrier.quaternion, carrier.scale);
  carrier.updateMatrix();
  carrier.updateWorldMatrix(true, true);

  const spinner = new Group();
  spinner.name = `${spec.corner.toUpperCase()}_SPINNER`;
  carrier.add(spinner);
  carrier.updateWorldMatrix(true, true);

  const directChildren = [...carrier.children].filter(
    (child) => child !== spinner
  );

  for (const child of directChildren) {
    if (spec.isFixedPart?.(child)) continue;
    spinner.attach(child);
  }

  const axleAxis = prepareSocketAxis(carrier, spec.model ?? "", spec.corner);
  return {
    carrier,
    spinner,
    axleAxis,
    restRotation: carrier.quaternion.clone(),
  };
}

export function isBrakeCaliperPart(object: Object3D) {
  const name = object.name.toLowerCase();
  if (name.includes("calliper") || name.includes("caliper")) return true;

  let caliperMaterial = false;
  object.traverse((child) => {
    if (caliperMaterial || !(child instanceof Mesh)) return;
    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];
    caliperMaterial = materials.some((material) => {
      const materialName = material.name.toLowerCase();
      return (
        materialName.includes("calliper") ||
        materialName.includes("caliper")
      );
    });
  });
  return caliperMaterial;
}

export function applyBackendWheelPose(
  assembly: WheelVisualAssembly,
  position: readonly [number, number, number],
  baseRotation: readonly [number, number, number, number],
  steerAngle: number,
  spinAngle: number,
  steeringAxis = DEFAULT_STEERING_AXIS,
  axleAxis = assembly.axleAxis ?? DEFAULT_AXLE_AXIS
) {
  scratchBaseRotation.set(...baseRotation);
  scratchSteerRotation.setFromAxisAngle(steeringAxis, -steerAngle);

  assembly.carrier.position.set(...position);
  assembly.carrier.quaternion
    .copy(scratchBaseRotation)
    .multiply(scratchSteerRotation)
    .multiply(assembly.restRotation);
  assembly.spinner.quaternion.setFromAxisAngle(axleAxis, spinAngle);
}
