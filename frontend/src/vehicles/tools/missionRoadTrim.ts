import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial,
  Vector3, type Matrix4, type Object3D } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// Follow the donor's curved lamp boundary, recessed behind its new clear
// skin. Both reflectors, bezels, projector lenses and amber corners share
// one opaque draw. The original fog-lamp graphics stay on the lower skirt.
export function missionReflectors(g: BufferGeometry, faces: number[], frame: Matrix4) {
  const p = g.getAttribute("position"), point = new Vector3(), color = new Color();
  const xyz: number[] = [], rgb: number[] = [], idx: number[] = [];
  const vertex = (x: number, y: number, z: number, tint: number) => {
    xyz.push(x,y,z);
    color.setHex(tint);
    rgb.push(color.r,color.g,color.b);
  };
  const edges = new Map<number, [number, number]>();
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i], b = faces[i%3 === 2 ? i-2 : i+1];
    const key = Math.min(a,b) * p.count + Math.max(a,b);
    if (edges.has(key)) edges.delete(key); else edges.set(key, [a,b]);
  }
  for (const offset of [.073, .002]) {
    for (let i = 0; i < p.count; i++) {
      const {x,y,z} = point.fromBufferAttribute(p,i).applyMatrix4(frame);
      vertex(x, y, z-offset, Math.abs(x) > .795 ? 0xe89528 : offset > .01 ? 0x18212b : 0x99acbe);
    }
  }
  idx.push(...faces);
  for (const [a,b] of edges.values()) idx.push(b,a,a+p.count, b,a+p.count,b+p.count);
  // Vary the return angle across each ring so the environment lights
  // read as separate highlights rather than a flat white painted disc.
  for (const side of [-1,1]) {
    for (const main of [true,false]) {
      const x = main ? .700 : .551, y = main ? .640 : .607, z = main ? 1.936 : 2.047;
      const r = main ? .048 : .034;
      const stack = [[.001,0,0xafc9df], [.55,-.004,0x39546c], [.72,-.010,0x182331],
        [.78,-.012,0xdce7ee], [.84,-.019,0x6c849a], [.96,-.007,0xe6edf2],
        [1,-.009,0x8a9baa], [1,-.068,0x293544]];
      for (let k = 0; k < stack.length; k++) {
        const [scale, depth, tint] = stack[k];
        const start = xyz.length / 3;
        for (let j = 0; j < 32; j++) {
          const a = j * Math.PI / 16, u = r*scale*Math.cos(a), v = r*scale*Math.sin(a);
          vertex(side*(x + u), y + v, z + depth - (main ? .73*u + .95*v : .49*u + .77*v), tint);
          const i = start+j, n = start+(j+1)%32;
          if (k) idx.push(i-32,i,n, i-32,n,n-32);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz,3));
  geometry.setAttribute("color", new Float32BufferAttribute(rgb,3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  const finish = new MeshStandardMaterial({ name: "Mission headlight reflectors", vertexColors: true,
    metalness: .59, roughness: .21, side: DoubleSide });
  finish.userData.opticalInsert = true;
  const assembly = new Mesh(geometry, finish);
  assembly.name = "Mission projector assemblies";
  return assembly;
}

// The cage and harness are baked into two interior draws. The dash,
// steering rig, instruments, mirrors and chassis are separate and retained.
const racing: [string, number, number][] = [
  ["camryLOD_A_INTERIOR_mm_cab", 1542,3918],
  ["camry_intLOD_A_INT_INTERIOR_mm_int",19258,61947],
  ["camry_intLOD_A_INT_INTERIOR_mm_mat02",474,1812],
  ["camry_intLOD_A_INT_INTERIOR_mm_mat04",481,2346],
  ["camry_intLOD_A_INT_WINDOW_NET_mm_int",3153,6342],
  ["camryLOD_A_CHASSIS_mm_badges",195,576],
];

function cabinGeometry() {
  const pos: number[] = [], normal: number[] = [], rgb: number[] = [], c = new Color();
  function pad(tint:number, x:number,y:number,z:number, w:number,h:number,d:number, angle=0, radius=.025) {
    const g = new RoundedBoxGeometry(w,h,d,1,radius);
    g.rotateX(angle);
    g.translate(x,y,z);
    const p = g.getAttribute("position"), n = g.getAttribute("normal");
    c.setHex(tint);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i),p.getY(i),p.getZ(i));
      normal.push(n.getX(i),n.getY(i),n.getZ(i));
      rgb.push(c.r,c.g,c.b);
    }
    g.dispose();
  }
  const charcoal = 0x24272b, leather = 0x353b42, inset = 0x545c62, trim = 0x87929c;
  pad(charcoal,0,.294,-.33,1.53,.065,2.17);
  pad(leather,0,.465,-.965,1.15,.245,.45,-.06,.07);
  pad(leather,0,.72,-1.205,1.22,.66,.18,-.22,.07);
  pad(charcoal,0,.966,-1.53,1.32,.065,.61);
  pad(charcoal,0,.687,-1.51,1.28,.52,.09);
  for (const s of [-1,1]) {
    const x = s*.367;
    pad(leather,x,.993,-1.265,.246,.18,.125,-.17,.054);
    pad(charcoal,x,.395,-.213,.426,.175,.48);
    pad(leather,x,.487,-.192,.49,.142,.49,-.08,.059);
    pad(inset,x,.544,-.193,.338,.048,.385,-.08);
    pad(leather,x,.765,-.454,.452,.554,.15,-.185,.07);
    pad(inset,x,.761,-.393,.337,.443,.067,-.185,.032);
    for (const side of [-1,1]) {
      pad(leather,x+side*.198,.718,-.376,.098,.408,.162,-.185,.045);
      pad(trim,x+side*.069,1.055,-.506,.014,.083,.014);
    }
    pad(leather,x,1.123,-.503,.265,.194,.154,-.13,.062);
    pad(charcoal,s*.768,.605,-.201,.099,.57,1.35);
    pad(leather,s*.697,.608,-.055,.103,.081,.515);
    pad(trim,s*.71,.768,.106,.026,.035,.16);

  }
  pad(charcoal,0,.713,.482,1.45,.296,.318,-.065,.042);
  pad(leather,-.435,.718,.329,.525,.201,.055,-.065);
  pad(trim,-.435,.769,.299,.108,.023,.014);
  pad(charcoal,0,.488,-.072,.218,.32,.749);
  pad(leather,0,.666,-.255,.214,.085,.352,0,.039);
  pad(trim,0,.65,.081,.154,.017,.206);
  pad(charcoal,0,.712,.067,.068,.124,.058,-.16);
  pad(leather,0,.772,.057,.079,.061,.076,-.16);
  pad(charcoal,0,.702,.268,.291,.358,.22,-.175);
  pad(trim,0,.787,.141,.221,.122,.023,-.175);
  pad(0x102130,0,.787,.128,.206,.105,.017,-.175);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(pos,3));
  geometry.setAttribute("normal",new Float32BufferAttribute(normal,3));
  geometry.setAttribute("color",new Float32BufferAttribute(rgb,3));
  return geometry;
}

