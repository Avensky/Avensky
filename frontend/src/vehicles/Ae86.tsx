import { usePilotRoadParts } from "./damage/usePilotRoadParts";
import {vehicleModelUrl} from './assetCatalog.ts';
import {popupAngle} from './tools/roadLamps';
import { measuredWheelHub, restorePartTransform } from "./tools/vehicleVisualRig";
import { ae86Scale, fitMovingHub, seatFactoryHub } from "./tools/factoryWheelFit";
import { useLiveAppearance } from "./cosmetics/useLiveAppearance";
import { useVehicleVisualAlignment } from "../hooks/useVehicleVisualAlignment";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import type { PropsWithChildren } from "react";
import {
  Group,
  MathUtils,
  Object3D,
} from "three";
import { useFrame } from "@react-three/fiber";
import { useAssetGLTF } from "../assets/useAssetGLTF";

import { useNetworkStore, useInputStore, useUIStore } from "../store";
import { useVehiclePhysicsInterpolator } from "../hooks/usePhysicsInterpolator";
import { hasFlag, VehicleFlags } from "../store/input/protocol/inputMasks";
import { setupVehicleParts } from "./tools/setupVehicleParts";

const MODEL_PATH = vehicleModelUrl('ae86');

// Runtime body and wheel poses are backend world coordinates. Exported model
// transforms stay in the asset; a road height mismatch is fixed in map data.

const PARTS = {
  root: "VEHICLE_ROOT",

  body: "Body",
  glass: "Glass",
  mirrors: "Mirrors",
  lightLenses: "LightLenses",
  headlightLenses: "HeadlightLenses",
  interior: "Interior",
  headlights: "Headlights",
  steeringWheel: "SteeringWheel",

  wheels: {
    fl: "Wheel_FL",
    fr: "Wheel_FR",
    rl: "Wheel_RL",
    rr: "Wheel_RR",
  },

  calipers: {
    fl: "Caliper_FL",
    fr: "Caliper_FR",
    rl: "Caliper_RL",
    rr: "Caliper_RR",
  },
} as const;

type Ae86Props = PropsWithChildren<{
  entityId?: string;
}>;

