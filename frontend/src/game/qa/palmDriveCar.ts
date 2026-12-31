import { Group, Mesh } from "three";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { vehicleModelUrl } from "../../vehicles/assetCatalog";
import { extractBrzWheels, seatBrzContact } from "../../vehicles/tools/brzWheelRig";
import { fitMovingHub, seatFactoryHub } from "../../vehicles/tools/factoryWheelFit";
import { batchStaticVehicleMeshes } from "../../vehicles/tools/staticVehicleBatches";
import { prepareVehicleVisual, updateVehicleGlass } from "../../vehicles/tools/vehicleMaterials";
import { measureVisualReference, solveVisualAlignment } from "../../vehicles/tools/visualAlignment";
import { loadTrialPreview } from "../preview/loadTrialPreview";
import { disposeVehicleAsset } from "../preview/disposeVehicleAsset";

export type PalmFrame = { position: number[]; rotation: number[]; wheels?: unknown[] };
type Wheel = PalmFrame & { id: string; wheel_speed?: number };

export function validPose(value: unknown): value is PalmFrame {
  const p = value as PalmFrame | null;
  return Array.isArray(p?.position) && p.position.length === 3 && p.position.every(Number.isFinite)
    && Array.isArray(p.rotation) && p.rotation.length === 4 && p.rotation.every(Number.isFinite);
}

// Same stock body registration and world-space wheel rig as Brz.tsx, with
// exclusive asset ownership and no dependency on the gameplay network store.
export async function loadPalmBrz(signal: AbortSignal) {
  const path = vehicleModelUrl("brz");
  if (!stagingAssetsEnabled || !assetAvailable(path)) throw Error("BRZ unavailable");
  const raw = await loadTrialPreview(path, signal);
  const release = [() => disposeVehicleAsset(raw)];
  const dispose = () => { for (const free of release.splice(0).reverse()) free(); };
  try {
    signal.throwIfAborted();
    const visual = prepareVehicleVisual(raw, "brz");
    release.push(visual.dispose);
    updateVehicleGlass(visual.glassMaterials, false, 1);
    const model = visual.root.getObjectByName("VEHICLE_ROOT") ?? visual.root;
    model.removeFromParent();
    const rig = new Group(), body = new Group(), mount = new Group();
    const wheels = extractBrzWheels(model, true).filter(w => w !== null);
    if (wheels.length !== 4) throw Error("Incomplete BRZ");
    const hubs = wheels.map(w => {
      seatFactoryHub("brz", w.corner, w.carrier.position);
      return w.carrier;
    });
    const factory = hubs.map(h => h.position.clone());
    mount.add(model);
    body.add(mount);
    rig.add(body, ...hubs);
    const reference = measureVisualReference(body, mount, hubs);
    const batches = batchStaticVehicleMeshes(mount);
    release.push(() => batches.dispose());
    rig.traverse(node => { if (node instanceof Mesh) node.castShadow = true; });
    rig.visible = false;
    let aligned = false;
    function update(frame: PalmFrame, delta: number) {
      if (!aligned && "collider" in frame && frame.collider) {
        const shape = frame.collider as Parameters<typeof solveVisualAlignment>[1];
        mount.position.fromArray(solveVisualAlignment(reference, shape).offset);
        aligned = true;
      }
      rig.visible = true;
      body.position.fromArray(frame.position);
      body.quaternion.fromArray(frame.rotation);
      const samples = (frame.wheels ?? []).filter((w): w is Wheel =>
        validPose(w) && "id" in w && typeof w.id === "string");
      wheels.forEach((wheel, index) => {
        const { carrier, corner, radius, axle, spin } = wheel;
        const sample = samples.find(s => s.id.toLowerCase() === corner);
        if (sample) {
          carrier.position.fromArray(sample.position);
          fitMovingHub("brz", corner, body, carrier.position);
          carrier.quaternion.fromArray(sample.rotation);
          if (Number.isFinite(sample.wheel_speed)) wheel.angle += sample.wheel_speed! * Math.min(delta, .05);
          spin.quaternion.setFromAxisAngle(axle, wheel.angle);
        } else {
          carrier.position.copy(factory[index]).add(mount.position).applyQuaternion(body.quaternion).add(body.position);
          carrier.quaternion.copy(body.quaternion);
        }
        seatBrzContact(body, carrier.position, radius);
      });
    }
    return { rig, update, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
