import { prepareRegisteredAlloys } from "./tools/factoryAlloyFinish";
import { fitTimecarMolding } from "./tools/timecarMolding";
import { fitAdventureSurfaces } from "./tools/adventureSurfaces";
import { fitCx30Surfaces } from "./tools/cx30Surfaces";
import { fitCharger70Surfaces } from "./tools/charger70Surfaces";
import { cleanRoadMarks } from "./tools/roadIdentity";
import { fitMarussiaSurfaces } from './tools/marussiaSurfaces';
import { usePatrolBar, steadyPatrolLights } from './tools/usePatrolBar';
import { VehicleFlags } from '../store/input/protocol/inputMasks';
import { fitWheelWells } from './tools/wheelWell';
import { useMemo, useRef, useLayoutEffect } from 'react';
import { useAssetGLTF } from "../assets/useAssetGLTF";
import { useFrame } from '@react-three/fiber';
import { Group, MathUtils } from 'three';
import { useVehiclePhysicsInterpolator } from '../hooks/usePhysicsInterpolator';
import { useVehicleVisualAlignment } from '../hooks/useVehicleVisualAlignment';
import { useDriverPosePriority, useLiveAppearance } from './cosmetics/useLiveAppearance';
import { fitEnforcerSnapshot, fitInterceptorSnapshot, fitMovingHub, fitTimecarSnapshot } from './tools/factoryWheelFit';
import { applyBackendWheelPose, extractWheelAssembly, socketWheelIndex } from './tools/vehicleVisualRig';
import { VEHICLE_MODEL_PATHS } from './tools/vehicleModelPaths';

const corners = ['fl', 'fr', 'rl', 'rr'] as const;

/** The exported hub is the steering/suspension pivot. Only SPIN carries axle
 * rotation; its sibling CALIPER follows the wheel around corners. */
export function SocketCar({ entityId, model }: { entityId: string; model: "enforcer" | "interceptor" | "charger70" | "skyline34" | "timecar" | "cx30" | "mini" | "fortuner" | "landcruiser" | "sierra" }) {
  const { scene } = useAssetGLTF(VEHICLE_MODEL_PATHS[model], "/draco/");
  const body = useRef<Group>(null), visual = useRef<Group>(null);
  const { getInterpolated } = useVehiclePhysicsInterpolator(entityId);
  const rig = useMemo(() => {
    const root = scene.clone(true);
    const wheels = corners.map(corner => extractWheelAssembly(root, {
      model, corner, rootNames: ['WHEEL_' + corner.toUpperCase()],
      isFixedPart: child => child.name === 'CALIPER_' + corner.toUpperCase(),
    }));
    return { root, wheels, carriers: wheels.map(w => w?.carrier ?? null) };
  }, [scene, model]);
  const assembly=useRef<Group>(null);
  const spin = useRef([0, 0, 0, 0]);
  useLayoutEffect(() => {
    const releaseWells = fitWheelWells(rig.root, model, rig.carriers);
    const releaseMarks = cleanRoadMarks(rig.root, model, rig.carriers);
    return () => { releaseMarks?.(); releaseWells?.(); };
  }, [rig, model]);
  useLayoutEffect(()=>fitMarussiaSurfaces(model,rig.root,rig.carriers),[rig,model]);
  useLayoutEffect(() => {
    const release = fitAdventureSurfaces(model, rig.root, rig.carriers);
    const releaseMolding = model === "timecar" ? fitTimecarMolding(rig.root) : undefined;
    return () => { releaseMolding?.(); release?.(); };
  }, [rig, model]);
  useLayoutEffect(() => fitCx30Surfaces(model, rig.root, rig.carriers), [rig, model]);
  useLayoutEffect(() => fitCharger70Surfaces(model, rig.root, rig.carriers), [rig, model]);
  useLayoutEffect(() => prepareRegisteredAlloys(model, [rig.root, ...rig.carriers]), [rig, model]);
  const patrol=usePatrolBar(rig.root,model);
  useVehicleVisualAlignment(model, entityId, visual, rig.carriers, false, 'body');
  const posePriority = useDriverPosePriority(entityId);
  useLiveAppearance(visual, model, entityId);
  useFrame(({clock}, delta) => {
    const pose = getInterpolated(entityId);
    if (!assembly.current || !body.current) return;
    assembly.current.visible=!!pose;
    if (!pose) return;
    patrol.current?.update(clock.elapsedTime,Boolean((pose.vehicle_mask & VehicleFlags.HEADLIGHTS) || ((pose.cluster_mask ?? 0) & 8)),steadyPatrolLights());
    body.current.position.fromArray(pose.position);
    body.current.quaternion.fromArray(pose.rotation);
    for (const wheel of pose.wheels ?? []) {
      const i = socketWheelIndex(wheel.id);
      const assembly = rig.wheels[i];
      if (!assembly) continue;
      spin.current[i] = MathUtils.euclideanModulo(spin.current[i] + (wheel.wheel_speed ?? 0) * Math.min(delta, .05), 2*Math.PI);
      applyBackendWheelPose(assembly, wheel.position, wheel.rotation, 0, spin.current[i]);
      if (model === "charger70" && i < 2) fitMovingHub(model, corners[i], body.current, assembly.carrier.position);
      if (model === "interceptor") fitInterceptorSnapshot(corners[i], body.current, assembly.carrier);
      if (model === "enforcer") fitEnforcerSnapshot(corners[i], body.current, assembly.carrier);
      if (model === "timecar") fitTimecarSnapshot(corners[i], body.current, assembly.carrier);
    }
  }, posePriority);
  return <group ref={assembly} visible={false} dispose={null}>
    <group ref={body}><group ref={visual}><primitive object={rig.root} /></group></group>
    {rig.wheels.map((wheel,i) => wheel && <primitive key={corners[i]} object={wheel.carrier} />)}
  </group>;
}
