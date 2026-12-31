import {
  BufferGeometry, CatmullRomCurve3, CylinderGeometry, Float32BufferAttribute,
  Group, Mesh, MeshStandardMaterial, SkinnedMesh, TubeGeometry, Vector3, type Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const center = .0173, name = "AV09 recovery bumper";
const finish = {
  chrome: [0xd6dfe6, .76, .22],
  steel: [0x50606b, .62, .36],
  rubber: [0x131b21, .14, .55],
  vermilion: [0xe72e1e, .37, .28],
} as const;
type Finish = keyof typeof finish;

// The front rail curls around the two fenders. Sweep the rolled edges and
// the stepped lower valance along the same path so the reveal stays uniform.
const face = (x: number) => 2.65 - .093*x*x - .118*x**4 - .078*x**8;
function rail(profile: [depth: number, y: number][]) {
  const points: number[] = [], index: number[] = [];
  const path = Array.from({length:49}, (_, i) => {
    const x = (i - 24) * .039;
    return new Vector3(x, 0, face(x));
  });
  for (const [x,z] of [[.961,2.418],[.978,2.393],[.989,2.359],[1.005,2.295],[1.038,2.249],[1.038,2.194]]) {
    path.push(new Vector3(x,0,z));
    path.unshift(new Vector3(-x,0,z));
  }
  const n = profile.length;
  for (let i = 0; i < path.length; i++) {
    const axis = path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(0,i-1)]).normalize();
    for (const [depth,y] of profile) {
      points.push(path[i].x - axis.z * depth, y, path[i].z + axis.x * depth);
    }
    if (i) for (let j = 0; j < n; j++) {
      const a = (i-1)*n + j, b = (i-1)*n + (j+1)%n;
      index.push(a,a+n,b, b,a+n,b+n);
    }
  }
  const end = points.length/3 - n;
  for (let j = 1; j < n-1; j++) index.push(0,j,j+1, end,end+j+1,end+j);
  const g = new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(points,3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function build() {
  const group = new Group();
  group.name = name;
  group.position.x = center;
  const batches = new Map<Finish, BufferGeometry[]>();
  function add(key: Finish, g: BufferGeometry) {
    const list = batches.get(key) ?? [];
    const part = g.index ? g.toNonIndexed() : g;
    if (part !== g) g.dispose();
    part.deleteAttribute("uv");
    list.push(part);
    batches.set(key,list);
  }
  add("chrome",rail([
    [-.132,.69],[-.132,.487],[-.033,.487],[-.019,.489],[-.008,.496],
    [-.002,.506],[0,.519],[.001,.641],[-.001,.658],[-.008,.671],
    [-.022,.685],[-.042,.693],[-.07,.693],
  ]));
  add("rubber",rail([[-.116,.486],[-.116,.465],[-.029,.465],[-.024,.471],[-.024,.484],[-.029,.488]]));
  add("steel",rail([[-.105,.469],[-.105,.404],[-.073,.404],[-.064,.407],[-.034,.446],[-.029,.462],[-.03,.47]]));
  // Shallow curved pockets follow the stamping, including at the outer ends.
  function pocket(key: Finish, x: number, y: number, w: number, h: number, r: number, z: number) {
    // RoundedBox has one central quad. On long bezels a straight chord would
    // disappear into the curved chrome. Sweep the middle in short sections.
    if (w > .3) {
      const half = w/2 - .024;
      for (const sign of [-1,1]) pocket(key,x+sign*half,y,.048,h,r,z);
      const n = 18, points: number[] = [], indices: number[] = [];
      for (let i=0; i<=n; i++) {
        const px = x + (half-.008)*(2*i/n - 1);
        for (const [dy,dz] of [[-h/2,-.026],[-h/2,-r],[-h/2+r,0],[h/2-r,0],[h/2,-r],[h/2,-.026]]) {
          points.push(px,y+dy,face(px)+z+dz);
        }
        if (i) for(let j=0;j<5;j++) {
          const a=(i-1)*6+j;
          indices.push(a,a+6,a+1,a+1,a+6,a+7);
        }
      }
      const strip = new BufferGeometry();
      strip.setAttribute("position",new Float32BufferAttribute(points,3));
      strip.setIndex(indices);
      strip.computeVertexNormals();
      add(key,strip);
      return;
    }
    const g = new RoundedBoxGeometry(w,h,.026,1,r).translate(x,y,z-.013);
    const p = g.attributes.position;
    for (let i=0;i<p.count;i++) p.setZ(i,p.getZ(i)+face(p.getX(i)));
    g.computeVertexNormals();
    add(key,g);
  }
  add("rubber",new RoundedBoxGeometry(.391,.19,.028,2,.011).translate(0,.59,2.655));
  for (const side of [-1,1]) {
    pocket("steel",side*.613,.583,.532,.147,.012,.012);
    pocket("rubber",side*.613,.583,.506,.122,.011,.017);
    for (const dy of [-.032,0,.032]) pocket("steel",side*.665,.583+dy,.116,.009,.004,.02);
    // Recessed auxiliary light cassettes and horizontal louvres.
    for (const dx of [.76,.812]) {
      const x = side*dx;
      pocket("chrome",x,.584,.048,.082,.01,.025);
      pocket("steel",x,.584,.038,.070,.006,.029);
      for (const y of [.57,.598]) {
        const lens = new CylinderGeometry(.012,.014,.009,12).rotateX(Math.PI/2);
        add("chrome",lens.rotateY(side*.55).translate(x,y,face(x)+.032));
      }
    }
    const x = side*.54, z = face(x)+.021;
    add("steel",new RoundedBoxGeometry(.128,.078,.042,2,.009).rotateY(side*.15).translate(x,.585,z-.016));
    const bow = new CatmullRomCurve3([[-.047,.593],[-.056,.527],[-.048,.483],[0,.464],
      [.048,.483],[.056,.527],[.047,.593]].map(([dx,y]) => new Vector3(x+dx,y,z+.009-dx*side*.155)));
    add("vermilion",new TubeGeometry(bow,24,.014,10));
    add("chrome",new CylinderGeometry(.017,.017,.152,12).rotateZ(Math.PI/2).rotateY(side*.15).translate(x,.592,z+.009));
    for (const dx of [.257,.32,.906]) {
      add("steel",new CylinderGeometry(.013,.014,.012,6).rotateX(Math.PI/2)
        .rotateY(side*(dx>.8?.79:.065)).translate(side*dx,.579,face(dx)+.005));
    }
    for (let i=0;i<4;i++) {
      const x=side*(.067+.082*i);
      add("rubber",new RoundedBoxGeometry(.065,.026,.02,1,.004).rotateX(.57).translate(x,.437,face(x)-.043));
    }
  }
  for (const [key,list] of batches) {
    const [color,metalness,roughness] = finish[key];
    const geometry = mergeGeometries(list);
    for (const g of list) g.dispose();
    const part = new Mesh(geometry,new MeshStandardMaterial({color,metalness,roughness}));
    part.name = "Recovery bumper " + key;
    group.add(part);
  }
  return group;
}

// The bumper is a separate welded island within the cab draw. Its two
// neighbours are the red nose and the grille. Keep the textured plate intact.
export function fitWreckerBumper(root: Object3D): (() => void) | undefined {
  const shell = root.getObjectByName("towtruck_LOD0");
  const mesh = shell?.children.find((m): m is SkinnedMesh => m instanceof SkinnedMesh &&
    !Array.isArray(m.material) && m.material.name === "Tow | body Material");
  if (!mesh || root.getObjectByName(name)) return;
  const source = mesh.geometry, index = source.index, first = 3066 * 3, end = 3526 * 3;
  if (source.attributes.position?.count !== 6403 || index?.count !== 15648 ||
      index.getX(first)!==2638 || index.getX(end-1)!==2913 || index.getX(3941*3)!==3580) return;
  const bumper = build(), copy = source.clone();
  // Leave all other triangle offsets stable for the cab and headlight repairs.
  copy.index!.array.fill(0, first, end);
  mesh.geometry = copy;
  root.add(bumper);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (mesh.geometry === copy) mesh.geometry = source;
    bumper.removeFromParent();
    copy.dispose();
    for (const m of bumper.children) if (m instanceof Mesh) {
      m.geometry.dispose();
      m.material.dispose();
    }
    bumper.clear();
  };
}
