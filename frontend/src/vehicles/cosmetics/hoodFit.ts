import { BoxGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { normalizeHood, type HoodOptions } from "./hoodOptions.ts";

// Work in the original hood's local frame. The panel stays on its authored
// hinge and carries the inserts when opened, damaged or detached.
export function mountHood(mesh: Mesh, model: string) {
  const original = mesh.geometry;
  const camaro = model === "camaro";
  const sign = camaro ? 1 : -1;
  const mid = camaro ? 1.454 : 1.373;
  const center = camaro ? -.0229 : 0;
  const zAt = (offset:number) => sign * (mid + offset + (camaro ? 0 : .0391));
  let shell = original;
  let previous = "";
  const inserts = new Group();
  inserts.name = "Hood inserts";
  const blade = new BoxGeometry();
  const trim = new MeshStandardMaterial({color:0x353a40,metalness:.68,roughness:.32});
  const recess = new MeshStandardMaterial({color:0x090b0e,roughness:.72,side:DoubleSide});
  function reset() {
    inserts.removeFromParent();
    inserts.clear();
    if (shell !== original) {
      if (mesh.geometry === shell) mesh.geometry = original;
      shell.dispose();
      shell = original;
    }
  }
  function update(style?: HoodOptions) {
    const {hoodShell,hoodVents} = normalizeHood(style,model);
    const key = hoodShell + "/" + hoodVents;
    if (key === previous) return;
    previous = key;
    reset();
    if (hoodShell !== "factory") {
      shell = original.clone();
      const pos = shell.attributes.position;
      const cowl = hoodShell === "cowl";
      for (let i=0; i<pos.count; i++) {
        const x = (pos.getX(i)-center) / (cowl ? .34 : .42);
        const z = (pos.getZ(i)-zAt(cowl ? -.07 : 0)) / (camaro ? .49 : .43);
        const edge = Math.max(0,1-x**(cowl ? 6 : 2)-z**4);
        pos.setY(i,pos.getY(i)+(cowl ? .065 : .041)*edge*edge);
      }
      shell.computeVertexNormals();
      shell.computeBoundingSphere();
      shell.computeBoundingBox();
      mesh.geometry = shell;
    }
    if (hoodVents === "factory") return;
    // Sample both banks before installing any blades. Reject a missing
    // support point instead of leaving half a vent floating over a cutout.
    const surface = new Mesh(shell,recess);
    const ray = new Raycaster(new Vector3(),new Vector3(0,-1,0));
    const count = hoodVents === "louvers" ? 6 : 3;
    // Both exports have real apertures. Look for a mirrored pair of
    // clear strips, preferring the original size over a narrower insert.
    const height = (x:number,z:number) => {
      ray.ray.origin.set(x,3,z);
      return ray.intersectObject(surface,false)[0]?.point.y;
    };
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
    if (!rows) return;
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
  return {update,dispose() { reset(); blade.dispose(); trim.dispose(); recess.dispose(); }};
}
