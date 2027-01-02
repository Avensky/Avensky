import {
  BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group,
  Mesh, MeshStandardMaterial, type Object3D,
} from "three";

// Face spans are inclusive and refer to the original indexed draws. Preserve
// their vertex/UV layout for the factory finish and the patrol fit checks.
type Span = [number, number];
function matches(node: Object3D | undefined, vertices: number, faces: number, order: number): node is Mesh<BufferGeometry, MeshStandardMaterial> {
  if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return false;
  const { attributes, index, groups } = node.geometry;
  if (attributes.position?.count !== vertices || !index || index.count !== faces * 3 || groups.length) return false;
  let signature = 0;
  for (let i = 0; i < index.count; i++) signature = (Math.imul(signature, 31) + index.getX(i)) >>> 0;
  return signature === order;
}

// Keep the source buffers immutable. Small moving panels own compact copies
// of their attributes, so disposing one truck cannot invalidate another.
function panels(mesh: Mesh<BufferGeometry, MeshStandardMaterial>, clean: (() => void)[]) {
  const source = mesh.geometry, index = source.index!;
  const cut = new Uint8Array(index.count / 3);
  function take(spans: Span[], parent?: Group, name?: string, material = mesh.material) {
    const remap = new Map<number, number>(), indices: number[] = [];
    for (const [start, end] of spans) for (let i = start; i <= end; i++) {
      cut[i] = 1;
      if (!parent) continue;
      for (let j = 0; j < 3; j++) {
        const old = index.getX(i * 3 + j);
        if (!remap.has(old)) remap.set(old, remap.size);
        indices.push(remap.get(old)!);
      }
    }
    if (!parent || !name) return;
    const geometry = new BufferGeometry();
    for (const key of Object.keys(source.attributes)) {
      const a = source.getAttribute(key);
      const copy = new Float32BufferAttribute(remap.size * a.itemSize, a.itemSize);
      for (const [from, to] of remap) {
        for (let k = 0; k < a.itemSize; k++) copy.setComponent(to,k,a.getComponent(from,k));
      }
      geometry.setAttribute(key, copy);
    }
    geometry.setIndex(indices);
    const panel = new Mesh(geometry, material);
    panel.name = name;
    panel.position.copy(parent.position).negate();
    panel.castShadow = mesh.castShadow && !material.transparent;
    panel.receiveShadow = mesh.receiveShadow;
    parent.add(panel);
    clean.push(() => geometry.dispose());
  }
  function finish() {
    const kept: number[] = [];
    for (let i = 0; i < index.count; i++) if (!cut[Math.floor(i / 3)]) kept.push(index.getX(i));
    const geometry = source.clone();
    geometry.setIndex(kept);
    mesh.geometry = geometry;
    clean.push(() => { mesh.geometry = source; geometry.dispose(); });
  }
  return { take, finish };
}

// The donor stops at the chassis pan. Build a continuous load floor at
// the sill, wrap both wheel tubs, and close the exposed inner skins.
function liner(parent: Group, material: MeshStandardMaterial, gate: boolean) {
  const points: number[] = [];
  type Point = [number, number, number];
  function quad(a: Point, b: Point, c: Point, d: Point) {
    points.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  function sweep(path: Point[], dx: number, dy: number, dz: number) {
    const move = ([x,y,z]: Point): Point => [x+dx,y+dy,z+dz];
    for (let i = 1; i < path.length; i++) {
      const a = path[i-1], b = path[i];
      quad(a,b,move(b),move(a));
    }
  }
  const width = gate ? .775 : .79;
  if (gate) {
    sweep([[-width,1.017,-2.86],[-width,1.032,-2.814],[-width,1.55,-2.814],
      [-width,1.589,-2.853],[-width,1.589,-2.901]], 2*width,0,0);
    for (const s of [-1,1]) sweep([[s*width,1.032,-2.814],[s*width,1.55,-2.814]],0,0,-.065);
  } else {
    sweep([[-width,1.008,-2.865],[-width,1.008,-2.813],[-width,1.073,-2.813],[-width,1.073,-1.01],
      [-width,1.58,-1.01],[-width,1.58,-.975],[-width,.74,-.975]],2*width,0,0);
    for (const s of [-1,1]) {
      const x = s*width, lip = s*.915;
      sweep([[x,1.025,-2.84],[x,1.555,-2.84],[s*.803,1.577,-2.84],
        [lip,1.577,-2.84],[lip,1.552,-2.84]],0,0,1.85);
      sweep([[x,1.022,-2.84],[x,1.558,-2.84]],s*.061,0,0);
      quad([x,1.555,-2.84],[s*.803,1.577,-2.84],[lip,1.577,-2.84],[lip,1.552,-2.84]);
      const arch: Point[] = [[s*.603,1.071,-2.36],[s*.603,1.196,-2.29],
        [s*.603,1.294,-2.14],[s*.603,1.31,-2.04],[s*.603,1.31,-1.59],
        [s*.603,1.294,-1.49],[s*.603,1.196,-1.34],[s*.603,1.071,-1.27]];
      sweep(arch,s*.19,0,0);
      for (let i = 2; i < arch.length; i++) points.push(...arch[0],...arch[i-1],...arch[i]);
    }
  }
  for (let i = -8; i <= 8; i++) {
    const x = .088 * i;
    const path: Point[] = [];
    for (const [u, h] of [[-.026,0],[-.018,.011],[.018,.011],[.026,0]]) {
      path.push(gate ? [x+u,1.076,-2.814+h] : [x+u,1.073+h,-2.79]);
    }
    if (gate) sweep(path,0,.44,0);
    else sweep(path,0,0,1.75);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute(points,3));
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry,material);
  mesh.name = gate ? "CEN_GateLiner" : "CEN_BedLiner";
  mesh.position.copy(parent.position).negate();
  mesh.receiveShadow = true;
  parent.add(mesh);
  return () => geometry.dispose();
}

