import { moveCargoPlate } from "../cosmetics/trialPlateFit.ts";
import { mountWorkShell } from "./workShell.ts";
import { BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4,
  Mesh, MeshStandardMaterial, Quaternion, SkinnedMesh, Sphere, Vector3, type Object3D } from "three";

type Span = [number, number];
type Leaf = {
  sheet: Span[]; glass: number;
  outside: number[]; inside: number[]; steps: number[];
};
// Inclusive triangles of the skins, inner liners, window returns and the
// recessed registration pocket. The lamps, bumper and roof stay on the van.
const doors: Leaf[] = [
  {
    sheet: [[1068,1068],[1118,1152],[1336,1340],[1342,1343],[1345,1347],[2833,2864],
      [2907,2908],[2911,2912],[2915,2926]],
    glass: 17,
    outside: [1064,1062,1110,1111,1113,1115,1117,1119,1121,1123,1125,1128,1095,1097,1099,1101,1103,1063,1064],
    inside: [1238,1236,1272,1273,1275,1277,1280,1302,1324,1327,1331,1238],
    steps: [0,2,4,5,6,7,10,12,13,14,15,18],
  },
  {
    sheet: [[1069,1117],[1341,1341],[1344,1344],[1737,1744],[2909,2910],[2913,2914],
      [3143,3150],[3153,3184],[3241,3252],[3257,3276]],
    glass: 54,
    outside: [1064,1065,1069,1071,1073,1078,1080,1082,1084,1086,1088,1090,1093,1095,1097,1099,1101,1103,1063,1064],
    inside: [1238,1725,1712,1713,1715,1717,1720,1302,1324,1327,1331,1238],
    steps: [0,2,5,6,7,8,11,13,14,15,16,19],
  },
];

function usable(mesh: Object3D | undefined, glass: boolean): mesh is Mesh {
  if (!(mesh instanceof Mesh) || mesh instanceof SkinnedMesh || mesh instanceof InstancedMesh || !mesh.visible ||
      Array.isArray(mesh.material) || !mesh.material.visible || mesh.material.name !== (glass ? "Van01Glass" : "Van01")) return false;
  const g: BufferGeometry = mesh.geometry, { position, normal, uv } = g.attributes;
  const n = glass ? 149 : 3826;
  if (g.index?.count !== (glass ? 465 : 9831)) return false;
  // Ranges depend on the exact triangle order, including the plate recess.
  let order = 0;
  for (let i = 0; i < g.index.count; i++) order = (Math.imul(order,31) + g.index.getX(i)) | 0;
  return order === (glass ? -959881801 : 1684843463) && !g.groups.length && !g.drawRange.start &&
    g.drawRange.count >= g.index.count && position?.count === n && position.itemSize === 3 &&
    normal?.count === n && normal.itemSize === 3 && uv?.count === n && uv.itemSize === 2;
}

function landmark(g: BufferGeometry, t: number, x: number, y: number, z: number, u: number, v: number) {
  const {position,uv} = g.attributes, i = g.index!.getX(3*t);
  return Math.abs(position.getX(i)-x)<.001 && Math.abs(position.getY(i)-y)<.001 &&
    Math.abs(position.getZ(i)-z)<.001 && Math.abs(uv.getX(i)-u)<.0001 && Math.abs(uv.getY(i)-v)<.0001;
}

function bridge(points: number[], outer: Vector3[], inner: Vector3[], steps: number[]) {
  const face = (a: Vector3,b: Vector3,c: Vector3) => points.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  for (let i = 1; i < steps.length; i++) {
    const from = steps[i-1], to = steps[i];
    const middle = Math.floor((from + to)/2);
    for (let j = from; j < to; j++) face(outer[j],outer[j+1],inner[j < middle ? i-1 : i]);
    face(outer[middle],inner[i],inner[i-1]);
  }
}

