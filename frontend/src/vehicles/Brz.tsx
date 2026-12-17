import { usePilotRoadParts } from "./damage/usePilotRoadParts";
import {vehicleModelUrl} from './assetCatalog.ts';
import {brzWheelAxle} from "./tools/brzWheelAxle";
import { measuredWheelHub } from "./tools/vehicleVisualRig";
import { useLiveAppearance } from "./cosmetics/useLiveAppearance";
import { useVehicleVisualAlignment } from "../hooks/useVehicleVisualAlignment";
import { BrzDriverCockpit } from "./cockpit/BrzDriverCockpit";
// Brz.tsx

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import type { PropsWithChildren } from "react";
import {
  Group,
  Mesh,
  MathUtils,
  Quaternion,
  Vector3,
  Object3D,
} from "three";
import { updateVehicleGlass } from "./tools/vehicleMaterials";
import { useFrame } from "@react-three/fiber";
import { useAssetGLTF } from "../assets/useAssetGLTF";

import {
  useNetworkStore,
  useGameStore,
  useUIStore,
} from "../store";
import { useVehiclePhysicsInterpolator } from "../hooks/usePhysicsInterpolator";

const MODEL_PATH = vehicleModelUrl('brz');

// Use the exported asset transform beneath the backend body pose. There is
// no runtime body-height correction: road alignment belongs to the map data.

const BRZ_ROOT_NAME = "VEHICLE_ROOT";

// Support the original BRZ names and the newer naming convention used by the
// AE86 export. The first matching object is used for each wheel.
const BRZ_WHEEL_NAMES = {
  fr: ["WHEEL_FR", "Wheel_FR", "FR_WHEEL"],
  fl: ["WHEEL_FL", "Wheel_FL", "FL_WHEEL"],
  rr: ["WHEEL_RR", "Wheel_RR", "RR_WHEEL"],
  rl: ["WHEEL_RL", "Wheel_RL", "RL_WHEEL"],
} as const;

function findFirstNamedObject(
  root: Object3D,
  names: readonly string[],
): Object3D | null {
  for (const name of names) {
    const exact = root.getObjectByName(name);
    if (exact) return exact;
  }

  const lowerNames = new Set(names.map((name) => name.toLowerCase()));
  let match: Object3D | null = null;

  root.traverse((object) => {
    if (!match && lowerNames.has(object.name.toLowerCase())) {
      match = object;
    }
  });

  return match;
}

function extractWheel(root: Object3D, names: readonly string[]) {
  const wheel = findFirstNamedObject(root, names);
  if (!wheel) return null;

  let tire: Mesh | undefined, disc: Mesh | undefined;
  wheel.traverse(part => {
    const mesh=part as Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    if (/tyre|tire/i.test(mesh.material.name)) tire=mesh;
    if (/_EXT_Disc$/i.test(mesh.material.name)) disc=mesh;
  });
  const axle=brzWheelAxle(disc);
  return {carrier:measuredWheelHub(tire ?? wheel,[wheel]).carrier,axle};
}

type BrzProps = PropsWithChildren<{
  entityId?: string;
}>;

