import { emsBeamX } from "./ems/beams";
import { isEmsVan } from "./emergency/emergencyLenses";
import { valleyId } from "./valley/optics";
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import { bindFocus } from './lightbody/runtime.mjs';
import { Group, SpotLight, Vector3 } from 'three';
import { useFleetPoseReader } from '../hooks/usePhysicsInterpolator';
import { VehicleFlags } from '../store/input/protocol/inputMasks';
import type { RosterEntity } from './rosterSelector';
import { setSupra98BeamOrigin } from './tools/supra98Beam';
import { applyHeadlightBeam } from './tools/headlightBeam';
import { supra98Ground } from './tools/factoryWheelFit';
import { stagingModelScale } from './stagingModelScale';
import { fittedBeamHeight, fittedBeamMounts, subscribeLampFit } from './tools/completeRoadLamps';
import { reviewBeamMounts } from './tools/reviewLamps';
import { stagingTestVehicle, tacticalId } from './stagingTestVehicles';
import { popupBeamPower } from "./tools/popupWink";
import { ae86BeamPower, setAe86BeamOrigin } from './tools/ae86Beam';
import { lensProfiles, placeModel } from './tools/roadLamps';
import { useRenderSettingsStore } from '../store/presentation/renderSettingsStore';

// Two real road lights for the driver. Remote lenses are drawn by ExteriorMarkers.
export function RoadHeadlights({car}: {car:RosterEntity}) {
  const read = useFleetPoseReader();
  const shadows = useRenderSettingsStore(s => s.shadows && !s.lowDetail);
  const model = car.vehicle_id ?? '';
  const fitted = useSyncExternalStore(subscribeLampFit, () => fittedBeamMounts(car.id, model), () => undefined);
  const measured = reviewBeamMounts.get(model) ?? fitted;
  const mounts = measured ?? lensProfiles[model]?.mounts;
  const originY = measured ? stagingTestVehicle(model)?.originY : undefined;
  const modelScale = stagingModelScale(model);
  const rig = useMemo(() => {
    const root = new Group();
    const lights = (mounts??[]).map(at => {
      const side=Math.sign(at[0]);
      const lamp = new SpotLight(0xfff3dd, 1400, 78, Math.PI/7, .50, 2);
      lamp.shadow.mapSize.set(512, 512);
      lamp.shadow.camera.near = .15;
      lamp.shadow.bias = -.0002;
      lamp.shadow.normalBias = .025;
      lamp.position.fromArray(at).multiplyScalar(modelScale);
      lamp.target.position.set(lamp.position.x+side*.65, lamp.position.y-1.2, lamp.position.z+32);
      applyHeadlightBeam(lamp, false, false);
      root.add(lamp,lamp.target);
      return lamp;
    });
    const lens = model === "review-lightbody-85" || model === valleyId || model === tacticalId || isEmsVan(model) ? bindFocus(lights) : undefined;
    return {root, lights, lens, offset:new Vector3(),
      setShadows(enabled: boolean) { for (const light of lights) light.castShadow = enabled; },
    };
  },[mounts,modelScale,model]);
  useLayoutEffect(() => { rig.setShadows(shadows); }, [rig, shadows]);
  useEffect(() => () => { rig.lens?.dispose(); rig.lights.forEach(light=>light.dispose()); },[rig]);
  useFrame(({clock},dt) => {
    const pose = read(car.id);
    if (!pose || !mounts) {
      for (const lamp of rig.lights) applyHeadlightBeam(lamp, false, false);
      return;
    }
    rig.root.position.fromArray(pose.position);
    rig.root.quaternion.fromArray(pose.rotation);
    // Match the normalized body's local offset even on a banked road.
    if (originY !== undefined) {
      const ride = fitted ? fittedBeamHeight(car.id, model) : 0;
      rig.root.translateY(ride - originY - (model === "stage-supra-1998" ? supra98Ground * modelScale : 0));
    }
    else placeModel(rig.root,car,rig.offset);
    const high = Boolean((pose.cluster_mask ?? 0) & 8);
    const on = high || Boolean((pose.vehicle_mask ?? 0) & VehicleFlags.HEADLIGHTS);
    rig.lens?.apply(true, high);
    car.ae86Lights?.lift(clock.elapsedTime,dt,on,high,pose.player_mask);
    for (const [i,lamp] of rig.lights.entries()) {
      const lids = car.ae86Lights?.lids;
      const lift = (mounts[i][0] > 0 ? lids?.left : lids?.right) ?? 0;
      const power = model === "ae86" ? ae86BeamPower(lift) : popupBeamPower(car.id, model, mounts[i][0]);
      if (model === "ae86") {
        setAe86BeamOrigin(lamp.position, mounts[i], lift).multiplyScalar(modelScale);
      } else if (isEmsVan(model)) {
        lamp.position.x = emsBeamX(model, mounts[i][0], high) * modelScale;
        lamp.target.position.x = lamp.position.x + Math.sign(lamp.position.x) * .65;
      } else if (model === "stage-supra-1998") {
        setSupra98BeamOrigin(lamp, mounts[i], high);
      }
      applyHeadlightBeam(lamp, on, high, power);
    }
  });
  return <primitive object={rig.root}/>;
}