// The exported liner runs right to the interior wall. Turn its perimeter
// back inside the painted edge to clear the pillars. Keep every UV, window
// opening and face normal. Both skins and all glass use the stock materials.
const inset = [[.898,.688],[.878,1.384],[.857,1.601],[.812,1.815],[.76,1.955],[.694,2.010],[0,2.058]];
function build(root: Object3D, body: Mesh, glass: Mesh, frame: Matrix4) {
  const parents = [body,glass], source: BufferGeometry[] = parents.map(p => p.geometry);
  const fixed = source.map(g => g.clone());
  const inverse = frame.clone().invert();
  const shared = new MeshStandardMaterial({ color: 0x333840, roughness: .86, side: DoubleSide });
  const group = new Group(), owned: BufferGeometry[] = [...fixed];
  const jamb: number[] = [];
  function seal(parent: Group, name: string, points: number[]) {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(points,3));
    g.computeVertexNormals();
    const mesh = new Mesh(g,shared);
    mesh.name = name;
    owned.push(g);
    parent.add(mesh);
  }
  const panels = doors.map(({sheet, glass: start, outside, inside, steps}, k) => {
    const side = k ? -1 : 1;
    const point = (i: number) => new Vector3().fromBufferAttribute(source[0].attributes.position,i).applyMatrix4(frame);
    const outer = outside.map(point), inner = inside.map(point);
    const liner = inner.map(p => p.clone()), changed = new Map<string,Vector3>();
    inset.forEach(([x,y],i) => {
      const v = liner[i+1];
      v.set(x ? side*x : v.x, y, v.z);
      changed.set(inner[i+1].toArray().join(","),v);
    });
    const panel = new Group();
    panel.name = k ? "Van cargo right" : "Van cargo left";
    group.add(panel);
    const edge: number[] = [];
    bridge(edge,outer,liner,steps);
    // Sill, outer pillar and lintel form one continuous opening. The two
    // central door edges swing away, with no fixed bar in the cargo aisle.
    bridge(jamb,outer,inner,steps.slice(0,8));
    seal(panel,"Cargo door edge",edge);
    const parts = parents.map((base, layer) => {
      const ranges: Span[] = layer ? [[start,start+19]] : sheet;
      const { position,normal,uv } = source[layer].attributes;
      const index = source[layer].index!, still = fixed[layer].index!;
      const xyz: number[] = [], norms: number[] = [], coords: number[] = [], faces: number[] = [];
      const remap = new Map<number,number>(), p = new Vector3();
      for (const [a,b] of ranges) for (let i = a*3; i < (b+1)*3; i++) {
        const j = index.getX(i);
        // Preserve the original offsets for the lamp and mirror fits.
        still.setX(i,index.getX(i-i%3));
        if (!remap.has(j)) {
          remap.set(j,remap.size);
          p.fromBufferAttribute(position,j);
          const revised = !layer && changed.get(p.clone().applyMatrix4(frame).toArray().join(","));
          if (revised) p.copy(revised).applyMatrix4(inverse);
          xyz.push(p.x,p.y,p.z);
          norms.push(normal.getX(j),normal.getY(j),normal.getZ(j));
          coords.push(uv.getX(j),uv.getY(j));
        }
        faces.push(remap.get(j)!);
      }
      const g = new BufferGeometry();
      g.setAttribute("position",new Float32BufferAttribute(xyz,3));
      g.setAttribute("normal",new Float32BufferAttribute(norms,3));
      g.setAttribute("uv",new Float32BufferAttribute(coords,2));
      if (source[layer].hasAttribute("mirrorPane")) g.setAttribute("mirrorPane",new Float32BufferAttribute(new Float32Array(remap.size),1));
      g.setIndex(faces);
      const mesh = new Mesh(g,base.material);
      mesh.name = layer ? "Cargo glazing" : "Cargo door";
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(frame);
      mesh.castShadow = base.castShadow;
      mesh.receiveShadow = base.receiveShadow;
      panel.add(mesh);
      owned.push(g);
      return mesh;
    });
    return { panel, side, parts };
  });
  seal(group,"Cargo jamb",jamb);
  const restorePlate = moveCargoPlate(body,panels[1].parts[0]);
  // Two pairs of short links span the jamb pins and the inner edges of the
  // doors. Keep the arms and all eight pins in a single hardware draw.
  const hinges = new InstancedMesh(new CylinderGeometry(1,1,1,8),shared,12);
  hinges.name = "Cargo hinges";
  hinges.boundingSphere = new Sphere(new Vector3(0,1,-2.8),1.3);
  owned.push(hinges.geometry);
  group.add(hinges);
  const anchor = new Vector3(), end = new Vector3(), span = new Vector3();
  const up = new Vector3(0,1,0), size = new Vector3(), q = new Quaternion(), joint = new Matrix4();
  function pin(i: number, point: Vector3) {
    hinges.setMatrixAt(i,joint.compose(point,q.identity(),size.set(.016,.067,.016)));
  }
  root.add(group);
  parents.forEach((base,i) => mountWorkShell(base, fixed[i]));
  return {
    set(t: number) {
      // First pull clear of the tapered jamb, then swing through 90°.
      // Recompute from rest so repeated seeks cannot accumulate drift.
      let slot = 0;
      const lift = Math.min(1,t/.12);
      const u = Math.max(0,(t-.12)/.88);
      const angle = u*u*(3-2*u)*Math.PI/2;
      const sin = Math.sin(angle), turn = 1-Math.cos(angle);
      for (const {panel,side,parts} of panels) {
        panel.rotation.y = -side*angle;
        panel.position.set(side*(.975*turn - (2.62 + .18*turn)*sin + .002*lift), 0, -2.84*turn - .975*sin - .066*lift*(1-turn));
        panel.updateMatrix();
        parts.forEach((mesh,i) => { mesh.material = parents[i].material; });
        for (const y of [.802,1.29]) {
          const low = y < 1;
          anchor.set(side*(low ? .936 : .928),y,low ? -2.801 : -2.79);
          end.set(side*(low ? .897 : .883),y,low ? -2.787 : -2.777).applyMatrix4(panel.matrix);
          pin(slot++,anchor);
          pin(slot++,end);
          span.subVectors(end,anchor);
          size.set(.011,span.length(),.011);
          q.setFromUnitVectors(up,span.normalize());
          hinges.setMatrixAt(slot++,joint.compose(end.lerp(anchor,.5),q,size));
        }
      }
      hinges.instanceMatrix.needsUpdate = true;
    },
    reset() {
      restorePlate();
      group.removeFromParent();
      hinges.dispose();
      parents.forEach((base,i) => { if (base.geometry === fixed[i]) base.geometry = source[i]; });
      owned.forEach(g => g.dispose());
      shared.dispose();
    },
  };
}

