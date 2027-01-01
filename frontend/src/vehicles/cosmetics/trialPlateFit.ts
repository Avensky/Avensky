import { miataFitId } from "../miataBase.ts";
import { InstancedMesh, Matrix4, Mesh, SkinnedMesh, Vector3, type BufferGeometry, type Object3D } from "three";
import type { plateHolders } from "./plateFits.ts";

type Face = ReturnType<typeof plateHolders>[number]["faces"][number];
export type PlateMount = { host: Mesh; face: Face };

// All trial road exports use metres, Y up, +Z forward. Ignore the garage
// turntable, car pose and presentation scale (including a zero-scale reveal).
export function plateFrame(host: Mesh, root: Object3D) {
  const frame = new Matrix4();
  for (let n: Object3D | null = host; n && n !== root; n = n.parent) {
    if (n.matrixAutoUpdate) n.updateMatrix();
    frame.premultiply(n.matrix);
  }
  return frame;
}

// A plate can share a draw with the one on the opposite bumper, or with
// stray vertices at the model origin. Measure each end independently.
function measure(host: Mesh, frame: Matrix4, side: number): PlateMount | undefined {
  const attr = host.geometry.getAttribute("position");
  const v = new Vector3();
  let count=0, sy=0, sz=0, syz=0, syy=0;
  let left=Infinity, right=-Infinity, bottom=Infinity, top=-Infinity;
  for (let i=0; i<attr.count; i++) {
    v.fromBufferAttribute(attr,i).applyMatrix4(frame);
    if (side*v.z < 1.35) continue;
    left=Math.min(left,v.x); right=Math.max(right,v.x);
    top=Math.max(top,v.y); bottom=Math.min(bottom,v.y);
    count++; sy+=v.y; sz+=v.z; syy+=v.y*v.y; syz+=v.y*v.z;
  }
  const width=right-left, height=top-bottom;
  if (count<4 || width<.225 || width>.56 || height<.075 || height>.205 ||
      width<1.5*height || width>5.8*height || bottom<.16 || top>1.55) return;
  const slope=(count*syz-sy*sz)/(count*syy-sy*sy);
  if (!Number.isFinite(slope) || Math.abs(slope)>.65) return;
  const y=(top+bottom)/2;
  let near=-Infinity, far=Infinity;
  for (let i=0; i<attr.count; i++) {
    v.fromBufferAttribute(attr,i).applyMatrix4(frame);
    if (side*v.z < 1.35) continue;
    const z=side*(v.z-slope*(v.y-y));
    near=Math.max(near,z); far=Math.min(far,z);
  }
  if (near-far>.042) return;
  return { host, face: { x:(left+right)*500, y:y*1000, z:side*(near*1000+1.5),
    width:width*1000, height:height*1000, slope } };
}

function isHolder(model: string, mesh: Mesh) {
  if (Array.isArray(mesh.material)) return false;
  const label = [mesh.material.name,mesh.name,mesh.parent?.name].join(" ");
  if (/light|lamp|skid|valve|sill|tread|crom_plate/i.test(label)) return false;
  return /licen[sc]e|lisence|(?:number|manufacturer|registration)[ _-]*plate|\bplate\b|platnomor|paizhao/i.test(label) ||
    model === "review-bmw-m3-e46-m2-motoring" && /Boot6_Mesh_008_M_CarPaint_Max_010/.test(label) ||
    model === "review-wrangler-sport-s-1941-2025" && /25Wrangler_Sports_82213250AB/.test(label);
}

// Packed garage and driving instances share immutable buffer geometry.
// Cache depth samples only, never names, registrations, meshes or materials.
const scans = new WeakMap<BufferGeometry, { frame: Matrix4; center: number; depths: Float64Array }>();