export function mountCentennialBed(root: Object3D) {
  const shell = root.getObjectByName("Centennial_CrewCab");
  const body = shell?.getObjectByName("CEN_Body"), trim = shell?.getObjectByName("CEN_Trim");
  const cabin = shell?.getObjectByName("CEN_Interior"), glass = shell?.getObjectByName("CEN_Glass");
  if (!shell || shell.getObjectByName("CEN_Bed") || !matches(body,8210,11278,0xf07cff9a) ||
      !matches(trim,3151,3316,0x27533ee5) || !matches(cabin,341,362,0xbe0d0d60) ||
      body.parent !== shell || trim.parent !== shell || !(glass instanceof Mesh) ||
      !(glass.material instanceof MeshStandardMaterial)) return;

  const clean: (() => void)[] = [];
  const bed = new Group(), camper = new Group(), hatch = new Group(), gate = new Group();
  bed.name = "CEN_Bed";
  camper.name = "CEN_Camper";
  hatch.name = "CEN_Hatch";
  gate.name = "CEN_Tailgate";
  hatch.position.set(0,2.046,-2.605);
  gate.position.set(0,1.036,-2.851);
  bed.add(camper,gate);
  camper.add(hatch);
  const rubber = new MeshStandardMaterial({name:"Bed liner", color:0x353c43, roughness:.81, side:DoubleSide});
  // The two tailgate stays share a draw shape and fold away at the jamb.
  const stay = new CylinderGeometry(.006,.006,1,8);
  for (const side of [-1,1]) {
    const cable = new Mesh(stay,rubber);
    cable.name = side < 0 ? "CEN_StayL" : "CEN_StayR";
    cable.visible = false;
    bed.add(cable);
  }
  clean.push(() => stay.dispose());
  const glazing = glass.material.clone();
  glazing.name = "Pickup glass";
  glazing.userData.cabinWindow = true;
  glazing.transparent = true;
  glazing.opacity = Math.min(glazing.opacity,.32);
  glazing.depthWrite = false;
  glazing.side = DoubleSide;
  glazing.forceSinglePass = true;
  glazing.map = null;
  const paint = panels(body,clean), seals = panels(trim,clean), lining = panels(cabin,clean);
  paint.take([[626,818],[1051,1272],[1497,1700],[1780,1890],[1928,1960],
    [9587,9596],[10296,10307],[11253,11254],[11276,11277]],camper,"CEN_CamperPaint");
  paint.take([[9537,9586],[10530,10627],[10952,11003],[11251,11252],[11274,11275]],camper,"CEN_SideGlass",glazing);
  paint.take([[1701,1779]],hatch,"CEN_HatchGlass",glazing);
  paint.take([[819,1050]],gate,"CEN_GatePaint");
  // The backlight has an opaque cabin lining immediately behind it.
  paint.take([[7920,7924],[8468,8472]],bed,"CEN_Backlight",glazing);
  lining.take([[74,85]]);
  seals.take([[1524,1527],[1530,1530],[1532,1532]],camper,"CEN_FrontGlass",glazing);
  seals.take([[281,332],[350,351],[378,379],[662,663],[1018,1053],[1062,1087],
    [1200,1227],[1518,1523],[1528,1529],[1531,1531],[1533,1567],[1672,1673],[1786,1787],
    [1864,1871],[2280,2315],[2496,2531],[2644,2751],[3008,3043],[3154,3189]],camper,"CEN_CamperSeals");
  seals.take([[689,728],[755,836],[946,983],[1458,1495],[2238,2273],[2608,2643],[2752,2799]],hatch,"CEN_HatchTrim");
  paint.finish();
  seals.finish();
  lining.finish();
  clean.push(liner(bed,rubber,false),liner(gate,rubber,true),() => rubber.dispose(),() => glazing.dispose());
  shell.add(bed);
  return () => {
    bed.removeFromParent();
    for (const release of clean.splice(0)) release();
  };
}
