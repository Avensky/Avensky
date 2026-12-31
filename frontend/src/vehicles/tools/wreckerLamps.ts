import {
  BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, SkinnedMesh, SphereGeometry, Vector3, type Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clearLamp } from "./fleetFinish.ts";

const name = "W09_headlamps";

// Both lamps are printed on the cab atlas, on two islands rigidly weighted to
// the root. The source positions are in vehicle metres before skinning.
function apertures(mesh: SkinnedMesh) {
  const g = mesh.geometry, p = g.getAttribute("position"), uv = g.getAttribute("uv");
  const joints = g.getAttribute("skinIndex"), weights = g.getAttribute("skinWeight");
  if (mesh.parent?.name !== "towtruck_LOD0" || mesh.parent.parent?.name !== "Armature" ||
      mesh.skeleton?.bones[0]?.name !== "ROOT_towtruck" || g.groups.length || !g.index ||
      g.index.count !== 15648 || p?.count !== 6403 || !uv || !joints || !weights) return;
  const sides = new Int8Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - .0177, y = p.getY(i), z = p.getZ(i), u = uv.getX(i), v = uv.getY(i);
    if (Math.abs(x) < .675 || Math.abs(x) > .935 || y < .695 || y > 1.114 ||
        z < 2.318 || z > 2.479 || u < .66 || u > .72 ||
        !(x < 0 ? v > .69 && v < .755 : v > .83 && v < .90)) continue;
    if (joints.getX(i) !== 0 || weights.getX(i) !== 1) return;
    sides[i] = Math.sign(x);
  }
  const selected: number[] = [], faces: number[] = [];
  const edges = new Map<string, [Vector3, Vector3]>();
  const point = (i: number) => new Vector3().fromBufferAttribute(p, i);
  // Weld UV splits only for the perimeter walk, keeping the source intact.
  function edge(i: number, j: number) {
    const a = point(i), b = point(j);
    const key = [a, b].map(v => v.multiplyScalar(1e5).round().toArray().join(",")).sort().join("/");
    if (!edges.delete(key)) edges.set(key, [point(i), point(j)]);
  }
  let left = 0;
  for (let i = 0; i < g.index.count; i += 3) {
    const a = g.index.getX(i), b = g.index.getX(i + 1), c = g.index.getX(i + 2);
    if (!sides[a] && !sides[b] && !sides[c]) continue;
    if (!sides[a] || sides[a] !== sides[b] || sides[a] !== sides[c]) return;
    if (sides[a] < 0) left++;
    selected.push(i);
    for (const j of [a, b, c]) faces.push(p.getX(j), p.getY(j), p.getZ(j));
    edge(a, b); edge(b, c); edge(c, a);
  }
  if (left !== 51 || selected.length !== 102 || edges.size !== 38) return;
  return { selected, faces, edges };
}

function shell(positions: number[]) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

