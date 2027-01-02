import { grSupraInstalled } from "../grSupraInstalled.ts";
import { finishDarkAlloy } from "../tools/fleetFinish.ts";
import {
  CylinderGeometry, ExtrudeGeometry, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial,
  Shape, Vector2, Vector3, BufferGeometry, type Material, type Object3D,
} from "three";
import { normalizeWheels, tireSlots, type Setup } from "../../game/heroes/wheelStudio.ts";
import { fittedWheel } from "./fittedWheel.ts";
import { instanceFittedWheels } from "./fittedWheelInstances.ts";
import { fitRimToHub } from "../tools/wheelAxis.ts";
import { brzRimSeat } from "../tools/brzWheelRig.ts";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// A GLTFLoader mesh per primitive. The first slot is the cylindrical rim whose
// local X axis, width and radius determine the replacement's fit. Extra finish
// slots may be tinted. Center caps and emblems only disappear during a swap.
type Fit = { rim: string; sidewall?: string; finish?: string; caps?: string[]; spinOnly?: boolean };
const fits: Record<string, Fit> = {
  brz: { rim: "M_2022_Subaru_Impreza_WRX_rim", caps: [
    "M_2022_Subaru_Impreza_WRX_rim_chrome", "M_2022_Subaru_Impreza_WRX_logo",
    "M_2022_Subaru_Impreza_WRX_plasticGlossy_ao",
  ] },
  supra: grSupraInstalled
    ? { rim: "rims:_TNRRims_142A18WaTNR_Rim142A_Material1" }
    : { rim: "rim_Mat", caps: ["rim_B"] },
  "supra-1998": { rim: "wheel.1", caps: ["wheel.2"] },
  ae86: { rim: "RimMaterial.002" },
  camaro: { rim: "wheel.001" },
  charger70: { rim: "rim" },
  mini: { rim: "Rim", finish: "Rim_Face", caps: ["Hub_Badge"] },
  cx30: { rim: "rim_second", finish: "rim" },
  sierra: { rim: "BlackPaint", caps: ["GMC_RED", "alum_brush"], spinOnly: true },
  landcruiser: { sidewall: "landcruiser_side_tire", rim: "landcruiser_black_metal", finish: "roof_secondary", caps: ["landcruiser_plas_black_shine"], spinOnly: true },
  fortuner: { sidewall: "fortuner_tire_side", rim: "fortuner_ext_metg", caps: ["fortuner_ext_chrome", "fortuner_ext_plastic_s"], spinOnly: true },
};

export function supportsGarageRims(model: string): boolean {
  return Object.hasOwn(fits, model);
}

const spokes: Record<string, number> = { five: 5, mesh: 12, eight: 8, turbine: 10, wire: 24, bead: 6 };
const turn = 2 * Math.PI;

function lathe(profile: [number, number][], segments = 48) {
  return new LatheGeometry(profile.map(([r, depth]) => new Vector2(r, depth)), segments)
    .rotateX(Math.PI / 2).toNonIndexed();
}

function spoke(style: string) {
  const shape = new Shape();
  if (style === "turbine") {
    shape.moveTo(.14, -.04);
    shape.bezierCurveTo(.45, -.18, .69, -.08, .88, .29);
    shape.lineTo(.85, .43);
    shape.bezierCurveTo(.64, .14, .48, .09, .14, .08);
  } else {
    const w = style === "bead" ? .11 : style === "five" ? .075 : .052;
    shape.moveTo(.13, -w);
    shape.lineTo(.54, -w * .78);
    shape.lineTo(.91, -w * 1.25);
    shape.lineTo(.91, w * 1.25);
    shape.lineTo(.54, w * .78);
    shape.lineTo(.13, w);
  }
  shape.closePath();
  const blade = new ExtrudeGeometry(shape, {
    depth: .07, bevelSize: .012, bevelThickness: .014, bevelSegments: 1, curveSegments: 6,
  });
  // Dish the hub, bringing the outer ends into the lip.
  const position = blade.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const r = Math.hypot(position.getX(i), position.getY(i));
    position.setZ(i, position.getZ(i) - .195 + .105 * r);
  }
  blade.computeVertexNormals();
  return blade;
}

