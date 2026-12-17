import { MathUtils, Matrix4, Quaternion, Vector3, type PerspectiveCamera } from "three";
import { GARAGE_ENTRY_BAY } from "./garageDoorLayout";
import { GARAGE_STATIONS } from "./garageStations";
import type { GarageEntryShot } from "./LiveGarage";
import { garageParkingPose } from "./garageParkingCamera";
import { GARAGE_PARKING } from "./garageServiceLayout";
import type { GarageCarFootprint } from "./GarageParkedVehicle";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";

export const boardingDoor = { opening: 0 };
// The car and actor sample the same measurements, including on the small embedded exterior.
export const boardingCar: GarageCarFootprint = { width: 2.03, length: 4.34, height: 1.24 };

export function parkedDriverStation(model: VehicleModelId, dimensions: GarageCarFootprint) {
  const measured = GARAGE_STATIONS[model];
  const source = measured?.kind === "wheel" ? measured : GARAGE_STATIONS.brz;
  if (source.kind !== "wheel") throw Error("The garage loaner needs a driver seat.");
  // The fleet meshes are floor centred; the detailed art's road stations use several exporter origins.
  const roof = dimensions.height - .045;
  const lift = roof - source.roof;
  const up = ([x, y, z]: readonly number[]) => [x, y + lift, z] as const;
  return { ...source, seat: up(source.seat), roof, pedals: up(source.pedals), rim: up(source.rim),
    steeringParts: undefined, drivingSet: undefined };
}

export function boardingCamera(model: VehicleModelId, fixed = false): GarageEntryShot {
  const aim = new Vector3(), eye = new Vector3(), up = new Vector3(0,1,0);
  const side = Math.sign(parkedDriverStation(model, boardingCar).seat[0]);
  const origin = fixed ? { ...garageParkingPose } : garageParkingPose;
  const [deckX, , deckZ] = GARAGE_PARKING.position;
  const onDeck = Math.hypot(origin.x - deckX, origin.z - deckZ) < .35 && Math.cos(origin.yaw) > .98;
  let tall = false;
  function orbit(camera: PerspectiveCamera) {
    const { x, z, yaw } = origin;
    if (onDeck) {
      // Look past the walking driver toward the opening shutter. An opposite
      // driver's door needs a higher eye just inside the wall-mounted tube rack.
      if (side < 0) {
        aim.set(x + .85, .73, z + .20);
        camera.position.set(x - 1.08, 3.70, z - 5.95);
      } else {
        aim.set(x + (tall ? .49 : .34), .70, z + .20);
        camera.position.set(x + (tall ? 4.40 : 4.25), tall ? 3.20 : 2.57, z - (tall ? 6.38 : 4.84));
      }
      camera.lookAt(aim);
      return;
    }
    aim.set(0, .85, 0).applyAxisAngle(up,yaw);
    // Keep the walker and the driver's side together, even with the reduced portrait field of view.
    aim.x += MathUtils.lerp(x, 0, .24); aim.z += MathUtils.lerp(z, 0, .24);
    eye.set(side * (tall ? 4.5 : 3.9), tall ? 2.52 : 1.9, tall ? 4.25 : 2.7).applyAxisAngle(up,yaw);
    if (fixed) {
      // A single locked-off shot shows the character board and leave, with no following pan.
      eye.set(5.8, 3.2, -4.2);
      aim.z += 1.15;
    }
    camera.position.copy(eye).add(aim);
    camera.position.x = MathUtils.clamp(camera.position.x, -5.95, 8.25);
    camera.position.z = MathUtils.clamp(camera.position.z, -5.65, 8.4);
    camera.lookAt(aim);
  }
  return { subject: "ready", frame(camera,w,h) {
    tall = h > w;
    // Hold horizontal clearance on phones, with more headroom for a taller cab.
    const wide = side < 0 || boardingCar.length > 5;
    const span = tall ? (wide ? .55 : .43) : (wide ? .70 : .58);
    camera.fov = onDeck ? Math.max(wide ? 55 : 47, 2 * MathUtils.radToDeg(Math.atan(span * h / w))) : tall ? 70 : 55;
    camera.clearViewOffset(); camera.updateProjectionMatrix(); orbit(camera);
  }, orbit };
}

/** The manual Driver view uses the same eye as departure, without waiting for the shutter. */
export function departureCamera(model: VehicleModelId, chase: GarageEntryShot, immediate = false): GarageEntryShot {
  const up = new Vector3(0, 1, 0), eye = new Vector3(), target = new Vector3();
  const view = new Matrix4(), rotation = new Quaternion();
  const station = GARAGE_STATIONS[model];
  const seat = station?.kind === "wheel" ? station : parkedDriverStation(model, boardingCar);

  function blend(camera: PerspectiveCamera) {
    const car = garageParkingPose;
    const threshold = GARAGE_ENTRY_BAY.position[2];
    const t = immediate ? 1 : MathUtils.smoothstep(car.z, threshold - 4, threshold + 1);
    if (t === 0) return;
    eye.set(seat.seat[0], boardingCar.height - .205, seat.seat[2] + .32).applyAxisAngle(up, car.yaw);
    eye.x += car.x;
    eye.z += car.z;
    target.set(Math.sin(car.yaw), -.035, Math.cos(car.yaw)).add(eye);
    rotation.setFromRotationMatrix(view.lookAt(eye, target, up));
    camera.position.lerp(eye, t);
    camera.quaternion.slerp(rotation, t);
  }
  return {
    subject: "ready",
    frame(camera, w, h) { chase.frame(camera, w, h); blend(camera); },
    orbit(camera, x, y) { chase.orbit(camera, x, y); blend(camera); },
  };
}