export function fitMissionCabin(root: Object3D, undo: Array<() => void>) {
  const parts = new Map<Mesh, boolean>();
  for (const [name,vertices,indices] of racing) {
    const mesh = root.getObjectByName(name);
    if (!(mesh instanceof Mesh) || mesh.geometry.attributes.position?.count !== vertices ||
        mesh.geometry.index?.count !== indices) return;
    parts.set(mesh,mesh.visible);
  }
  const window = root.getObjectByName("camryLOD_A_GLASS_FRONT_mm_windows");
  if (!(window instanceof Mesh) || !(window.material instanceof MeshStandardMaterial) ||
      !window.material.userData.cabinWindow) return;
  const seats = new Mesh(cabinGeometry(),new MeshStandardMaterial({
    name: "Mission road upholstery", roughness: .66, vertexColors: true }));
  seats.name = "Mission road cabin";
  const pane = new BufferGeometry();
  pane.setAttribute("position",new Float32BufferAttribute([
    .810,.899,-.633, .819,.875,.494, .761,.997,.494,
    .677,1.197,.129, .649,1.255,-.047, .648,1.266,-.646,
  ],3));
  pane.setIndex([0,1,2, 0,2,3, 0,3,4, 0,4,5]);
  pane.computeVertexNormals();
  const glass = new Mesh(pane, window.material);
  glass.name = "Mission driver window";
  for (const m of parts.keys()) m.visible = false;
  root.add(seats, glass);
  undo.push(() => {
    for (const [part,visible] of parts) part.visible = visible;
    root.remove(seats,glass);
    seats.geometry.dispose();
    seats.material.dispose();
    pane.dispose();
  });
}