export const Ae86 = forwardRef<Group, Ae86Props>(function Ae86(
  { children, entityId },
  ref: React.Ref<Group>,
) {
  const { scene } = useAssetGLTF(MODEL_PATH); //load the model and get the scene
  const isVehiclePreview = useUIStore(
    (state) =>
      state.screen === "sandbox_setup",
  );

  const vehicleGroupRef = useRef<Group>(null!);
  const vehicleVisualRef = useRef<Group>(null!);
  const headlightRef = useRef<Object3D | null>(null);

  // Allow parent components to access the car group ref
  useLiveAppearance(vehicleVisualRef, "ae86", entityId);
  useImperativeHandle(ref, () => vehicleGroupRef.current, []);

  // Headlight animation state
  const headlightRotation = useRef(0);

  // One completed backend timeline drives both the body and world-space wheels.
  const { getInterpolated } = useVehiclePhysicsInterpolator(entityId);
  const roadParts = usePilotRoadParts("ae86", entityId, isVehiclePreview);

  const { clonesByGroup, renderedGroups } = useMemo(() => {
    const setup=setupVehicleParts({
      scene,
      model: "ae86",
      groups: [
        {
          name: "BODY",
          parts: [
            PARTS.body,
            PARTS.glass,
            PARTS.mirrors,
            PARTS.lightLenses,
            PARTS.interior,
            PARTS.headlights,
            PARTS.steeringWheel,
          ],
          transparent: [
            PARTS.glass,
            PARTS.mirrors,

          ],
          opacity: 0.9,
        },
        {
          name: "WHEEL_FL",
          parts: [PARTS.wheels.fl, PARTS.calipers.fl],
        },
        {
          name: "WHEEL_FR",
          parts: [PARTS.wheels.fr, PARTS.calipers.fr],
        },
        {
          name: "WHEEL_RL",
          parts: [PARTS.wheels.rl, PARTS.calipers.rl],
        },
        {
          name: "WHEEL_RR",
          parts: [PARTS.wheels.rr, PARTS.calipers.rr],
        },
      ],
    });
    const lid=setup.clonesByGroup.BODY?.[PARTS.headlights];
    const lens=scene.getObjectByName(PARTS.headlightLenses);
    if (lid && lens) {
      // The export put the lenses beside the hinged lids. Retain their rest
      // transform and make both panes follow the original pop-up pivot.
      lid.attach(lens.clone(true));
    }
    return setup;
  }, [scene]);

  const wheelRigs = useMemo(() => {
    return (["fl", "fr", "rl", "rr"] as const).map(corner => {
      const parts = clonesByGroup["WHEEL_" + corner.toUpperCase()];
      const wheel = parts?.[PARTS.wheels[corner]];
      if (!wheel) return null;
      const caliper = parts[PARTS.calipers[corner]];
      for (const part of [wheel, caliper]) {
        const source = part && scene.getObjectByName(part.name);
        if (source) restorePartTransform(part, source);
      }
      const rig = measuredWheelHub(wheel, [wheel], caliper ? [caliper] : []);
      seatFactoryHub("ae86", corner, rig.carrier.position);
      rig.carrier.scale.set(...ae86Scale);
      // Keep the original height for chassis alignment. The preview and
      // world-space hub each compensate for the smaller tire radius once.
      const center = rig.carrier.position.clone();
      center.y *= ae86Scale[1];
      rig.previewMatrix.compose(center, rig.carrier.quaternion, rig.carrier.scale);
      return rig;
    });
  }, [clonesByGroup, scene]);
  const wheels = useMemo(() => wheelRigs.map(rig => rig?.carrier ?? null), [wheelRigs]);

  useVehicleVisualAlignment(
    "ae86",
    entityId,
    vehicleVisualRef,
    wheels,
    isVehiclePreview,
  );

  useEffect(() => {
    headlightRef.current = clonesByGroup.BODY?.[PARTS.headlights] ?? null;
  }, [clonesByGroup]);

  // Backend wheel_speed is radians/second. Keep a continuous angle locally so
  // snapshot interpolation does not reset the visible wheel rotation.
  const wheelSpinAngles = useRef([0, 0, 0, 0]);
  useLayoutEffect(() => {
    if (!isVehiclePreview) return;
    wheelSpinAngles.current.fill(0);
    for (const rig of wheelRigs) {
      if (!rig) continue;
      rig.previewMatrix.decompose(rig.carrier.position, rig.carrier.quaternion, rig.carrier.scale);
      rig.spin.rotation.set(0, rig.spin.rotation.y, rig.spin.rotation.z);
    }
  }, [isVehiclePreview, wheelRigs]);

  useFrame(({ scene: world }, delta) => {
    // Selection previews use the factory mounts. Do not let
    // a stale backend snapshot move the preview vehicle or its wheels.
    if (isVehiclePreview) return;

    const inputState = useInputStore.getState();
    const networkState = useNetworkStore.getState();

    const localPlayerId = networkState.playerId;
    const id = entityId ?? localPlayerId;
    if (!id) return roadParts?.reset();

    const isLocalPlayer = id === localPlayerId;

    const interp = getInterpolated(id);
    if (!interp) return roadParts?.reset();

    const input = inputState.input;

    const group = vehicleGroupRef.current;

    group.position.set(...interp.position);
    group.quaternion.set(...interp.rotation);
    roadParts?.update(vehicleVisualRef.current, world, interp.health?.road_parts ?? 0, delta, interp.wheels, interp.health?.hood, interp.speed);

    const indexById = {
      fl: 0,
      fr: 1,
      rl: 2,
      rr: 3,
    } as const;

    const wheelDelta = Math.min(delta, 0.05);

    interp.wheels?.forEach((wheel) => {
      const wheelId = wheel.id.toLowerCase() as keyof typeof indexById;
      const index = indexById[wheelId];
      const rig = wheelRigs[index];
      if (!rig) return;

      // The caliper follows steering and suspension. Only the tire, rim and
      // brake disc roll about the hub.
      rig.carrier.position.set(...wheel.position);
      fitMovingHub("ae86", wheelId, group, rig.carrier.position);
      rig.carrier.quaternion.set(...wheel.rotation);

      wheelSpinAngles.current[index] = MathUtils.euclideanModulo(
        wheelSpinAngles.current[index] + (wheel.wheel_speed ?? 0) * wheelDelta,
        Math.PI * 2,
      );

      rig.spin.rotation.x = wheelSpinAngles.current[index];
    });

    const vehicleMask = isLocalPlayer
      ? input.vehicleMask
      : ((interp as { vehicle_mask?: number }).vehicle_mask ?? 0);
    const headlights = hasFlag(
      interp.vehicle_mask ?? vehicleMask,
      VehicleFlags.HEADLIGHTS,
    );
    const highBeam = Boolean((interp.cluster_mask ?? 0) & (1 << 3));
    headlightRotation.current = popupAngle(headlightRotation.current, headlights, highBeam, delta);
    if (headlightRef.current) {
      headlightRef.current.rotation.x = headlightRotation.current;
    }

  });

  return (
    <>
      <group ref={vehicleGroupRef}>
        <group ref={vehicleVisualRef}>{renderedGroups.BODY}</group>
        {isVehiclePreview &&
          wheels.map((wheel, i) =>
            wheel ? (
              <primitive key={`ae86-preview-wheel-${i}`} object={wheel} />
            ) : null,
          )}
        {children}
      </group>
      {!isVehiclePreview &&
        wheels.map((wheel, i) =>
          wheel ? <primitive key={`ae86-wheel-${i}`} object={wheel} /> : null,
        )}
    </>
  );
});

export default Ae86;
