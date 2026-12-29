import { BufferAttribute, BufferGeometry, Matrix3, Mesh, Vector3, type Object3D } from "three";
import { coupeArches, coupePanels } from "./coupePanels.ts";
import type { CoupeBody } from "./bodyKits.ts";

// Use the same unscaled car frame as fitWheelWells. The overfenders are
// sections of the shell itself. Hiding them would leave the arches open.
function smooth(t: number) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);
}
function lateral(x:number, y:number, z:number, body:CoupeBody) {
  const front=z>0;
  const d=Math.abs(z-(front ? 1.313 : -1.299));
  const side=smooth((Math.abs(x)-.86)/.154);
  const shoulder=smooth((.59-d)/.21)*smooth((.855-y)/.18)*smooth((y-.07)/.12);
  const spread=body==="base" ? (front ? -.042 : -.052) : (front ? .022 : .030);
  // Taper into the fixed rear tub near full compression. Both inner
  // liners stay on BODY_CHASSIS in the original fitWheelWells pose.
  const liner=body==="base" && !front
    ? smooth((.38-d)/.10)*smooth((.79-y)/.06)*smooth((1.09-Math.abs(x))/.132)
    : 0;
  // With a full-width replacement rim, the steered front shoulder sweeps
  // the rim of the opening at the hydraulic stop. Keep that inner lip
  // in place and blend out to the narrower skin beyond the swept circle.
  const edge=body==="base" && front
    ? smooth((Math.hypot(d,y-.42)-.346)/.042)
    : 1;
  return Math.sign(x)*spread*side*shoulder*(1-liner)*edge;
}

function fitPanel(root:Object3D, mesh:Mesh, body:CoupeBody) {
  const source:BufferGeometry=mesh.geometry;
  const pos=source.attributes.position, normals=source.attributes.normal;
  const local=root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const inverse=local.clone().invert();
  const normalOut=new Matrix3().getNormalMatrix(local);
  const normalIn=new Matrix3().getNormalMatrix(inverse);
  const p=new Vector3(), n=new Vector3();
  let points:BufferAttribute|undefined, directions:BufferAttribute|undefined;

  for(let i=0;i<pos.count;i++) {
    p.fromBufferAttribute(pos,i).applyMatrix4(local);
    const {x,y,z}=p;
    const offset=lateral(x,y,z,body);
    if (!offset) continue;
    if (!points) {
      // Isolate only the two changed streams, even for interleaved sources.
      points=new BufferAttribute(new Float32Array(pos.count*3),3);
      directions=new BufferAttribute(new Float32Array(pos.count*3),3);
      for (let j=0;j<pos.count;j++) {
        points.setXYZ(j,pos.getX(j),pos.getY(j),pos.getZ(j));
        directions.setXYZ(j,normals.getX(j),normals.getY(j),normals.getZ(j));
      }
    }
    p.x+=offset;
    p.applyMatrix4(inverse);
    points.setXYZ(i,p.x,p.y,p.z);
    // Transform authored normals by the inverse transpose of the local
    // deformation. Rebuilding them per triangle facets the split UV seams.
    const h=.0001;
    const dx=(lateral(x+h,y,z,body)-lateral(x-h,y,z,body))/(2*h);
    const dy=(lateral(x,y+h,z,body)-lateral(x,y-h,z,body))/(2*h);
    const dz=(lateral(x,y,z+h,body)-lateral(x,y,z-h,body))/(2*h);
    n.fromBufferAttribute(normals,i).applyNormalMatrix(normalOut);
    n.x/=1+dx;
    n.y-=n.x*dy;
    n.z-=n.x*dz;
    n.applyNormalMatrix(normalIn);
    directions!.setXYZ(i,n.x,n.y,n.z);
  }
  if (!points || !directions) return;
  const copy=new BufferGeometry();
  copy.name=source.name;
  copy.setIndex(source.index);
  for (const [name,attr] of Object.entries(source.attributes)) copy.setAttribute(name,attr);
  copy.setAttribute("position",points);
  copy.setAttribute("normal",directions);
  for (const g of source.groups) copy.addGroup(g.start,g.count,g.materialIndex);
  copy.setDrawRange(source.drawRange.start,source.drawRange.count);
  copy.computeBoundingBox();
  copy.computeBoundingSphere();
  return {mesh,source,copy, release() {
    if (mesh.geometry===copy) mesh.geometry=source;
    // Only the fitted position and normal buffers belong to this layer.
    // Keep the shared index and UVs resident for other cars and resets.
    copy.setIndex(null);
    for (const name of Object.keys(copy.attributes)) {
      if (name!=="position" && name!=="normal") copy.deleteAttribute(name);
    }
    copy.dispose();
  }};
}

export function fitCoupeBody(root:Object3D, body:CoupeBody) {
  if (body==="factory") return;
  const parts:Mesh[]=[];
  for (const name of coupePanels) {
    const panel=root.getObjectByName(name);
    if (!(panel instanceof Mesh) || !panel.geometry.attributes.position ||
      !panel.geometry.attributes.normal || !panel.geometry.index) return;
    parts.push(panel);
  }
  // Match the full-detail shell. A generic or simplified LOD must never
  // receive only one axle, nor borrow the full model's panel mapping.
  const nose=parts.find(m=>m.name==="Mesh191_body_0")!.geometry;
  if (nose.index?.count!==10779 || nose.attributes.position.count!==10627) return;
  root.updateWorldMatrix(true,true);
  const layers=parts.map(m=>fitPanel(root,m,body));
  if (coupeArches.some(name=>!layers.some(layer=>layer?.mesh.name===name))) {
    for(const layer of layers) layer?.release();
    return;
  }
  for (const layer of layers) if (layer) layer.mesh.geometry=layer.copy;
  return ()=>{
    for (const layer of layers) layer?.release();
  };
}
