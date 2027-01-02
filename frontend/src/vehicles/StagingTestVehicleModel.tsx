import { fitMiataBody } from "./tools/miataBody";
import { fitMiataCabin } from "./tools/miataCabin";
import { isMiata } from "./miataBase";
import { miataHubHeight } from "./tools/miataWheels";
import { mountSupra98Instruments } from "./cockpit/supra98Instruments";
import { startVehicleTelemetry, useVehicleTelemetryStore } from "../store/telemetry/vehicleTelemetryStore";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { ElectraGlidePresentation } from "./ElectraGlidePresentation";
import { mountAmbulanceWheel, ambulanceTravelHeight } from "./emergency/ambulanceWheelRig";
import { mountAmbulanceRoadLamps } from "./emergency/ambulanceRoadLamps";
import { isEmsVan } from "./emergency/emergencyLenses";
import { mountVehicleBeacons } from "./ems/optics";
import { worldEmergencyFrame } from "./emergency/emergencySnapshot";
import { cargoView } from "../world/longbedCargo";
import { bindLampFit } from "./tools/completeRoadLamps";
import { isTrophyTruck, trophyFit } from "./tacomaBaja";
import { hasWorkHubs, hubSampleIndex, workHubHeight } from "./tools/workTruckHubs";
import { mountSemiTrailer } from "./tools/semiTrailer";
import { bajaHubHeight, fitBajaCoilovers, updateBajaSuspension } from "./tools/bajaWheels";
import { seatSupra98Hub, supra98Ground } from "./tools/factoryWheelFit";
import { stagingModelScale, sourceHubHeight } from "./stagingModelScale";
import { fitWheelWells } from "./tools/wheelWell";
import { fitFleetPopups } from "./tools/fleetPopups";
import { prepareReviewLampDraw } from "./tools/reviewLampDraw";
import { normalizedWheels } from "./tools/normalizedWheels";
import { bindElectraGlide, isElectraGlide } from "./tools/electraGlide";
import { useRallyEquipment } from "./cosmetics/useRallyEquipment";
import { useStreetPickup } from "./cosmetics/useStreetPickup";
import { hasPickupOptics } from "./tools/pickupRoadOptics";
import { isReverseGear } from "../store/session/vehicleConfigStore";
import { streetPickup } from "./cosmetics/streetParts";
import { useTrialPaint } from "./cosmetics/useTrialPaint";
import { hasCargoFit } from "./nitrousFits";
import { useKits } from "./nitrousInventory.ts";
import { useWorkPrint } from "./cosmetics/useWorkPrint";
import { usePilotRoadParts } from "./damage/usePilotRoadParts";
import { KayakOccupants } from "./KayakOccupants";
import { unpoweredBoatPropulsion } from "./boatPropulsion";
import { useLayoutEffect, useMemo, useRef } from "react";
import { usePatrolBar, steadyPatrolLights } from "./tools/usePatrolBar";
import { bindCentennialAxle, bindCentennialRoof } from "./tools/centennial.ts";
import { centennialPatrolId } from "./cosmetics/pickupPatrol.ts";
import { prepareTrialSurfaces } from "./tools/trialSurfaces";
import { worldWorkEquipment } from "./tools/worldWorkEquipment";
import { splitRoadWheels } from "./tools/packedRoadWheels";
import { registerWheelHub } from "./tools/wheelAxis";
import { useFrame } from "@react-three/fiber";
import { Box3, Group, MathUtils, Mesh, MeshStandardMaterial, SphereGeometry, PropertyBinding, type Object3D, Matrix4, Quaternion, Vector3 } from "three";
import { VehicleFlags } from "../store/input/protocol/inputMasks";
import { useCabinLayout } from "../game/heroes/cabinLayout";
import { fitCabin } from "../game/preview/cabinMount";
import { useConnectionView, useMotionView } from "../store/session/networkViews";
import { useShallow } from "zustand/react/shallow";
import { BusCabin } from "./bus/BusCabin";
import { busId } from "../net/busSnapshot";
import { usePracticePassengers } from "../game/hub/palmPracticeStore";
import { useHubStore } from "../game/hub/hubStore";
import { isLocalDriverView } from "./cockpit/driverView";
import { driverCabinProfile } from "./cockpit/brzWheelPosition";
import { prepareCabinTrim } from "./cockpit/cabinTrim";
import { DrivingModel } from "./DrivingModel";
import { useVehiclePhysicsInterpolator } from "../hooks/usePhysicsInterpolator";
import { lightbodyId, tacticalId, valleyServiceId, type StagingTestVehicle } from "./stagingTestVehicles";
import { bindShvanSuspension } from "./ambulance/shvanSuspension.ts";
import { bindS730Suspension } from "./s730/suspension.ts";
import { bindLightbodySuspension } from "./lightbody/suspension.mjs";
import { prepareHarborRib } from "./harborRibModel";
import { activeConstructionVehicle, HAUL_TRUCK } from "./construction";
import { prepareTatraBed, showTatraBed } from "./tatraBed";