// One unit-radius geometry with two material ranges shared by the four wheels.
// The barrel is open at both ends so the stock brake discs remain visible.
function rimGeometry(style: string) {
  const count = spokes[style], bead = style === "bead", crossed = style === "wire" || style === "mesh";
  const face: BufferGeometry[] = [
    lathe([[.965, -1], [.992, -.03], [.979, 0], [.938, 0], [.89, -.04], [.875, -.079], [.875, -1]]),
    lathe([[.18, -.24], [.22, -.135], [.206, -.09], [.17, -.072], [0, -.072]], 32),
  ];
  const trim = [
    lathe([[.979, -.001], [.966, .005], [.934, .005], [.922, -.012]], 48),
    lathe([[.087, -.074], [.079, -.047], [0, -.047]], 20),
  ];
  const bolt = new CylinderGeometry(.021, .025, .028, 6).rotateX(Math.PI / 2).toNonIndexed();
  const blade = crossed ? undefined : spoke(style);
  for (let i = 0; i < count; i++) {
    const angle = turn * i / count;
    if (blade) face.push(blade.clone().rotateZ(angle));
    else for (const direction of [-1, 1]) {
      const end = direction * (style === "wire" ? .76 : .55);
      const start = new Vector3(.17, 0, -.116);
      const tip = new Vector3(.91 * Math.cos(end), .91 * Math.sin(end), direction > 0 ? -.044 : -.088);
      const width = style === "wire" ? .011 : .023;
      const strut = new CylinderGeometry(width, width, start.distanceTo(tip), 6, 1, true)
        .rotateX(Math.PI / 2).lookAt(tip.clone().sub(start));
      strut.translate(...start.lerp(tip, .5).toArray());
      face.push(strut.rotateZ(angle).toNonIndexed());
    }
  }
  const lugs = bead ? 6 : 5;
  for (let i = 0; i < lugs; i++) trim.push(bolt.clone().translate(.141, 0, -.062).rotateZ(turn * i / lugs));
  if (bead) {
    for (let i = 0; i < 24; i++) trim.push(bolt.clone().translate(.913, 0, -.004).rotateZ(turn * i / 24));
  }
  const geometry = mergeGeometries([...face, ...trim]);
  const faceCount = face.reduce((n, part) => n + part.attributes.position.count, 0);
  geometry.addGroup(0, faceCount, 0);
  geometry.addGroup(faceCount, geometry.attributes.position.count - faceCount, 1);
  return geometry;
}

function wheelSlot(mesh: Mesh, fit: Fit) {
  // On SUVs, door trim, calipers and wheel faces share the same material.
  if (!fit.spinOnly) return true;
  for (let obj: Object3D | null = mesh; obj; obj = obj.parent) {
    if (/^SPIN_[FR][LR]_GEO(?:_|$)/i.test(obj.name)) return true;
  }
  return false;
}

function mount(mesh: Mesh, inverseRoot: Matrix4, geometry: BufferGeometry, materials: Material[]) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const bounds = mesh.geometry.boundingBox!;
  const size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
  const parent = new Matrix4().multiplyMatrices(inverseRoot, mesh.matrixWorld);
  const outward = center.clone().applyMatrix4(parent).x * parent.elements[0] < 0 ? -1 : 1;
  const wheel = new Mesh(geometry, materials);
  wheel.name = "Garage rim";
  const seat = brzRimSeat(mesh);
  if (seat) {
    wheel.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), seat.axis);
    wheel.position.copy(seat.center);
    wheel.scale.set(seat.radius, seat.radius, seat.depth);
  } else if (!fitRimToHub(mesh, wheel)) {
    wheel.rotation.y = outward * Math.PI / 2;
    wheel.position.set(center.x + outward * size.x / 2, center.y, center.z);
    wheel.scale.set(size.z / 2, size.y / 2, size.x);
  }
  wheel.castShadow = mesh.castShadow;
  wheel.receiveShadow = mesh.receiveShadow;
  wheel.layers.mask = mesh.layers.mask;
  // Inherit steering, spin and suspension even for single-mesh rim pivots.
  mesh.add(wheel);
  if (wheel.matrixAutoUpdate) wheel.updateMatrix();
  return wheel;
}

