import { Color, CylinderGeometry, InstancedMesh, MeshStandardMaterial, Object3D, Vector3 } from "three";
import { useCommittedResource } from "../../game/characters/useCommittedResource";
import { standingSpots } from "./busLayout";

// Each loop and its clamp attach to the original rail. The lower grip
// shares its centre with the standing hero's hand target.
function makeHandholds() {
  const batch = new InstancedMesh(new CylinderGeometry(1,1,1,10), new MeshStandardMaterial({ roughness:.7 }), standingSpots.length*4);
  batch.name = "city-bus-handholds";
  batch.raycast = () => {};
  const part = new Object3D(), up = new Vector3(0,1,0), axis = new Vector3();
  let i = 0;
  function segment(a: Vector3, b: Vector3, radius: number, color: string) {
    part.position.lerpVectors(a, b, .5);
    part.scale.set(radius, a.distanceTo(b), radius);
    part.quaternion.setFromUnitVectors(up, axis.subVectors(b, a).normalize());
    part.updateMatrix();
    batch.setColorAt(i, new Color(color));
    batch.setMatrixAt(i++, part.matrix);
  }
  for (const spot of standingSpots) {
    const [x,y,z] = new Vector3(...spot.position).add(new Vector3(...spot.right)).toArray();
    const rail = new Vector3(x, 2.186, z);
    segment(new Vector3(x,y,z-.079), new Vector3(x,y,z+.079), .016, "#f0b742");
    for (const s of [-1,1]) segment(new Vector3(x,y,z+s*.072), rail, .012, "#ecad3b");
    segment(new Vector3(x,rail.y,z-.03), new Vector3(x,rail.y,z+.03), .028, "#45525a");
  }
  return { batch, dispose() { batch.dispose(); batch.geometry.dispose(); batch.material.dispose(); } };
}

export function BusHandholds() {
  const handles = useCommittedResource(makeHandholds);
  return handles && <primitive object={handles.batch} dispose={null}/>;
}
