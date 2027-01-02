import { applyStockRubber } from "./tools/stockRubber.ts";
import { fitBrzFuelDoor } from "./tools/brzFuelDoor";
import { prepareBrzFactoryRims } from "./tools/brzRimFinish";
import { cargoView } from "../world/longbedCargo";
import { cleanRoadMarks } from "./tools/roadIdentity";
import { DrivingCoast } from "./CoastExterior";
import { usePilotRoadParts } from "./damage/usePilotRoadParts";
import {vehicleModelUrl} from './assetCatalog.ts';
import { extractBrzWheels, seatBrzContact } from "./tools/brzWheelRig";
import { fitMovingHub, seatFactoryHub } from "./tools/factoryWheelFit";
import { useLiveAppearance } from "./cosmetics/useLiveAppearance";
import { useVehicleVisualAlignment } from "../hooks/useVehicleVisualAlignment";
import { BrzDriverCockpit } from "./cockpit/BrzDriverCockpit";
// Brz.tsx

import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import type { PropsWithChildren } from "react";
import {
  Group,
  MathUtils,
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

  const { vehicleVisualRoot, wheels, extractedWheels } = useMemo(() => {
    // Clone the complete hierarchy instead of rebuilding a partial model
    // from a flat list of object names. This keeps every child beneath the
    // Blender VEHICLE_ROOT visible.
    const sourceRoot = scene.getObjectByName(BRZ_ROOT_NAME) ?? scene;
    const root = sourceRoot.clone(true);
    fitBrzFuelDoor(root);

    const extractedWheels = extractBrzWheels(root, !isVehiclePreview);
    for (const wheel of extractedWheels) {
      if (wheel) seatFactoryHub("brz", wheel.corner, wheel.carrier.position);
    }

    return {
      vehicleVisualRoot: root,
      wheels: extractedWheels.map(w => w?.carrier ?? null),
      extractedWheels,
    };
  }, [scene, isVehiclePreview]);

  useLayoutEffect(() => {
    const finish = prepareBrzFactoryRims([vehicleVisualRoot, ...wheels.filter(wheel => wheel !== null)]);
    const releaseRubber = applyStockRubber(vehicleVisualRoot,"brz", ...wheels.filter(wheel => wheel !== null));
    return () => { releaseRubber(); finish.dispose(); };
  }, [vehicleVisualRoot, wheels]);
  useLayoutEffect(() => cleanRoadMarks(vehicleVisualRoot, "brz", wheels), [vehicleVisualRoot, wheels]);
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
        "Expected WHEEL_<corner> or <corner>_WHEEL",
      );
    }
  }, [wheels]);
  // Steering and suspension come from the server. Spin only the inner
  // group on each measured axle. Imported transforms stay beneath it.
  const wheelSpinAngles = useRef([0, 0, 0, 0]);

  useFrame(({ scene: world }, delta) => {
    // Keep the selection model on its factory mounts. A previous game
    // may still have an interpolated snapshot for this player.
    if (isVehiclePreview) return;

    // get state on frame
    const gameState = useGameStore.getState();
    const networkState = useNetworkStore.getState();
    const localPlayerId = networkState.playerId;
    const id = entityId ?? localPlayerId;

    if (!id) return roadParts?.reset();

    const interp = cargoView(getInterpolated(id));
    if (!interp) return roadParts?.reset();

    const camMode = gameState.camera;

    const group = vehicleGroupRef.current;

    // Update vehicle body
    group.position.set(...interp.position);
    group.quaternion.set(...interp.rotation);
    roadParts?.update(visualGroupRef.current, world, interp.health?.road_parts ?? 0, delta, interp.wheels, interp.health?.hood, interp.speed);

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

      const assembly = extractedWheels[index];
      if (!assembly) return;
      assembly.carrier.position.set(...wheel.position);
      fitMovingHub("brz", wheelId, group, assembly.carrier.position);
      seatBrzContact(group, assembly.carrier.position, assembly.radius);
      assembly.carrier.quaternion.set(...wheel.rotation);

      wheelSpinAngles.current[index] = MathUtils.euclideanModulo(
        wheelSpinAngles.current[index] + (wheel.wheel_speed ?? 0) * wheelDelta,
        Math.PI * 2,
      );

      assembly.spin.quaternion.setFromAxisAngle(assembly.axle, wheelSpinAngles.current[index]);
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
        <DrivingCoast stock={vehicleVisualRoot} entityId={entityId} setup={isVehiclePreview}
          body={vehicleGroupRef} wheels={extractedWheels}/>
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