const noop = () => {};

/** Install on one prepared vehicle. Release before applying the next selection.
 * Never mutate cached materials or geometry, including shared SUV trim. */
export function applyGarageRims(root: Object3D, model: string, rimStyle = "factory", rimColor = "factory",
  frame: Object3D = root, wheelsSetup?: Setup | null): () => void {
  const setup = normalizeWheels(wheelsSetup, model);
  if (setup) return installSet(root, model, frame, setup);
  const replace = Object.hasOwn(spokes, rimStyle);
  const tint = /^#[0-9a-f]{6}$/i.test(rimColor);
  if (model === "skyline34" && tint) return tintSkylineRims(root, rimColor);
  if (!supportsGarageRims(model) || (!replace && !tint)) return noop;
  const fit = fits[model];
  const anchors: Mesh[] = [], slots: Mesh[] = [];
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || Array.isArray(mesh.material)) return;
    const name = mesh.material.name;
    if (name !== fit.rim && name !== fit.finish && !(replace && fit.caps?.includes(name))) return;
    if (!wheelSlot(mesh, fit)) return;
    if (name === fit.rim) anchors.push(mesh);
    slots.push(mesh);
  });
  // A different LOD may have a merged shell or incomplete axle set.
  if (anchors.length !== 4) return noop;
  const originals = slots.map(mesh => mesh.material);
  const metal = new MeshStandardMaterial({color: tint ? rimColor : "#c7cdd7", roughness: .27, metalness: .68});
  if (tint && Math.max(metal.color.r, metal.color.g, metal.color.b) < .10) finishDarkAlloy(metal);
  const owned = [metal], wheels: Mesh[] = [];
  const geometry = replace ? rimGeometry(rimStyle) : undefined;
  if (geometry) {
    const highlight = new MeshStandardMaterial({color: "#e5e3df", metalness: .78, roughness: .23});
    const hidden = new MeshStandardMaterial({visible: false});
    owned.push(highlight, hidden);
    root.updateWorldMatrix(true, true);
    // Live wheel carriers are siblings of the moving body. Use that body's
    // centreline even when it has travelled and turned far from world zero.
    const inverse = frame.matrixWorld.clone().invert();
    const materials = [metal, highlight];
    for (const mesh of anchors) wheels.push(mount(mesh, inverse, geometry, materials));
    // Hide only the old primitive. Its animated node and children stay live.
    for (const mesh of slots) mesh.material = hidden;
  } else {
    for (const mesh of slots) mesh.material = metal;
  }
  const releaseInstances = instanceFittedWheels(root, wheels);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    releaseInstances();
    slots.forEach((mesh, i) => { mesh.material = originals[i]; });
    for (const wheel of wheels) wheel.removeFromParent();
    geometry?.dispose();
    for (const material of owned) material.dispose();
  };
}

// Lip, barrel and spokes. The adjacent .012 and brack slots include brake
// hardware and rubber, so only these three slots take the factory tint.
const skylineAlloy = ["rim", "riminside",
  "rNissan_SkylineGTRR34F2_1999_Wheel1A_3D_3DWheel1A_Material1.013"];

