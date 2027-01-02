import { useCallback, useLayoutEffect, useMemo, useRef, lazy, Suspense } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Group } from "three";
import { garageParkingPose as parked, garageParkingFootprint } from "./garageParkingCamera";
import { garageBayOpening, setGarageBayOpen } from "./garageBayMotion";
import { GARAGE_BAY_DOORS } from "./garageDoorLayout";
import { useGarageParkingVehicle } from "./garageParkingVehicle";
import { approachBay, bodySpan, initialGaragePose, moveGarageCar, rearClearOfBays, type CarFootprint } from "./garageParkingPhysics";
import { GarageDepartureDrive } from "./garageDepartureRoute";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { bindParkingWake, garageDepartureAudio, parkingDriveInput, useGarageParking } from "./garageParkingStore";

import { usePersonalGarage } from "../../store/social/personalGarage";
import { garageParkingObstacles } from "./garageServiceLayout";
import { GarageVehicleBoundary, LoadingGarageVehicle } from "./GarageVehicleLoading";

const GarageParkedVehicle = lazy(() => import("./GarageParkedVehicle").then(module => ({ default: module.GarageParkedVehicle })));
const ParkedPickup = lazy(()=>import("./ParkedPickup"));
let retainedKey: string | undefined;
let appliedProjection: ReturnType<typeof useGarageParkingVehicle>["projection"] = null;

type DisplayProps = { parkingKey: string; vehicle: ReturnType<typeof useGarageParkingVehicle>;
  inside?: () => boolean; onFootprint?: (size: CarFootprint) => void };

function ParkedDisplay({ parkingKey, vehicle, inside, onFootprint }: DisplayProps) {
  const attempt = useGarageParking(state => state.vehicleLoadAttempt);
  const key = parkingKey + "/" + vehicle.key;
  return <GarageVehicleBoundary resetKey={`${key}/${attempt}`} model={vehicle.craft ? undefined : vehicle.model}>
    <Suspense fallback={<LoadingGarageVehicle />}>
      {vehicle.craft ? <ParkedPickup key={key} vehicle={vehicle.craft} onFootprint={onFootprint}/>
        : <GarageParkedVehicle model={vehicle.model} onFootprint={onFootprint} inside={inside} />}
    </Suspense>
  </GarageVehicleBoundary>;
}

/** A workshop preview never subscribes to the parking controller or steps a second car. */
export function GarageParkingMotion({ parkingKey, inside, previewOnly }: {
  parkingKey: string; inside?: () => boolean; previewOnly?: boolean;
}) {
  const vehicle = useGarageParkingVehicle();
  if (!previewOnly) return <LocalParking parkingKey={parkingKey} inside={inside} vehicle={vehicle} />;
  const pose = initialGaragePose();
  return <group name="garage-parked-display" position={[pose.x, 0, pose.z]} rotation-y={pose.yaw}>
    <ParkedDisplay parkingKey={parkingKey} vehicle={vehicle} />
  </group>;
}