export function fitWreckerLamps(root: Object3D): (() => void) | undefined {
  if (root.getObjectByName(name)) return;
  const body = root.getObjectByName("towtruck_LOD0")?.children.find(m =>
    m instanceof SkinnedMesh && m.material instanceof MeshStandardMaterial && m.material.name === "Tow | body Material");
  if (!(body instanceof SkinnedMesh)) return;
  const mount = body.parent?.parent?.parent, kit = apertures(body);
  if (!mount || !kit) return;

  const metal: BufferGeometry[] = [], lights: BufferGeometry[] = [];
  function add(g: BufferGeometry, color: number, lit = false) {
    const rgb = new Color(color), count = g.getAttribute("position").count;
    const colors = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    for (let i = 0; i < count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b);
    g.setAttribute("color", colors);
    g.deleteAttribute("uv");
    const list = lit ? lights : metal;
    if (g.index) { list.push(g.toNonIndexed()); g.dispose(); }
    else list.push(g);
  }

  // Fold a narrow gasket and a dark bucket back from the measured outline.
  const lip: number[] = [], pan: number[] = [];
  for (const [a, b] of kit.edges.values()) {
    const center = new Vector3(.0177 + Math.sign(a.x) * .81, .902, 2.357);
    const a1 = a.clone().lerp(center, .046), b1 = b.clone().lerp(center, .046);
    const a2 = a1.clone().setZ(2.352), b2 = b1.clone().setZ(2.352);
    for (const v of [a,b,b1,a,b1,a1]) lip.push(v.x,v.y,v.z);
    for (const v of [a1,b1,b2,a1,b2,a2,a2,b2,center]) pan.push(v.x,v.y,v.z);
  }
  add(shell(lip), 0x79848b);
  add(shell(pan), 0x1e252c);
  for (const side of [-1, 1]) {
    const frame = (g: BufferGeometry) => g.rotateY(side * .25).translate(.0177 + side * .805, .9, 2.44);
    for (const y of [.085, -.095]) {
      // A stepped silver bowl, graphite retaining ring and a convex glass eye.
      const scale = (angle: number, r: number) => r === .085 ?
        Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)), .78) : 1;
      function band(outer: number, inner: number, near: number, far: number, color: number, lit = false) {
        const faces: number[] = [];
        for (let i = 0; i < 36; i++) {
          const a = i * Math.PI / 18, b = (i + 1) * Math.PI / 18;
          for (const [theta, r, z] of [[a,outer,near],[b,outer,near],[b,inner,far],
            [a,outer,near],[b,inner,far],[a,inner,far]]) faces.push(r*Math.cos(theta) / scale(theta,r), y+r*Math.sin(theta) / scale(theta,r),z);
        }
        add(frame(shell(faces)), color, lit);
      }
      band(.085,.079,-.004,-.004,0x19232e);
      band(.079,.079,-.068,-.004,0x1b242d);
      band(.079,.074,-.004,.001,0xaab5bf);
      band(.074,.069,.001,.001,0xe3f2ff,true);
      band(.069,.064,.001,-.005,0x252e37);
      band(.064,.056,-.005,-.019,0xbbc4cf);
      band(.056,.041,-.019,-.031,0x8596a8);
      band(.041,.038,-.031,-.035,0xcbd6e1);
      band(.038,.036,-.035,-.014,0x273748);
      band(.036,.032,-.014,-.011,0xb5c3d0);
      band(.032,.027,-.011,-.017,0x172431);
      add(frame(new SphereGeometry(.027,12,12,0,Math.PI).scale(1,1,.43).translate(0,y,-.017)), 0x233d5c);
    }
    // Amber separator and individual chips in the side marker.
    add(frame(new BoxGeometry(.171,.016,.05).translate(0,-.005,-.028)),0x81360e);
    for (let i = -3; i <= 3; i++)
      add(frame(new BoxGeometry(.017,.009,.004).translate(i*.023,-.005,-.002)),0xffb149,true);
    const marker = (g: BufferGeometry) => g.rotateY(side*1.04).translate(.0177+side*.914,.897,2.374);
    add(marker(new BoxGeometry(.063,.209,.024).translate(0,0,-.013)),0x1c2229);
    add(marker(new BoxGeometry(.047,.192,.013)),0x853a11);
    for (let i = -3; i <= 3; i++)
      add(marker(new BoxGeometry(.038,.015,.005).translate(0,i*.026,.007)),0xff9f28,true);
    add(frame(new BoxGeometry(.157,.026,.046).translate(0,.174,-.032)),0x273443);
    add(frame(new BoxGeometry(.15,.009,.006).translate(0,.175,-.007)),0xe0f1ff,true);
  }
  const assembly = new Group();
  assembly.name = name;
  const glass = new MeshStandardMaterial({ name: "Wrecker lamp cover" });
  clearLamp(glass);
  glass.userData.opticalCover = true;
  const meshes = [
    new Mesh(mergeGeometries(metal), new MeshStandardMaterial({ name: "Wrecker reflectors", side: DoubleSide, vertexColors: true, metalness: .58, roughness: .23 })),
    new Mesh(mergeGeometries(lights), new MeshBasicMaterial({ name: "Wrecker DRL", side: DoubleSide, vertexColors: true })),
    new Mesh(shell(kit.faces), glass),
  ];
  for (const part of [...metal, ...lights]) part.dispose();
  assembly.add(...meshes);
  const source = body.geometry, copy = source.clone();
  for (const i of kit.selected) {
    const idx = copy.index!;
    idx.setX(i+1,idx.getX(i));
    idx.setX(i+2,idx.getX(i));
  }
  body.geometry = copy;
  mount.add(assembly);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (body.geometry === copy) body.geometry = source;
    copy.dispose();
    assembly.removeFromParent();
    for (const m of meshes) { m.geometry.dispose(); m.material.dispose(); }
    assembly.clear();
  };
}