// For an unlabelled bumper, sample a 30 cm-wide strip of the actual rear
// surface. A single pass over its triangles replaces dozens of raycasts.
// Reject gaps, glass, lighting, and curved or stepped areas that cannot
// support the entire plate. Never place a label on a guessed bounding box.
function bumper(root: Object3D, center: number, height: number, recess?: Mesh): PlateMount | undefined {
  const cols=7, rows=43, stride=.02, origin=.22;
  const depth = new Float64Array(rows*cols).fill(Infinity);
  const owners: (Mesh|undefined)[] = [];
  const a=new Vector3(), b=new Vector3(), c=new Vector3();
  root.traverse(node=>{
    if (!(node instanceof Mesh) || !node.visible || node instanceof SkinnedMesh || node instanceof InstancedMesh) return;
    const {geometry,material}=node;
    const attr=geometry.getAttribute("position");
    if (!attr || (!Array.isArray(material) && (!material.visible || material.opacity<.1))) return;
    const frame=plateFrame(node,root);
    const bounds=geometry.boundingBox?.clone().applyMatrix4(frame);
    if (bounds && (bounds.min.z> -1.35 || bounds.min.x>center+.15 || bounds.max.x<center-.15 ||
        bounds.min.y>origin+(rows-1)*stride || bounds.max.y<origin)) return;
    const allowed=!Array.isArray(material) && material.opacity>=.95 &&
      (recess ? node===recess :
        !/glass|window|tire|tyre|wheel|exhaust|light|lamp|lens|reflector|spare|hitch|grill|mirror/i.test(material.name+" "+node.name));
    const cached=scans.get(geometry);
    let samples: Float64Array;
    if (cached && cached.center===center && cached.frame.equals(frame)) {
      samples=cached.depths;
    } else {
      samples=new Float64Array(depth.length).fill(Infinity);
      const index=geometry.index, count=index?.count ?? attr.count;
      for (let i=0;i+2<count;i+=3) {
        a.fromBufferAttribute(attr,index ? index.getX(i) : i).applyMatrix4(frame);
        b.fromBufferAttribute(attr,index ? index.getX(i+1) : i+1).applyMatrix4(frame);
        c.fromBufferAttribute(attr,index ? index.getX(i+2) : i+2).applyMatrix4(frame);
        if (Math.min(a.z,b.z,c.z)>-1.35 ||
            Math.min(a.x,b.x,c.x)>center+.15 || Math.max(a.x,b.x,c.x)<center-.15) continue;
        const x0=Math.max(0,Math.ceil((Math.min(a.x,b.x,c.x)-center)/.05+3));
        const x1=Math.min(cols-1,Math.floor((Math.max(a.x,b.x,c.x)-center)/.05+3));
        if (x0>x1) continue;
        const y0=Math.max(0,Math.ceil((Math.min(a.y,b.y,c.y)-origin)/stride));
        const y1=Math.min(rows-1,Math.floor((Math.max(a.y,b.y,c.y)-origin)/stride));
        const bx=b.x-a.x, by=b.y-a.y, cx=c.x-a.x, cy=c.y-a.y, det=bx*cy-by*cx;
        if (y0>y1 || Math.abs(det)<1e-10) continue;
        for (let row=y0;row<=y1;row++) for (let col=x0;col<=x1;col++) {
          const x=center+(col-3)*.05-a.x, y=origin+row*stride-a.y;
          const u=(x*cy-y*cx)/det, v=(y*bx-x*by)/det;
          if (u< -1e-6 || v< -1e-6 || u+v>1.000001) continue;
          const z=a.z+u*(b.z-a.z)+v*(c.z-a.z), cell=row*cols+col;
          if (z<samples[cell]) samples[cell]=z;
        }
      }
      scans.set(geometry,{frame,center,depths:samples});
    }
    for (let cell=0;cell<depth.length;cell++) {
      if (samples[cell]>=depth[cell]) continue;
      depth[cell]=samples[cell];
      owners[cell]=allowed ? node : undefined;
    }
  });
  const rear=Math.min(...depth);
  let best: PlateMount | undefined, score=Infinity;
  for (let row=4;row<rows-4;row++) {
    const middle=row*cols+3, host=owners[middle];
    if (!host || depth[middle]>rear+.39) continue;
    const slope=(depth[middle+4*cols]-depth[middle-4*cols])/(8*stride);
    if (!Number.isFinite(slope) || Math.abs(slope)>.52) continue;
    let near=Infinity, far=-Infinity;
    for (let j=-4;j<=4;j++) for (let i=-3;i<=3;i++) {
      const sample=middle+j*cols+i;
      const z=owners[sample] ? depth[sample]-slope*j*stride : Infinity;
      near=Math.min(near,z); far=Math.max(far,z);
    }
    const y=origin+row*stride, gap=far-near;
    const cost=gap + .04*Math.abs(y-height) + .004*Math.abs(slope);
    if (gap<=.014 && cost<score) {
      score=cost;
      best={host,face:{x:center*1000,y:y*1000,z:near*1000-1.5,width:300,height:148,slope}};
    }
  }
  return best;
}

export function trialPlateMounts(root: Object3D, model: string): PlateMount[] {
  // The Miata's painted trunk shares a draw named for the headlight lid.
  // Accept the complete body, split lids, and the roof-off draw. The
  // optional deck lip changes only the draw range, never the recess.
  if (miataFitId(model) === "review-miata-mx5-mx5") {
    const panel = root.getObjectByName("RLA_miata_headlight_R_popup001_RRpbrPaintPrimary_0");
    if (!(panel instanceof Mesh) || panel.geometry.attributes.position?.count !== 26070 ||
        ![107007, 105891, 95541].includes(panel.geometry.index?.count)) return [];
    const rear = bumper(root, -.00365, .58, panel);
    return rear && rear.face.y === 580 && Math.abs(rear.face.z + 1853) < 3 &&
      Math.abs(rear.face.slope - .176) < .02 ? [rear] : [];
  }
  const ends = new Map<number,PlateMount>();
  root.traverse(mesh=>{
    if (!(mesh instanceof Mesh) || !mesh.visible || !mesh.geometry.getAttribute("position") || !isHolder(model,mesh)) return;
    const frame=plateFrame(mesh,root);
    for (const side of [-1,1]) {
      const mount=measure(mesh,frame,side);
      if (!mount) continue;
      const old=ends.get(side);
      if (!old || side*mount.face.z > side*old.face.z) ends.set(side,mount);
    }
  });
  if (!ends.has(-1)) {
    const rear=bumper(root,model.includes("wrangler") ? .55 : 0,model.includes("civic") ? .73 : .58);
    if (rear) ends.set(-1,rear);
  }
  return [...ends.values()];
}