const bucketDirt = new SphereGeometry(1, 12, 6);
const dirtMaterial = new MeshStandardMaterial({ color: "#785139", roughness: 1 });

type ModelProps = { entityId: string; vehicle: StagingTestVehicle };

function OccupiedBus({ id }: { id: string }) {
  const count = usePracticePassengers(id);
  // Subscribe to seat changes without rerendering for every suspension sample.
  const manifest = useMotionView(useShallow(s =>
    s.snapshot?.entities.find(e => e.id === id)?.bus_riders?.flat() ?? []));
  const riders = useMemo(() => {
    const result = [];
    for (let i = 0; i < manifest.length; i += 3)
      result.push({ id: String(manifest[i]), index: Number(manifest[i+1]), standing: manifest[i+2] === true });
    return result;
  }, [manifest]);
  const onFoot = useHubStore(s => Boolean(s.actors[id]));
  const occupied = useMotionView(s => {
    const entities = s.snapshot?.entities;
    return !!entities?.some(e => e.id === id && (e.driver || id === s.playerId || e.bus_riders?.length)) &&
      !entities.some(e => e.bus_riders?.some(([guest]) => guest === id));
  });
  return <BusCabin driver={occupied && !onFoot ? id : null} riders={riders} count={count}/>;
}

export function StagingTestVehicleModel(props: ModelProps) {
  return <DrivingModel vehicle={props.vehicle}>
    {scene => <VehicleBody {...props} scene={scene}/>}
  </DrivingModel>;
}