function tintSkylineRims(root: Object3D, color: string) {
  const slots = new Map<Mesh, MeshStandardMaterial>();
  const found = new Set<string>();
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) ||
        !skylineAlloy.includes(mesh.material.name)) return;
    const spin = spinnerOf(mesh);
    if (!spin) return;
    const corner = spin.name.startsWith("SPIN_") ? spin.name.slice(-2) : spin.name.slice(0, 2);
    found.add(corner + "/" + mesh.material.name);
    slots.set(mesh, mesh.material);
  });
  if (found.size !== 4 * skylineAlloy.length || slots.size !== found.size) return noop;

  // Keep the authored normal and metal maps and the prepared lighting hooks.
  const tinted = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  for (const [mesh, source] of slots) {
    let local = tinted.get(source);
    if (!local) {
      local = source.clone();
      local.color.set(color);
      local.onBeforeCompile = source.onBeforeCompile;
      local.customProgramCacheKey = source.customProgramCacheKey;
      if (Math.max(local.color.r, local.color.g, local.color.b) < .10) finishDarkAlloy(local);
      tinted.set(source, local);
    }
    mesh.material = local;
  }
  return () => {
    for (const [mesh, source] of slots) mesh.material = source;
    for (const material of tinted.values()) material.dispose();
    slots.clear();
    tinted.clear();
  };
}

// These complete sets use the measured rubber envelope. Keep them out
// of the legacy rim-only picker, especially the single-piece Timecar wheel.
const shells:Record<string,{ratio:number; width?:number; hide:string[]}> = {
  timecar:{ratio:.65,width:.95,hide:[]},
  enforcer:{ratio:.80,hide:["rim","badges"]},
  interceptor:{ratio:.78,hide:["Rim","Rim2","Iner:_A4_AC_02"]},
  skyline34:{ratio:.80,hide:[...skylineAlloy,
    tireSlots.skyline34.slice(0,-1)+"4", tireSlots.skyline34.slice(0,-1)+"5"]},
};
function spinnerOf(mesh:Mesh) {
  for (let p:Object3D|null=mesh;p;p=p.parent)
    if (/^(?:SPIN_[FR][LR]|[FR][LR]_SPINNER)$/.test(p.name)) return p;
}

