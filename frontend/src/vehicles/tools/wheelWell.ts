import { BufferGeometry, Mesh, Vector3, type Object3D } from 'three';

// Trim2 is also the source for the AE86's shared detail colors. Keep one
// corrected position buffer per export and release it with the source.
const ae86Liners = new WeakMap<BufferGeometry, BufferGeometry>();

// Local clearances in metres on the unscaled full-detail shells. Leave the
// suspension, tire contact patches and painted body panels in their original pose.
const wells = new Map([
  ['brz',['BODY_CHASSIS','black1']],
  ['ae86',['Plane012','Trim2.002']],
  ['camaro',['CHASSIS','chassis.001']],
  ['cx30',['bottom001','black']],
  ['mini',['TRIM_GEO_4','Underbody']],
  ['timecar',['Mesh046_2','Time:BTTF_TimeMachine1_1985Coloured_Material1']],
  ['supra-1998',['body002_4','undercarriage']],
  ['skyline34',['Object_1373001_1','rNissan_SkylineGTRR34F2_1999Base_Material1']],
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
  const original: BufferGeometry = mesh.geometry;
  const cached = model === 'ae86' ? ae86Liners.get(original) : undefined;
  if (cached) {
    mesh.geometry = cached;
    return () => { mesh.geometry = original; };
  }
  const geometry = model === 'ae86' ? new BufferGeometry() : original.clone();
  if (model === 'ae86') {
    geometry.setIndex(original.index);
    for (const [name, attribute] of Object.entries(original.attributes))
      geometry.setAttribute(name, name === 'position' ? attribute.clone() : attribute);
    for (const group of original.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  }
  const position=geometry.attributes.position, p=new Vector3();
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i).applyMatrix4(local);
    const x=Math.abs(p.x), side=Math.sign(p.x);
    if(model==='brz'||model==='camaro'){
      const coupe=model==='brz',front=p.z>0;
      const dz=p.z-(coupe?(front?1.313:-1.299):(front?1.419:-1.396));
      const dy=p.y-(coupe ? .327 : .363),r=Math.hypot(dy,dz);
      if(x<.38||Math.abs(dz)>.53||dy<-.20||dy>.53)continue;
      if(!coupe&&x<.69&&(dy>=0||x>.529))p.x=side*(.48+(x-.48)*.19);
      if(dy>=0&&r>.21&&r<.51){
        const scale=Math.max(1,((coupe ? .345 : .392)+(coupe ? .044 : .066)*Math.max(0,dy/r))/r);
        p.z+=dz*(scale-1);p.y+=dy*(scale-1);
      }
      // The Camaro shoulder sweeps past the lower leading lip at 25–32°.
      if (!coupe && front && dz > .36 && dz < .41 && Math.abs(dy) < .13) p.z += .009;
    } else if(model==='ae86'){
      const cx=p.x+.02925;
      if(Math.abs(Math.abs(cx)-.5275)>.0025 || Math.abs(p.z-1.26)>.405 || p.y<.14 || p.y>.61)continue;
      p.x-=Math.sign(cx)*.052;
    } else if(model==='supra-1998'){
      // Two short undercarriage ledges beside the archive model's tires.
      const cx = Math.abs(p.x - .0075);
      if (Math.abs(p.z - 1.08) < .038 && p.y > .36 && p.y < .52 && cx > .484 && cx < .574)
        p.x -= side * .026;
      else if (Math.abs(p.z + 1.166) < .06 && Math.abs(p.y - .148) < .009 && cx > .49 && cx < .535)
        p.x -= side * .037;
      else continue;
    } else if(model==='timecar'){
      // Recess just the two rear underfloor flange ends.
      if(Math.abs(x-.649)>.003 || Math.abs(p.z+1.043)>.003 || Math.abs(p.y+.400)>.006)continue;
      p.x-=side*.023;
    } else if(model==='skyline34'){
      // Recess the inner front liners for steering. The painted flares
      // belong to a different mesh and stay in their authored positions.
      if(x<.37 || x>.72 || Math.abs(p.z-1.3365)>.47 || p.y<-.51 || p.y>.08)continue;
      p.x=side*(.37+(x-.37)*.12);
    } else if(model==='mini'){
      if(Math.abs(x-.576)>.003 || Math.abs(p.z-1.168)>.42 || p.y<-.63 || p.y>-.07)continue;
      p.x=side*.435;
    } else if(model==='cx30'){
      const dz=p.z-(p.z>0?1.245:-1.374);
      if(x<.54 || Math.abs(dz)>.56 || p.y<-.55)continue;
      const dy=p.y+.51;
      const r=Math.hypot(dy,dz);
      if(r<.20 || r>.50)continue;
      if(p.z<0) p.x-=side*.018*Math.max(0,1-Math.abs(x-.68)/.055);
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
  if (model === 'ae86') {
    ae86Liners.set(original, geometry);
    function release() {
      ae86Liners.delete(original);
      original.removeEventListener('dispose', release);
      geometry.dispose();
    }
    original.addEventListener('dispose', release);
    return () => { mesh.geometry = original; };
  }
  return ()=>{mesh.geometry=original;geometry.dispose();};
}
