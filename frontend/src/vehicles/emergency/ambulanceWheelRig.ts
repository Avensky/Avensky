import { Group, Matrix4, Vector3, type Object3D } from "three";
import { registerWheelHub } from "../tools/wheelAxis.ts";

type Definition = {name:string;center:number[];steers:boolean;left:boolean};
/** Detach a measured wheel into a root-frame hub while retaining its entire
 * authored mesh pose. The original fitted geometry is not re-centered. */
export function mountAmbulanceWheel<T extends Definition>(root:Object3D, steering:Group, definition:T) {
  const mesh=root.getObjectByName(definition.name);
  if(!mesh || definition.center.length!==3 || !definition.center.every(Number.isFinite))return;
  const center=new Vector3().fromArray(definition.center);
  const transform=new Matrix4().makeTranslation(-center.x,-center.y,-center.z).multiply(mesh.matrixWorld);
  const pivot=new Group(),spin=new Group();
  pivot.position.copy(center);registerWheelHub(pivot);
  steering.add(pivot);pivot.add(spin);spin.add(mesh);
  mesh.matrixAutoUpdate=false;mesh.matrix.copy(transform);
  mesh.matrixWorldNeedsUpdate=true;
  return {definition,pivot,spin};
}
export function ambulanceTravelHeight(authoredY:number, sampleY:number, nominalY:number) {
  const delta=sampleY-nominalY;
  return Number.isFinite(delta)?authoredY+Math.max(-.125,Math.min(.155,delta)):authoredY;
}
