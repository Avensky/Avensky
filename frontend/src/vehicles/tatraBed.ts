import { BoxGeometry, MathUtils, Mesh, MeshStandardMaterial, type Object3D } from "three";
import layout from "../../../avenlab-server/src/assets/staging-earthworks.json";

const loadGeometry = new BoxGeometry();
const loadMaterial = new MeshStandardMaterial({ color: "#795339", roughness: 1 });

export function prepareTatraBed(root: Object3D) {
  const bed = root.getObjectByName("TatraBedPivot");
  const gate = root.getObjectByName("TatraTailgatePivot");
  if (!bed || !gate) return undefined;
  const load = new Mesh(loadGeometry, loadMaterial);
  load.scale.setScalar(0);
  load.receiveShadow = true;
  bed.add(load);
  return { bed, gate, load };
}

export function showTatraBed(rig: ReturnType<typeof prepareTatraBed>, angle: number, volume: number, dt: number) {
  if (!rig) return;
  const { bedCenter, bedLength, bedWidth, bedFloor, bedPivot } = layout.truck;
  const { bed, gate, load } = rig;
  bed.rotation.set(MathUtils.damp(bed.rotation.x, -angle, 22, dt), 0, 0);
  const gateAngle = MathUtils.clamp((angle - 0.16) * 1.7, 0, 0.95);
  gate.rotation.set(MathUtils.damp(gate.rotation.x, gateAngle, 22, dt), 0, 0);
  const spread = Math.sqrt(Math.min(1, volume / 1.45));
  const height = volume / Math.max(0.05, spread ** 2 * bedWidth * bedLength);
  load.position.set(0, bedFloor + height / 2 + 0.025 - bedPivot[1], bedCenter - bedPivot[2]);
  load.scale.set(bedWidth * spread * 0.96, height, bedLength * spread * 0.96);
}