export const Brz = forwardRef<Group, BrzProps>(function Brz(
  { children, entityId },
  ref,
) {
  const { scene } = useAssetGLTF(MODEL_PATH); // Load the car model
  const isVehiclePreview = useUIStore(
    (state) =>
      state.screen === "sandbox_setup",
  );
  const vehicleGroupRef = useRef<Group>(null!); // Refs for car group
  const visualGroupRef = useRef<Group>(null!);

  // Allow parent components to access the car group ref
  const glassMaterials = useLiveAppearance(visualGroupRef, "brz", entityId);
  useImperativeHandle(ref, () => vehicleGroupRef.current, []);

  // One completed backend timeline drives both the body and world-space wheels.
  const { getInterpolated } = useVehiclePhysicsInterpolator(entityId);
  const roadParts = usePilotRoadParts("brz", entityId, isVehiclePreview);

  const { vehicleVisualRoot, wheels, wheelAxes } = useMemo(() => {
    // Clone the complete hierarchy instead of rebuilding a partial model
    // from a flat list of object names. This keeps every child beneath the
    // Blender VEHICLE_ROOT visible.
    const sourceRoot = scene.getObjectByName(BRZ_ROOT_NAME) ?? scene;
    const root = sourceRoot.clone(true);

    const extractedWheels = [
      extractWheel(root, BRZ_WHEEL_NAMES.fl),
      extractWheel(root, BRZ_WHEEL_NAMES.fr),
      extractWheel(root, BRZ_WHEEL_NAMES.rl),
      extractWheel(root, BRZ_WHEEL_NAMES.rr),
    ];

    return {
      vehicleVisualRoot: root,
      wheels: extractedWheels.map(w=>w?.carrier ?? null),
      wheelAxes: extractedWheels.map(w=>w?.axle ?? new Vector3(1,0,0)),
    };
  }, [scene]);

  useVehicleVisualAlignment(
    "brz",
    entityId,
    visualGroupRef,
    wheels,
    isVehiclePreview,
  );

  useEffect(() => {
    const missingWheelNames = (["FL", "FR", "RL", "RR"] as const).filter(
      (_, index) => !wheels[index],
    );

    if (missingWheelNames.length > 0) {
      console.warn(
        `[BRZ] Missing wheel roots: ${missingWheelNames.join(", ")}.`,
        "Expected one of:",
        BRZ_WHEEL_NAMES,
      );
    }
  }, [wheels]);
  // Preserve every wheel's imported GLB orientation. Backend wheel_speed is
  // radians/second, so integrate it into a continuous visual rotation.
  const wheelRestRotations = useMemo(
    () => wheels.map((wheel) => wheel?.quaternion.clone() ?? null),
    [wheels],
  );
  const wheelSpinAngles = useRef([0, 0, 0, 0]);
  const wheelBaseQuaternion = useRef(new Quaternion());
  const wheelSpinQuaternion = useRef(new Quaternion());

  useFrame(({ scene: world }, delta) => {
    // Keep the selection model in its imported GLB pose. A previous game
    // may still have an interpolated snapshot for this player.
    if (isVehiclePreview) return;

    // get state on frame
    const gameState = useGameStore.getState();
    const networkState = useNetworkStore.getState();
    const localPlayerId = networkState.playerId;
    const id = entityId ?? localPlayerId;

    if (!id) return roadParts?.reset();

    const interp = getInterpolated(id);
    if (!interp) return roadParts?.reset();

    const camMode = gameState.camera;

    const group = vehicleGroupRef.current;

    // Update vehicle body
    group.position.set(...interp.position);
    group.quaternion.set(...interp.rotation);
    roadParts?.update(visualGroupRef.current, world, interp.health?.road_parts ?? 0, delta, interp.wheels);

    const indexById = {
      fl: 0,
      fr: 1,
      rl: 2,
      rr: 3,
    } as const;

    // Avoid a large animation jump after a slow frame or tab switch.
    const wheelDelta = Math.min(delta, 0.05);

    interp.wheels?.forEach((wheel) => {
      const wheelId = wheel.id.toLowerCase() as keyof typeof indexById;
      const index = indexById[wheelId];
      if (index === undefined) return;

      const wheelObject = wheels[index];
      const restRotation = wheelRestRotations[index];
      if (!wheelObject || !restRotation) return;

      wheelObject.position.set(...wheel.position);

      wheelSpinAngles.current[index] = MathUtils.euclideanModulo(
        wheelSpinAngles.current[index] + (wheel.wheel_speed ?? 0) * wheelDelta,
        Math.PI * 2,
      );

      wheelBaseQuaternion.current.set(...wheel.rotation);
      wheelSpinQuaternion.current.setFromAxisAngle(
        wheelAxes[index],
        wheelSpinAngles.current[index],
      );

      wheelObject.quaternion
        .copy(wheelBaseQuaternion.current)
        .multiply(wheelSpinQuaternion.current)
        .multiply(restRotation);
    });

    if (id === localPlayerId) {
      updateVehicleGlass(glassMaterials.current, camMode === "FIRST_PERSON",
        1 - Math.exp(-8 * Math.max(0, delta)));
    }
  }, -20);

  return (
    <>
      <group ref={vehicleGroupRef}>
        <group ref={visualGroupRef}>
          <primitive object={vehicleVisualRoot} />
          {!isVehiclePreview && <BrzDriverCockpit model={vehicleVisualRoot} entityId={entityId} />}
        </group>
        {isVehiclePreview &&
          wheels.map((wheel, i) =>
            wheel ? (
              <primitive key={`brz-preview-wheel-${i}`} object={wheel} />
            ) : null,
          )}
        {children}
      </group>
      {!isVehiclePreview &&
        wheels.map((wheel, i) =>
          wheel ? <primitive key={`brz-wheel-${i}`} object={wheel} /> : null,
        )}
    </>
  );
});

export default Brz;
