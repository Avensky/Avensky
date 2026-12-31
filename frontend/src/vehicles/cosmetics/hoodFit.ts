import type { PanelFrame, PanelMask } from "./fleetPanelTypes.ts";
import { BufferGeometry, BoxGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { mountTrailLights } from "../tools/wrxRally.ts";
import { normalizeHood, trailFor, type TrailKit, type HoodOptions } from "./hoodOptions.ts";

// Work in the original hood's local frame. The panel stays on its authored
// hinge and carries the inserts when opened, damaged or detached.
// Vertex ranges come from the same topology-checked binding as panel paint.
// Isolate the triangles used for height queries so nearby glass, the engine
// and the rest of a combined body cannot be mistaken for a vent mount.
export function mountHood(mesh: Mesh, model: string, frame: PanelFrame, mask: Exclude<PanelMask,string>) {
  const original = mesh.geometry;
  const camaro = model === "camaro";
  const sign = model === "brz" ? -1 : 1;
  const rotated = model === "supra";
  const mid = frame[0];
  const center = ({camaro:-.0229, ae86:-.0295, "supra-1998":.00683,
    fortuner:.00155, landcruiser:-.00525} as Record<string,number>)[model] ?? 0;
  const zAt = (offset:number) => sign * (mid + offset + (model === "brz" ? .0391 : 0));
  const active = (i:number) => mask === true || mask.some(([lo,hi])=>i>=lo && i<=hi);
  const length = camaro ? .49 : model === "brz" ? .43 : Math.min(frame[2]*.39,.46);
  let faces: number[] | undefined;
  function hoodSurface() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position",shell.attributes.position);
    if (mask === true) geometry.setIndex(original.index);
    else {
      if (!faces) {
        faces = [];
        const index = original.index;
        const count = index?.count ?? original.attributes.position.count;
        for (let j=0; j<count; j+=3) {
          const a=index?.getX(j) ?? j, b=index?.getX(j+1) ?? j+1, c=index?.getX(j+2) ?? j+2;
          if (active(a) && active(b) && active(c)) faces.push(a,b,c);
        }
      }
      geometry.setIndex(faces);
    }
    const surface = new Mesh(geometry,recess);
    if (rotated) surface.rotation.x = Math.PI/2;
    surface.updateMatrixWorld();
    return surface;
  }
  let shell = original;
  let previous = "";
  const inserts = new Group();
  inserts.name = "Hood inserts";
  const blade = new BoxGeometry();
  const trim = new MeshStandardMaterial({color:0x353a40,metalness:.68,roughness:.32});
  const recess = new MeshStandardMaterial({color:0x090b0e,roughness:.72,side:DoubleSide});
  let lights: ReturnType<typeof mountTrailLights>;
  function reset() {
    lights?.dispose();
    lights = undefined;
    inserts.removeFromParent();
    inserts.clear();
    if (shell !== original) {
      if (mesh.geometry === shell) mesh.geometry = original;
      shell.dispose();
      shell = original;
    }
  }
  function update(style?: HoodOptions & {trailKit?:TrailKit; ae86_parts?: {hood?: string}}) {
    const {hoodShell,hoodVents} = normalizeHood(model === "ae86" && style?.ae86_parts?.hood === "mesa" ? undefined : style,model);
    const trail = model === "ae86" && style?.ae86_parts?.hood === "mesa" ? "factory" : trailFor(style?.trailKit,model);
    const key = hoodShell + "/" + hoodVents + "/" + trail;
    if (key === previous) return;
    previous = key;
    reset();
    if (hoodShell !== "factory") {
      shell = original.clone();
      const pos = shell.attributes.position;
      const cowl = hoodShell === "cowl";
      const width = Math.min(cowl ? .34 : .42,frame[1]*.72);
      const power = cowl ? 6 : 2;
      const height = cowl ? .065 : .041;
      const normal = shell.attributes.normal;
      const n = new Vector3();
      for (let i=0; i<pos.count; i++) {
        if (!active(i)) continue;
        const x = (pos.getX(i)-center) / width;
        const z = ((rotated ? pos.getY(i) : pos.getZ(i))-zAt(cowl ? -.07 : 0)) / length;
        const edge = 1-x**power-z**4;
        if (edge<=0) continue;
        const lift = height*edge*edge;
        if (rotated) pos.setZ(i,pos.getZ(i)-lift);
        else pos.setY(i,pos.getY(i)+lift);
        // Transform only the lifted normals. Regenerating the whole shell
        // would smooth authored seams on doors and other untouched panels.
        if (normal) {
          n.fromBufferAttribute(normal,i);
          const k = 2*height*edge*(rotated ? -n.z : n.y);
          n.x += k*power*x**(power-1)/width;
          if (rotated) n.y += k*4*z**3/length;
          else n.z += k*4*z**3/length;
          n.normalize();
          normal.setXYZ(i,n.x,n.y,n.z);
        }
      }
      shell.computeBoundingSphere();
      shell.computeBoundingBox();
      mesh.geometry = shell;
    }
    if (hoodVents === "factory" && trail === "factory") return;
    // Sample both banks before installing any blades. Reject a missing
    // support point instead of leaving half a vent floating over a cutout.
    const surface = hoodSurface();
    const ray = new Raycaster(new Vector3(),new Vector3(0,-1,0));
    const count = hoodVents === "louvers" ? 6 : 3;
    // Both exports have real apertures. Look for a mirrored pair of
    // clear strips, preferring the original size over a narrower insert.
    const height = (x:number,z:number) => {
      ray.ray.origin.set(x,3,z);
      return ray.intersectObject(surface,false)[0]?.point.y;
    };
    if (trail !== "factory") {
      if (rotated) inserts.rotation.x = -Math.PI/2;
      lights = mountTrailLights(inserts,trail,center,zAt(0),frame[2],sign,height,hoodVents !== "factory");
      if (lights) mesh.add(inserts);
    }
    if (hoodVents === "factory") { surface.geometry.dispose(); return; }
    function sample(span:number, offset:number, scale:number) {
      const pitch = .24*scale/count;
      const half = .068*scale;
      const rows = [];
      for (const side of [-1,1]) for (let i=0;i<count;i++) {
        const x = center + side*span;
        const z = zAt(offset+(i-(count-1)/2)*pitch);
        const y=height(x,z);
        if (y==null) return;
        const left=height(x-half,z), right=height(x+half,z);
        const front=height(x,z+pitch*.46), rear=height(x,z-pitch*.46);
        if (left==null || right==null || front==null || rear==null ||
            Math.abs(left+right-2*y)>.018 || Math.abs(front+rear-2*y)>.012 ||
            Math.abs(right-left)>half || Math.abs(front-rear)>pitch*.6) return;
        rows.push({x,y,z,pitch,scale,roll:Math.atan2(right-left,half*2),
          slope:-Math.atan2(front-rear,pitch*.92)});
      }
      return rows;
    }
    function fit() {
      for (const scale of [1,.8,.65]) {
        for (const offset of [0,-.15,.15,-.26,.26]) {
          for (const span of [camaro ? .405 : .375,.34,.28,.215,.45,.15,.095]) {
            const rows=sample(span,offset,scale);
            if (rows) return rows;
          }
        }
      }
    }
    const rows=fit();
    surface.geometry.dispose();
    if (!rows) return;
    if (rotated) inserts.rotation.x = -Math.PI/2;
    for (const {x,y,z,pitch,scale,roll,slope} of rows) {
      const row = new Group();
      row.position.set(x,y+.002,z);
      row.rotation.z = roll;
      row.rotation.x = slope;
      const base = new Mesh(blade,recess);
      base.scale.set(.145*scale,.009,pitch*1.015);
      const fin = new Mesh(blade,trim);
      fin.scale.set(.136*scale,.006,pitch*.68);
      fin.position.y = .006 + pitch*.09;
      fin.rotation.x = sign * (count===6 ? .25 : .31);
      row.add(base,fin);
      inserts.add(row);
    }
    mesh.add(inserts);
  }
  return {update,setLights(on:boolean) { lights?.setLights(on); },dispose() { reset(); blade.dispose(); trim.dispose(); recess.dispose(); }};
}
