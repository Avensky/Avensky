import { Box3, InstancedMesh, Matrix4, Mesh, Ray, SkinnedMesh, Vector3, type Object3D } from "three";

// The crew export inserts 12 triangles before these panes and moves the bed
// 390 mm aft. Each end of a stack has its own narrow, curved indicator strip.
// Keep those strips separate from the two red chambers, including on hazards.
type Pane = readonly [number, number, number, number, number, number, number, number, number];
const signals: Pane[] = [
  [6,18567,18615, .85681, .93091,1.17829,1.19421,-2.46812,-2.36864],
  [7,18954,19002,-.91493,-.83818,1.17841,1.19467,-2.47500,-2.37524],
  [6,18723,18789, .85631, .93743, .89160, .90751,-2.46786,-2.35132],
  [7,19110,19176,-.92185,-.83764, .89133, .90760,-2.47389,-2.35681],
];
// Both cabs and the distance mesh share four inserts in the instrument
// cover. Measure in single-cab coordinates like the rear panes above.
const front: Pane[] = [
  [6,171,189, .77850, .84746,1.00036,1.08026,2.20597,2.27126],
  [7,756,774,-.85892,-.79025,1.00151,1.08150,2.20189,2.26751],
  [6,444,756, 1.00263, 1.02789,.91585,.93521,2.13463,2.16399],
  [7,1029,1341,-1.03901,-1.01388,.91728,.93666,2.12983,2.15931],
];
// The Crew Cab already measures its reverse pair in pickupRoadOptics.
const reverse: Pane[] = [
  [11,8748,8772, .86304, .88549,.92659,1.00683,-2.49235,-2.47521],
  [11,8820,8844,-.86898,-.84648,.92626,1.00525,-2.49445,-2.48049],
];

// Neither cab includes a separate third brake lamp. Fit a narrow LED strip
// directly to the upper rear header, following its crown at both detail levels.
function highStop(root: Object3D, local: Matrix4, crew: boolean) {
  const body = root.getObjectByName("F150_Body");
  if (!(body instanceof Mesh) || body instanceof InstancedMesh || body instanceof SkinnedMesh ||
      !body.visible || body.parent?.name !== (crew ? "F150_Crew_Cab" : "F150_Single_Cab")) return;
  const {index, attributes:{position}, drawRange} = body.geometry;
  const far = crew && position?.count === 19644;
  if (position?.itemSize !== 3 || position.count !== (far ? 19644 : crew ? 39734 : 35636) ||
      index?.count !== (far ? 65829 : crew ? 173241 : 157620) || drawRange.start || drawRange.count < index.count) return;
  const header = new Matrix4().multiplyMatrices(local, body.matrixWorld);
  const ray = new Ray(new Vector3(), new Vector3(0,0,1)), hit = new Vector3();
  const read = (i:number) => new Vector3().fromBufferAttribute(position,index.getX(i)).applyMatrix4(header);
  const strip: number[] = [];
  for (const x of [-.116,0,.116]) for (const y of [1.856,1.887]) {
    const z = (y === 1.856 ? -.585 : -.571) - (crew ? .39 : 0);
    ray.origin.set(x,y,z-.01);
    for (let i = far ? 2130 : 3246; i < (far ? 2163 : 3312); i+=3) {
      if (!ray.intersectTriangle(read(i),read(i+1),read(i+2),false,hit) || Math.abs(hit.z-z) > .003) continue;
      strip.push(x,y,hit.z-.0015);
      break;
    }
  }
  if (strip.length === 18) return strip;
}

// Append to the existing lens draw. A damaged optional group must never
// remove the working headlights and stacked red lamps or light shared trim.
export function addFordRearLamps(root: Object3D, local: Matrix4, tail: Mesh, crew: boolean,
    xyz: number[], roles: number[], faces: number[]) {
  const p = new Vector3(), bounds = new Box3();
  const addPair = (panes: Pane[], mesh: Mesh, dz = 0, indexOffset = 0) => {
    const { index, attributes:{position} } = mesh.geometry;
    if (!index || position?.itemSize !== 3) return false;
    const frame = new Matrix4().multiplyMatrices(local,mesh.matrixWorld);
    const start = roles.length, count = faces.length;
    for (const [role,first,end,x,X,y,Y,z,Z] of panes) {
      const remap = new Map<number,number>();
      bounds.makeEmpty();
      for (let i=first; i<end; i++) {
        const v=index.getX(i+indexOffset);
        if (!remap.has(v)) {
          p.fromBufferAttribute(position,v).applyMatrix4(frame);
          bounds.expandByPoint(p);
          remap.set(v,roles.length);
          xyz.push(p.x,p.y,p.z);
          roles.push(role);
        }
        faces.push(remap.get(v)!);
      }
      if (!(bounds.min.distanceTo(p.set(x,y,z+dz)) < .003 && bounds.max.distanceTo(p.set(X,Y,Z+dz)) < .003)) {
        xyz.length = start*3;
        roles.length = start;
        faces.length = count;
        return false;
      }
    }
    return true;
  };
  // The crew stretches equally fore and aft. Only its tail has extra indices.
  const extension = crew ? .39 : 0;
  const turns = addPair(signals,tail,-extension,crew ? 36 : 0);
  const backup = crew || addPair(reverse,tail);
  const cab = tail.parent;
  if (cab?.visible && cab.name === (crew ? "F150_Crew_Cab" : "F150_Single_Cab")) {
    const lenses = cab.children.filter(child => child.name === "F150_Lens");
    const lens = lenses[0];
    if (lenses.length === 1 && lens instanceof Mesh && !(lens instanceof InstancedMesh || lens instanceof SkinnedMesh) &&
        lens.visible && !Array.isArray(lens.material) &&
        lens.material.visible && lens.material.name === "Lens" &&
        lens.geometry.attributes.position?.count === 528 && lens.geometry.index?.count === 1341 &&
        !lens.geometry.drawRange.start && lens.geometry.drawRange.count >= 1341) {
      // All four or none. Keep the normal edge fallback if a lens has moved.
      const first = roles.length;
      const fitted = addPair(front,lens,extension);
      const trim = fitted && crew ? cab.getObjectByName("F150_Graphite") : undefined;
      if (trim instanceof Mesh && trim.parent === cab &&
          trim.geometry.attributes.position?.count === 39671 && trim.geometry.index?.count === 79227) {
        // The road trim cuts farther into the left repeater than the right.
        // Offset only their emission along each corner after checking stock bounds.
        for (let i=first; i<roles.length; i++) {
          const x = xyz[i*3];
          if (Math.abs(x) <= 1) continue;
          const lift = x > 0 ? .0025 : .001;
          xyz[i*3] += Math.sign(x)*lift;
          xyz[i*3+2] += lift;
        }
      }
    }
  }
  const strip = highStop(root,local,crew);
  if (strip) {
    const a = roles.length;
    xyz.push(...strip);
    roles.push(5,5,5,5,5,5);
    for (const i of [a,a+2]) faces.push(i,i+1,i+2, i+2,i+1,i+3);
  }
  return {brakes:strip ? 4 : 0, backup, complete:!!strip && turns && backup};
}