function LocalParking({ parkingKey, inside, vehicle }: DisplayProps) {
  const layout = usePersonalGarage(state => state.layout);
  const obstacles = useMemo(() => garageParkingObstacles(layout), [layout]);
  const key = parkingKey + "/" + vehicle.key;
  const projection = vehicle.projection;
  const host = useRef<Group>(null);
  const car = garageParkingFootprint;
  const outside = useRef(false);
  const dirty = useRef(true);
  const departure = useRef<GarageDepartureDrive | null>(null);
  const savedPose = useRef<typeof parked | null>(null);
  const activeBay = useRef(-1);
  const wake = useThree(state => state.invalidate);
  useLayoutEffect(() => { departure.current = null; }, [obstacles]);
  const onFootprint = useCallback((dimensions: CarFootprint) => {
    if (Math.abs(dimensions.width - car.width) > .01 || Math.abs(dimensions.length - car.length) > .01 ||
        Math.abs(dimensions.height - car.height) > .01)
      departure.current = null;
    Object.assign(car, dimensions);
    dirty.current = true;
    wake();
  }, [car, wake]);
  useLayoutEffect(() => {
    // An explicit re-projection re-centres even the same vehicle. Merely
    // visiting the catalog or loading another LOD preserves a manual park.
    if (retainedKey !== key || (projection && projection !== appliedProjection) || rearClearOfBays(parked, car)) {
      Object.assign(parked, initialGaragePose());
      departure.current = null;
    }
    if (projection) appliedProjection = projection;
    retainedKey = key;
    outside.current = false;
    dirty.current = true;
    if (useGarageParking.getState().departurePhase) savedPose.current = { ...parked };
    const unbind = bindParkingWake(wake);
    const unsubscribe = useGarageParking.subscribe((state, previous) => {
      if (state.departurePhase && !previous.departurePhase) {
        savedPose.current = { ...parked };
        departure.current = null;
        outside.current = false;
      } else if (!state.departurePhase && previous.departurePhase) {
        if (savedPose.current) Object.assign(parked, savedPose.current);
        departure.current = null;
        savedPose.current = null;
      }
      if (state.driving === previous.driving && state.departurePhase === previous.departurePhase) return;
      parked.speed = 0;
      // A cancelled handoff must leave the car accessible from inside. Preserve
      // a manual parking spot anywhere in the garage.
      if (previous.driving && !state.driving && rearClearOfBays(parked, car))
        Object.assign(parked, initialGaragePose());
      if (state.driving) outside.current = false;
      dirty.current = true;
      wake();
    });
    wake();
    return () => {
      parked.speed = 0;
      unbind();
      unsubscribe();
      if (activeBay.current >= 0) setGarageBayOpen(activeBay.current, false);
      activeBay.current = -1;
      // A later visit to the menu starts inside after a completed world departure.
      if (rearClearOfBays(parked, car)) retainedKey = undefined;
    };
  }, [key, projection, car, wake]);

  useFrame(({ camera }, delta) => {
    if (!host.current) return;
    const session = useGarageParking.getState();
    const phase = session.departurePhase;
    if (!session.driving && !phase && !dirty.current) return;
    dirty.current = false;
    const input = parkingDriveInput(delta);
    const loadedCar = host.current.getObjectByName("garage-parked-vehicle");
    if ((session.driving || phase) && (loadedCar?.userData.model !== vehicle.key || loadedCar.userData.tier !== "full")) {
      parked.speed = 0;
      return;
    }
    if (phase === "boarding" || phase === "rolling") {
      departure.current ??= new GarageDepartureDrive(parked, car, obstacles);
      if (!departure.current.prepare()) {
        session.failDeparture("There’s no driving path from this spot. Use Drive to reposition the car.");
        return;
      }
      if (phase === "rolling" &&
          departure.current.step(parked, delta, garageBayOpening, usePreferencesStore.getState().reducedMotion) === "blocked") {
        session.failDeparture("The path out is blocked. Use Drive to reposition the car.");
        return;
      }
    } else if (session.driving && !session.joining) {
      moveGarageCar(parked, car, input, delta, garageBayOpening, obstacles);
    } else parked.speed = 0;
    host.current.position.set(parked.x, 0, parked.z);
    host.current.rotation.y = parked.yaw;
    const bay = approachBay(parked, car);
    // After parking, hold a shutter only while the body actually straddles its opening.
    const cleared = rearClearOfBays(parked, car);
    const driveUp = (session.driving || phase === "rolling") && (!cleared || parked.speed < 0 || input.throttle < 0);
    const wallZ = GARAGE_BAY_DOORS[0].position[2];
    const inDoor = !cleared && Math.abs(parked.z - wallZ) < bodySpan(car, parked.yaw).z + .25;
    // A rejected or delayed handoff leaves the driver on the apron. Keep the
    // sightline through the same doorway until the chase camera also clears it.
    const cameraInBay = (session.driving || !!phase) && cleared && activeBay.current >= 0 && camera.position.z < wallZ + .4;
    // Start the roll-up while the driver walks across the deck. Keep the planned
    // path lit through takeoff even before proximity would open the shutter.
    // Cancellation clears the plan and restores the parked pose above.
    const plannedBay = !cleared && (phase === "boarding" || phase === "rolling") ? departure.current?.exitBay ?? -1 : -1;
    let wanted = plannedBay >= 0 ? plannedBay : driveUp ? bay : -1;
    if (inDoor && bay >= 0) wanted = bay;
    if (cameraInBay) wanted = activeBay.current;
    if (activeBay.current !== wanted) {
      if (activeBay.current >= 0) setGarageBayOpen(activeBay.current, false);
      if (wanted >= 0) setGarageBayOpen(wanted, true);
      activeBay.current = wanted;
    }
    if (phase === "rolling") {
      garageDepartureAudio()?.move(parked.speed);
      if (cleared) {
        garageDepartureAudio()?.apron();
        parked.speed = 0;
        session.reachApron();
      }
    }
    if (cleared && !outside.current && session.driving) {
      parked.speed = 0;
      void session.depart(vehicle.heroId);
    }
    if (!cleared && outside.current && session.error) session.clearError();
    outside.current = cleared;
    // Boarding owns the actor frames. A slow asset load can sleep once its route is known.
    if (parked.speed || phase === "rolling" || departure.current?.planning) wake();
  }, -1.5);
  return <group name="garage-parked-car-motion" ref={host}>
    <ParkedDisplay parkingKey={parkingKey} vehicle={vehicle} onFootprint={onFootprint} inside={inside} />
  </group>;
}