function VehicleBody({ entityId, vehicle, scene }: ModelProps & { scene: Group }) {
  const workHubs = vehicle.motion === "ground" && hasWorkHubs(vehicle.id);
  const archiveSupra = vehicle.id === "stage-supra-1998";
  const trophy = useMemo(() => isTrophyTruck(vehicle.id, scene), [vehicle.id, scene]);
  const modelScale = stagingModelScale(vehicle.id);
  const bodyOrigin = vehicle.originY + (archiveSupra ? supra98Ground * modelScale : 0);
  const roadParts = usePilotRoadParts(archiveSupra ? "supra-1998" : undefined, entityId, false);
  const bottleStyle = useKits(s => s[vehicle.id]?.style);
  const layout = useCabinLayout(s => s[vehicle.id]);
  const body = useRef<Group>(null);
  const { getInterpolated } = useVehiclePhysicsInterpolator(entityId);
  const inverseRotation = useMemo(() => new Quaternion(), []);
  const wheelPose = useMemo(() => new Vector3(), []);
  const samples = useMemo<{ left: boolean; y: number; z: number }[]>(() => [], []);
  const fit = useMemo(() => {
    if (!vehicle.transform) return;
    const { origin, rawSize, size, yaw } = vehicle.transform;
    const scale = new Vector3().fromArray(size).divide(new Vector3().fromArray(rawSize));
    return { scale, position: new Vector3().fromArray(origin).negate().multiply(scale), yaw: MathUtils.degToRad(yaw) };
  }, [vehicle.transform]);
  const { root, steering, rolling, rotors, equipment, electra, trailer } = useMemo(() => {
    const root = vehicle.id === "stage-harbor-rib" ? prepareHarborRib(scene)
      : vehicle.id === "review-w09-wrecker" ? cloneSkinned(scene) as Group : scene.clone(true);
    if (trophy) fitBajaCoilovers(root);
    root.updateMatrixWorld(true);
    // Drone blade geometry may be offset from its local origin.
    // Pivot each blade at its own motor so the hull and motor housings stay still.
    const rotors: { pivot: Object3D; direction: number }[] = [];
    if (vehicle.motion === "drone") {
      const nodes: Object3D[] = [];
      root.traverse(node => nodes.push(node));
      for (const blade of nodes) {
        const motorName = blade.name.replace(/_(?:Rotor_)?Blades_(\d+)$/, "_Rotor_$1");
        if (motorName === blade.name) continue;
        const motor = root.getObjectByName(motorName);
        if (!motor) continue;
        const pivot = new Group();
        root.add(pivot);
        new Box3().setFromObject(motor).getCenter(pivot.position);
        root.worldToLocal(pivot.position);
        pivot.attach(blade);
        rotors.push({ pivot, direction: Math.sign(pivot.position.x * pivot.position.z) || 1 });
      }
    }
    const mainRotor = vehicle.motion === "helicopter" ? root.getObjectByName("MAIN_ROTOR") : undefined;
    if (mainRotor) rotors.push({ pivot: mainRotor, direction: 1 });
    const steering = new Group();
    // Keep the authored fork and swingarm intact, including on an invalid rig.
    const authored = isElectraGlide(vehicle.id);
    const electra = authored ? bindElectraGlide(root, vehicle.id) : undefined;
    const rolling = authored ? [] : vehicle.wheels.flatMap(definition => {
      if (vehicle.id === "stage-silverado-ambulance") {
        const fitted=mountAmbulanceWheel(root,steering,definition);
        return fitted?[fitted]:[];
      }
      // GLTFLoader strips reserved characters from nodes such as wheel.001.
      const mesh = root.getObjectByName(definition.name) ?? root.getObjectByName(PropertyBinding.sanitizeNodeName(definition.name));
      if (!mesh) return [];
      const center = new Vector3().fromArray(definition.center);
      const transform = new Matrix4().makeTranslation(-center.x, -center.y, -center.z).multiply(mesh.matrixWorld);
      const pivot = new Group(), spin = new Group();
      pivot.position.copy(center);
      if (vehicle.id === "stage-supra-1998") seatSupra98Hub(pivot.position);
      registerWheelHub(pivot);
      steering.add(pivot);
      pivot.add(spin);
      spin.add(mesh);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(transform);
      return [{ definition, pivot, spin }];
    });
    if (!authored && !vehicle.wheels.length) rolling.push(...splitRoadWheels(root, vehicle.id, steering));
    if (!authored && !rolling.length) rolling.push(...normalizedWheels(root, vehicle, steering));
    const trailer = mountSemiTrailer(root, vehicle.id, steering, rolling);
    const boom = root.getObjectByName("ExcavatorBoom");
    const bucket = root.getObjectByName("ExcavatorBucket");
    const pivot = boom?.parent ? new Group() : undefined;
    if (pivot && boom?.parent) {
      const base = boom.parent;
      const upper = base.children.filter(node =>
        node === boom || (node.name.startsWith("Rig0_") && !node.name.startsWith("Rig0_M_Down")));
      base.add(pivot);
      pivot.add(...upper);
    }
    const load = bucket ? new Mesh(bucketDirt, dirtMaterial) : undefined;
    if (load) {
      load.position.set(0, -0.77, 0.97);
      load.scale.setScalar(0);
      load.castShadow = true;
      bucket?.add(load);
    }
    const equipment = {
      carriage: root.getObjectByName("ForkCarriage"),
      boom,
      stick: root.getObjectByName("ExcavatorStick"),
      bucket,
      pivot,
      load,
      tatra: vehicle.id === HAUL_TRUCK ? prepareTatraBed(root) : undefined,
    };
    return { root, steering, rolling, rotors, equipment, electra, trailer };
  }, [scene, vehicle, trophy]);
  useLayoutEffect(() => {
    if (archiveSupra) return fitWheelWells(root, "supra-1998");
  }, [archiveSupra, root]);
  const roofSpots = useRef<ReturnType<typeof bindCentennialRoof>>(undefined);
  const bodyKit = useRef<ReturnType<typeof fitMiataBody>>(undefined);
  const cabinRig = useRef<ReturnType<typeof fitMiataCabin>>(undefined);
  const popups = useRef<ReturnType<typeof fitFleetPopups>>(undefined);
  const suspension = useRef<ReturnType<typeof bindLightbodySuspension>>(undefined);
  useLayoutEffect(() => {
    if (vehicle.motion !== "ground") return;
    // Prepare the per-copy linkage and frame before finishing the metal.
    // Restore the finish before releasing the geometry it borrowed.
    const rig = vehicle.id === lightbodyId ? bindLightbodySuspension(root, rolling)
      : vehicle.id === "review-shvan-92" ? bindShvanSuspension(root, rolling)
      : vehicle.id === centennialPatrolId ? bindCentennialAxle(root, rolling)
      : vehicle.id === "review-s730-2016" ? bindS730Suspension(root, rolling) : undefined;
    const restoreSurfaces = prepareTrialSurfaces(vehicle.id, root, steering);
    popups.current = fitFleetPopups(vehicle.id, root, entityId);
    if (popups.current && isMiata(vehicle.id)) {
      cabinRig.current = fitMiataCabin(vehicle.id, root);
      bodyKit.current = fitMiataBody(root);
    }
    if (vehicle.id === centennialPatrolId) roofSpots.current = bindCentennialRoof(root);
    suspension.current = rig;
    return () => {
      suspension.current = undefined;
      bodyKit.current?.dispose();
      bodyKit.current = undefined;
      cabinRig.current?.dispose();
      cabinRig.current = undefined;
      popups.current?.dispose();
      popups.current = undefined;
      roofSpots.current?.dispose();
      roofSpots.current = undefined;
      restoreSurfaces();
      rig?.dispose();
    };
  }, [root, steering, rolling, vehicle.id, vehicle.motion, entityId]);
  const work = useMemo(() => worldWorkEquipment(root, vehicle.id, entityId), [root, vehicle.id, entityId]);
  useLayoutEffect(() => work?.reset, [work]);
  const lamps = useMemo(() => {
    if (fit) return;
    const draw = prepareReviewLampDraw(vehicle.id, root, trailer?.matrix);
    if (draw && trailer) draw.mesh.material.uniforms.semiParked = trailer.parked;
    return draw;
  }, [fit, root, vehicle.id, trailer]);
  const pickupPosition = isEmsVan(vehicle.id) || streetPickup(vehicle.id) || hasPickupOptics(vehicle.id) || vehicle.id === valleyServiceId || vehicle.id === tacticalId || vehicle.id === "review-s730-2016" ? root.position : undefined;
  useLayoutEffect(() => bindLampFit(entityId, vehicle.id, lamps?.mesh.geometry,
    trophy ? -(trophyFit.frontAxle + trophyFit.rearAxle) / 2 : 0, pickupPosition), [entityId, vehicle.id, lamps, trophy, pickupPosition]);
  useLayoutEffect(() => () => lamps?.dispose(), [lamps]);
  const roadLamps=useRef<ReturnType<typeof mountAmbulanceRoadLamps>>(undefined);
  useLayoutEffect(()=>{
    const mounted=mountAmbulanceRoadLamps(root,vehicle.id);
    roadLamps.current=mounted;
    return ()=>{mounted?.dispose();roadLamps.current=undefined;};
  },[root,vehicle.id]);
  const patrol=usePatrolBar(root,vehicle.id);
  const emergency=useRef<ReturnType<typeof mountVehicleBeacons>>(undefined);
  useLayoutEffect(()=>{
    const lenses=mountVehicleBeacons(root,vehicle.id);
    emergency.current=lenses;
    return ()=>{lenses?.dispose();emergency.current=undefined;};
  },[root,vehicle.id]);
  const local = useConnectionView(s=>!!s.playerId && s.playerId===entityId);
  const instruments=useRef<ReturnType<typeof mountSupra98Instruments>>(undefined);
  useLayoutEffect(()=>{
    if (!archiveSupra || !local) return;
    const mounted=mountSupra98Instruments(root);
    if (!mounted) return;
    instruments.current=mounted;
    const stop=startVehicleTelemetry();
    return ()=>{stop();mounted.dispose();instruments.current=undefined;};
  },[archiveSupra,local,root]);
  useFrame(({clock})=>{
    const data=useVehicleTelemetryStore.getState().data;
    instruments.current?.update(local && body.current?.visible ? data : undefined,clock.elapsedTime);
  });
  const kitLights = useRef(false);
  const paintKey = useTrialPaint(root,local ? vehicle.id : "",kitLights,local ? undefined : {model:vehicle.id,entityId},false,bodyKit);
  const streetRide = useStreetPickup(root, local ? vehicle.id : "", paintKey, steering);
  const rally = useRallyEquipment(root, local ? vehicle.id : "", steering);
  useWorkPrint(root,local ? vehicle.id : "",false);
  useLayoutEffect(() => {
    if (local && hasCargoFit(vehicle.id)) return fitCabin(root, vehicle.id, [], layout, bottleStyle);
  }, [root, vehicle.id, local, layout, bottleStyle]);
  useFrame(({ scene: world, clock, camera }, delta) => {
    const pose = cargoView(getInterpolated(entityId));
    if (!body.current) return;
    roofSpots.current?.update(pose?.cluster_mask ?? 0);
    if(emergency.current){
      const net=useMotionView.getState();
      emergency.current.update(worldEmergencyFrame(net.snapshot,entityId,
        Boolean(net.connected && pose),performance.now(),steadyPatrolLights()));
    }
    body.current.visible = Boolean(pose);
    if (!pose) {
      roadLamps.current?.update(0,0,clock.elapsedTime);
      work?.reset();
      return roadParts?.reset();
    }
    roadLamps.current?.update(pose.vehicle_mask ?? 0, pose.cluster_mask ?? 0, clock.elapsedTime);
    // Follow the shell even on the first pose, before wheel samples arrive.
    if (lamps && pickupPosition) lamps.mesh.position.copy(pickupPosition);
    popups.current?.step(delta, pose.vehicle_mask ?? 0, pose.cluster_mask ?? 0, pose.player_mask, lamps?.popupPower);
    cabinRig.current?.signals(pose.vehicle_mask ?? 0, clock.elapsedTime);
    lamps?.update(pose.vehicle_mask ?? 0, pose.cluster_mask ?? 0, clock.elapsedTime,
      isReverseGear(entityId, pose), Math.abs(pose.speed));
    kitLights.current = Boolean((pose.vehicle_mask & VehicleFlags.HEADLIGHTS) || ((pose.cluster_mask ?? 0) & 8));
    rally.current?.setLights(kitLights.current);
    patrol.current?.update(clock.elapsedTime,kitLights.current,steadyPatrolLights());
    body.current.position.fromArray(pose.position);
    body.current.quaternion.fromArray(pose.rotation);
    trailer?.update(pose.trailer, bodyOrigin, pose.parked_semi, body.current);
    work?.update(pose, camera.position.distanceToSquared(body.current.position), delta);
    roadParts?.update(root, world, pose.health?.road_parts ?? 0, delta, pose.wheels, pose.health?.hood, pose.speed);
    if (equipment.tatra) {
      const construction = useMotionView.getState().snapshot?.construction;
      const site = activeConstructionVehicle(construction?.equipment, entityId, vehicle.id) === HAUL_TRUCK
        ? construction?.earthworks : undefined;
      showTatraBed(equipment.tatra, site?.haul?.bedAngle ?? 0, site?.truckLoad ?? 0, delta);
    }
    if (equipment.carriage || equipment.boom) {
      const control = useMotionView.getState().snapshot?.construction?.equipment;
      const state = control?.vehicle === vehicle.id && (!control.player || control.player === entityId) ? control : undefined;
      if (equipment.carriage) equipment.carriage.position.setY(MathUtils.damp(equipment.carriage.position.y, state?.lift ?? 0, 24, delta));
      const pivot = equipment.pivot;
      if (pivot) pivot.rotation.set(0, MathUtils.damp(pivot.rotation.y, state?.swing ?? 0, 24, delta), 0);
      const load = equipment.load;
      if (load) {
        const fill = Math.cbrt((state?.bucketSoil ?? 0) / 0.55);
        load.scale.set(0.55 * fill, 0.40 * fill, 0.57 * fill);
      }
      const pivotAngles = [
        [equipment.boom, -(state?.boom ?? 0)],
        [equipment.stick, state?.stick ?? 0],
        [equipment.bucket, state?.bucket ?? 0],
      ] as const;
      for (const [pivot, target] of pivotAngles) {
        if (pivot) {
          const { x, y, z } = pivot.rotation;
          pivot.rotation.set(MathUtils.damp(x, target, 24, delta), y, z);
        }
      }
    }
    if (pose.vehicle_mask & VehicleFlags.ENGINE_ON) {
      for (const { pivot, direction } of rotors) {
        pivot.rotateY(direction * Math.min(delta, .05) * 38);
      }
    }
    if (!rolling.length && !electra) return;
    inverseRotation.copy(body.current.quaternion).invert();

    const wheels = pose.wheels;
    if (!wheels?.length) return;
    samples.length = wheels.length;
    for (let i = 0; i < wheels.length; i++) {
      wheelPose.fromArray(wheels[i].position).sub(body.current!.position).applyQuaternion(inverseRotation);
      trailer?.unbend(wheelPose, wheels[i].id);
      const sample = samples[i] ??= { left: false, y: 0, z: 0 };
      sample.left = wheelPose.x < 0;
      sample.y = wheelPose.y;
      sample.z = wheelPose.z;
    }
    if (electra && vehicle.motion === "ground") {
      electra.update(samples, wheels, pose.collider?.nominal_wheel_center_y ?? vehicle.wheelRadius - bodyOrigin, delta);
      return;
    }
    let bump = 0;
    for (const { definition, pivot, spin } of rolling) {
      // A tractor-only frame has no sample for the six parked tires.
      // Keep their last travel and spin when cab-only updates arrive.
      if (trailer?.parked.value && definition.center[2] < 0 && wheels.length === 4) continue;
      const best = hubSampleIndex(samples, definition, vehicle, modelScale);
      if (best < 0) continue;
      const wheel = wheels[best];
      // Steering is a sibling of the shell under the same origin shift.
      // Follow the simulated hub vertically even while leaning or on a bump.
      if (archiveSupra) pivot.position.y = sourceHubHeight(samples[best].y, bodyOrigin, modelScale);
      else if (workHubs) {
        pivot.position.y = workHubHeight(definition.center[1], samples[best].y, bodyOrigin, vehicle.wheelRadius, vehicle.id);
        if (streetRide.current) bump = Math.max(bump, pivot.position.y - definition.center[1]);
      } else if (vehicle.id === "stage-silverado-ambulance" && vehicle.motion === "ground") {
        // Preserve the fitted hub centers, following only actual native travel.
        const nominal = pose.collider?.nominal_wheel_center_y ?? vehicle.wheelRadius - bodyOrigin;
        pivot.position.y=ambulanceTravelHeight(definition.center[1],samples[best].y,nominal);
      } else if (vehicle.id === "review-sierra-2500-hd-double-cab" && vehicle.motion === "ground") {
        // Apply only the change from the parked hub height.
        // Keep the slight offset of each authored tire relative to its axle.
        const travel = samples[best].y + bodyOrigin - vehicle.wheelRadius;
        if (Number.isFinite(travel)) pivot.position.y = definition.center[1] + MathUtils.clamp(travel, -.125, .155);
      } else if (isMiata(vehicle.id) && vehicle.motion === "ground") {
        const nominal = pose.collider?.nominal_wheel_center_y ?? vehicle.wheelRadius - bodyOrigin;
        pivot.position.y = miataHubHeight(definition.center[1], samples[best].y, nominal,
          definition.steers ? wheel.steer_angle ?? 0 : 0);
      } else if (trophy && vehicle.motion === "ground") {
        const radius = wheel.radius ?? pose.collider?.wheel_radius ?? vehicle.wheelRadius;
        updateBajaSuspension(pivot, bajaHubHeight(definition.center[1], samples[best].y,
          bodyOrigin, radius, pose.collider?.nominal_wheel_center_y));
      }
      // The Baja's server rotation includes steering and the individual
      // contact plane. Keep the brake on that pivot and spin the tire only.
      if (trophy && vehicle.motion === "ground") {
        pivot.quaternion.fromArray(wheel.rotation).premultiply(inverseRotation).normalize();
      } else {
        const yaw = definition.steers ? (wheel.steer_angle ?? 0) : 0;
        const limit = vehicle.id === "review-shvan-92" ? 25 * Math.PI/180 :
          vehicle.id === valleyServiceId || vehicle.id === tacticalId || vehicle.id === "review-s730-2016" ||
          vehicle.id === "review-vito-ambulance" ? Math.PI/6 : Infinity;
        pivot.rotation.set(0, MathUtils.clamp(yaw, -limit, limit), 0);
      }
      const angle = MathUtils.euclideanModulo(spin.rotation.x + (wheel.wheel_speed ?? 0) * Math.min(delta, .05), 2*Math.PI);
      spin.rotation.set(angle, 0, 0);
      suspension.current?.sample(pivot);
    }
    suspension.current?.update();
    cabinRig.current?.steer(rolling.find(hub => hub.definition.steers)?.pivot.rotation.y ?? 0);
    // Give back the drop as the tires use the remaining wheel arch travel.
    if (streetRide.current) {
      const { stockY, drop } = streetRide.current;
      root.position.y = stockY - Math.max(0, Math.min(drop, .125 - bump));
      if (lamps && pickupPosition) lamps.mesh.position.y = pickupPosition.y;
    }
  }, electra ? -.1 : 0);
  // Only the local driver needs live cameras. Read the already-fitted panes
  // in chassis space, after the driving LOD and wheel pivots are installed.
  const cabin = useRef<ReturnType<typeof prepareCabinTrim>>(undefined);
  useLayoutEffect(() => () => {
    cabin.current?.dispose();
    cabin.current=undefined;
  }, [root, entityId, local, vehicle.id]);
  useFrame(({camera, clock, size}) => {
    const car=body.current;
    if (!local || !car?.visible || vehicle.motion!=="ground" || !isLocalDriverView(entityId)) {
      cabin.current?.apply();
      return;
    }
    const trim=cabin.current ??= prepareCabinTrim(car,vehicle.id,true);
    trim?.apply(driverCabinProfile(entityId),true);
    trim?.tick(clock.elapsedTime,size.width<1000,camera);
  });
  return <group ref={body} visible={false} dispose={null}>
    <group position={[0,-bodyOrigin,trophy ? -(trophyFit.frontAxle + trophyFit.rearAxle)/2 : 0]} scale={modelScale}>
      {fit ? <group rotation={[0, fit.yaw, 0]}>
        <group position={fit.position} scale={fit.scale}><primitive object={root}/></group>
      </group> : electra ? <ElectraGlidePresentation id={entityId} model={root} forkDegrees={electra.forkDegrees}/> : <primitive object={root}/>}
      {unpoweredBoatPropulsion(vehicle.id) === "paddle" && <KayakOccupants hull={entityId} vehicle={vehicle.id} model={root}/>}
      {vehicle.id === busId && <OccupiedBus id={entityId}/>}
      {lamps && <primitive object={lamps.mesh}/>}
      <primitive object={steering}/>
    </group>
  </group>;
}