export function vanDoors(root: Object3D) {
  const candidates: Object3D[] = [];
  root.traverseVisible(o => {
    if (o.name === "Van01_Van01_0" || o.name === "Van01_Van01Glass_0") candidates.push(o);
  });
  if (candidates.length !== 2) return;
  const body = candidates.find(o => o.name === "Van01_Van01_0");
  const glass = candidates.find(o => o.name === "Van01_Van01Glass_0");
  if (!usable(body,false) || !usable(glass,true) || body.parent !== glass.parent ||
      !landmark(body.geometry,1068,42.2673,279.4115,67.8434,.611868,.990657) ||
      !landmark(body.geometry,1127,87.1531,271.8468,163.6172,.563664,.887791) ||
      !landmark(body.geometry,2833,10.9565,263.8589,201.8452,.352772,.280131) ||
      !landmark(body.geometry,3261,-42.3587,275.3735,95.6074,.309147,.020672) ||
      !landmark(glass.geometry,17,7.7408,264.7044,199.2516,.353580,.285464) ||
      !landmark(glass.geometry,54,-7.7415,264.7044,199.2516,.374475,.285416)) return;
  root.updateWorldMatrix(true,true);
  const frame = root.matrixWorld.clone().invert().multiply(body.matrixWorld);
  if (!body.matrixWorld.equals(glass.matrixWorld) ||
      new Vector3(.0,279.7,67.84).applyMatrix4(frame).distanceTo(new Vector3(0,.655,-2.84)) > .001) return;
  let rig: ReturnType<typeof build> | undefined;
  function reset() { rig?.reset(); rig = undefined; }
  const set = (t: number) => {
    if (!(t>0) || !Number.isFinite(t)) return reset();
    rig ??= build(root, body, glass, frame);
    rig.set(Math.min(t,1));
  };
  return { label: "Cargo doors", seconds: 1.7, set, reset, stops: [{name:"Closed",at:0},{name:"Open",at:1}] };
}
