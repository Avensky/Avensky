import { Mesh, Vector3, type Object3D } from 'three';

// Local clearances in metres on the unscaled full-detail shells. Leave the
// suspension, tire contact patches and painted body panels in their original pose.
const wells = new Map([
  ['cx30',['bottom001','black']],
  ['landcruiser',['TRIM_GEO_14','landcruiser_plas_black_shine']],
  ['sierra',['TRIM_GEO_2','chassis']],
]);
export function fitWheelWells(root:Object3D, model:string) {
  const slot=wells.get(model);
  if (!slot) return;
  const mesh=root.getObjectByName(slot[0]);
  if (!(mesh instanceof Mesh) || mesh.material.name!==slot[1]) return;
  mesh.updateWorldMatrix(true,false);
  const local=root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const inverse=local.clone().invert();
  const original=mesh.geometry, geometry=original.clone();
  const position=geometry.attributes.position, p=new Vector3();
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i).applyMatrix4(local);
    const x=Math.abs(p.x), side=Math.sign(p.x);
    if(model==='cx30'){
      const dz=p.z-(p.z>0?1.245:-1.374);
      if(x<.54 || Math.abs(dz)>.56 || p.y<-.55)continue;
      const dy=p.y+.51;
      const r=Math.hypot(dy,dz);
      if(r<.20 || r>.50)continue;
      const scale=Math.max(1,(.397+.11*Math.max(0,dy/r))/r);
      p.z+=dz*(scale-1);
      p.y+=dy*(scale-1);
    } else {
      const truck=model==='sierra';
      const rear=!truck && p.z<0;
      const dz=Math.abs(p.z-(truck?2.006:rear?-1.327:1.526));
      if(dz>.72 || p.y>.12 || x<.28 || x>(truck?.66:rear?.78:.59))continue;
      const limit=truck?.45:rear?.65:.47;
      p.x=side*Math.min(x,limit+.07*(x-limit));
    }
    p.applyMatrix4(inverse);
    position.setXYZ(i,p.x,p.y,p.z);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  mesh.geometry=geometry;
  return ()=>{mesh.geometry=original;geometry.dispose();};
}