function installSet(root:Object3D, model:string, frame:Object3D, setup:Setup) {
  const shell=shells[model];
  const fit=fits[model], anchors:Mesh[]=[], tires:Mesh[]=[], slots:Mesh[]=[];
  root.updateWorldMatrix(true,true);
  const inverse=frame.matrixWorld.clone().invert();
  root.traverse(node=>{
    if (!(node instanceof Mesh) || Array.isArray(node.material)) return;
    if (shell) {
      if (!spinnerOf(node)) return;
      if (node.material.name===tireSlots[model]) { anchors.push(node); tires.push(node); }
      else if (!shell.hide.includes(node.material.name)) return;
      slots.push(node);
      return;
    }
    if (!wheelSlot(node,fit)) return;
    const name=node.material.name;
    if (name===fit.rim) anchors.push(node);
    else if (name===tireSlots[model]) tires.push(node);
    else if (name!==fit.sidewall && name!==fit.finish && !fit.caps?.includes(name)) return;
    slots.push(node);
  });
  // Only the previous wide body divides each tire into eight draws.
  const segmented = model === "supra" && !grSupraInstalled;
  if (anchors.length!==4 || tires.length!==(segmented?32:4)) return noop;
  const center=(mesh:Mesh)=>{
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    return mesh.geometry.boundingBox!.getCenter(new Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
  };
  const corners=new Set<string>();
  const hidden=new MeshStandardMaterial({visible:false});
  const placeholder=new BufferGeometry();
  const mounts:Mesh[]=[], sets=new Map<string,ReturnType<typeof fittedWheel>>();
  const originals=slots.map(m=>m.material);
  let releaseInstances=noop;
  let released=false;
  const release=()=>{
    if (released) return;
    released=true;
    releaseInstances();
    slots.forEach((m,i)=>{m.material=originals[i];});
    mounts.forEach(m=>m.removeFromParent());
    sets.forEach(set=>set.dispose());
    placeholder.dispose();
    hidden.dispose();
  };
  for (const anchor of anchors) {
    const pos=center(anchor);
    const axle=pos.z>0?'front':'rear';
    corners.add(axle+(pos.x>0?'L':'R'));
    const spinner=segmented ? spinnerOf(anchor) : undefined;
    const pieces=segmented ? tires.filter(t=>spinner && spinnerOf(t)===spinner) : [];
    if (segmented && pieces.length!==8) {release();return noop;}
    const tire=segmented ? pieces[0] : tires.find(t=>center(t).distanceTo(pos)<.14);
    if (!tire) {release();return noop;}
    if (!segmented) tires.splice(tires.indexOf(tire),1);
    // The Charger rear-right rim is a half-depth shell. Use the whole tire seat.
    const pivot=mount(model==="charger70"?tire:anchor,inverse,placeholder,[]);
    mounts.push(pivot);
    pivot.updateWorldMatrix(true,false);
    let outer=0, min=Infinity, max=-Infinity;
    for(const piece of segmented ? pieces : [tire]) {
      const transform=pivot.matrixWorld.clone().invert().multiply(piece.matrixWorld);
      const points=piece.geometry.attributes.position, index=piece.geometry.index, v=new Vector3();
      for(let i=0;i<(index?.count??points.count);i++) {
        v.fromBufferAttribute(points,index?index.getX(i):i).applyMatrix4(transform);
        outer=Math.max(outer,Math.hypot(v.x,v.y));
        min=Math.min(min,v.z);max=Math.max(max,v.z);
      }
    }
    let depth=max-min, mid=(max+min)/2;
    if (model==="charger70" || shell) {
      const radius=shell?.ratio??.61;
      if (pivot.matrixAutoUpdate) pivot.updateMatrix();
      pivot.matrix.scale(new Vector3(radius,radius,.94));
      pivot.matrixAutoUpdate=false;
      outer/=radius; depth/=.94; mid/=.94;
    }
    if (!(outer>1 && outer<2 && depth>.45 && depth<2 && Math.abs(mid+.5)<.4)) {
      release();return noop;
    }
    const scale = model === "cx30" && axle === "rear" ? .76 : shell?.width ?? 1;
    // Map each saved slider independently onto the space between the
    // inner hardware and the fender. Never rewrite the saved wheel.
    const wheel = setup[axle];
    const width = model === "brz" ? (v:number) => 100 + (v-100)*.24
      : model === "camaro" ? (v:number) => depth*100 + (v-100)*(axle === "front" ? .35 : .65)
      : model === "ae86" ? (v:number) => 75 + (v-75)/2
      : model === "timecar" && axle === "front" ? (v:number) => 75 + (v-75)*.8
      : model === "enforcer" && axle === "front" ? (v:number) => 100 + (v-100)*.2 : null;
    // Both lips sit inside the shoulder. The Charger has little room
    // beyond stock at full travel, especially along the front links.
    const chargerWidth = (v: number) => v <= 100 ? v : 100 + (v - 100) * (axle === "front" ? .20 : .24);
    const fitted = model === "charger70" ? { ...wheel,
      tireWidth: chargerWidth(wheel.tireWidth), rimWidth: chargerWidth(wheel.rimWidth) * depth * .86 }
      : model === "mini" || model === "sierra" ? { ...wheel, rimWidth: wheel.rimWidth * depth * .94 }
      : width ? { ...wheel, tireWidth:width(wheel.tireWidth), rimWidth:width(wheel.rimWidth) } : wheel;
    // Reuse the same measured set across matching axles. Keep the existing
    // 0.001 tolerance for exported mesh noise, including depth-derived widths
    // expressed in percent. Distinct finishes, width fits and tires stay separate.
    const key = JSON.stringify([scale, outer.toFixed(3), depth.toFixed(3), mid.toFixed(3),
      { ...fitted, tireWidth:fitted.tireWidth.toFixed(1), rimWidth:fitted.rimWidth.toFixed(1) }]);
    let set=sets.get(key);
    if (!set) {
      set=fittedWheel(fitted,outer,depth,mid,scale);
      sets.set(key,set);
    }
    pivot.geometry=set.mesh.geometry;
    pivot.material=set.mesh.material;
  }
  if (corners.size!==4) {release();return noop;}
  slots.forEach(m=>{m.material=hidden;});
  releaseInstances=instanceFittedWheels(root,mounts);
  return release;
}
