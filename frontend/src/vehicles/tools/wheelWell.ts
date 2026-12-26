import { BufferGeometry, Mesh, Vector3, type Object3D } from 'three';

// Trim2 is also the source for the AE86's shared detail colors. Keep one
// corrected position buffer per export and release it with the source.
const ae86Liners = new WeakMap<BufferGeometry, BufferGeometry>();

// Local clearances in metres on the unscaled full-detail shells. Leave the
// suspension, tire contact patches and painted body panels in their original pose.
const chargerLiners = new Map([
  ['chargerBase', ['Interior_Geo_lodA003_1', 'Base']],
  ['chargerLink', ['Interior_Geo_lodA003_2', 'Coloured']],
]);
const supraLiners = new Map([
  ['supraBase', ['tKit6_Base_Geo_lodA_Kit6_Base_Geo_lodA_Toyota_GRSupraTNR6_2020Base_Material', 't:Toyota_GRSupraTNR6_2020Base_Material1']],
  ['supraTrim', ['tKit6_Coloured_Geo_lodA_Kit6_Coloured_Geo_lodA_Toyota_GRSupraTNR6_2020Coloured_Material', 't:Toyota_GRSupraTNR6_2020Coloured_Material1']],
  ['supraWall', ['tEngine_Geo_lodA_Engine_Geo_lodA_Toyota_GRSupraTNR6_2020EngineA_Material', 't:Toyota_GRSupraTNR6_2020EngineA_Material1']],
]);
const wells = new Map([
  ['enforcer',['Mesh020_4','chassis']],
  ['interceptor',['Mesh083','Under']],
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
  if (model === 'supra' || model === 'charger70') {
    const liners = model === 'supra' ? supraLiners : chargerLiners;
    const restores = [...liners.keys()].map(key => fitWell(root, key));
    return () => { for (const restore of restores) restore?.(); };
  }
  return fitWell(root, model);
}
function fitWell(root: Object3D, model: string) {
  const slot = supraLiners.get(model) ?? chargerLiners.get(model) ?? wells.get(model);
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
    if (chargerLiners.has(model)) {
      // Recess only the inner liner and stationary links behind the front
      // tires. Blend the links back into their original attachment points.
      const dz=p.z-1.632, d=Math.abs(dz);
      if(model==='chargerBase' && x>.85 && x<.89 && p.y>.075 && p.y<.185 && Math.abs(p.z+1.292)<.36){
        // Open the rear liner crown for a wide replacement under compression.
        p.x+=side*.055;
      } else if(d>.61 || x<.24)continue;
      else if(model==='chargerBase'){
        if(x<.56 && p.y<0)p.x-=side*(x-.24)*.36;
        else if(x>=.56 && x<.90 && d<.32 && p.y>-.09 && p.y<.06)p.y+=.050;
        else continue;
      } else {
        const f=Math.min(1,(.865-x)/.07,(-.03-p.y)/.15,(.61-d)/.08);
        if(f<=0)continue;
        p.x-=side*Math.min(.105,(x-.24)*.40)*f;
        p.y+=(-.365-p.y)*.38*Math.min(1,(x-.24)/.25,Math.max(0,(.29-d)/.12));
        p.z-=dz*.57*Math.min(1,(x-.24)/.25,Math.max(0,(.27-d)/.15));
      }
    } else if (supraLiners.has(model)) {
      // Ease the three inboard surfaces together. The painted arch keeps
      // its original geometry at every steering angle.
      const edge = Math.abs(p.z - 1.239);
      const top = model === 'supraBase' ? .77 : .695;
      const f = Math.min(1, (.69 - x) / .035, (top - p.y) / .18, (.515 - edge) / .176);
      if (model === 'supraBase' && x > .70 && x < .97 && p.y > .58 && p.y < .75 && edge < .35) {
        p.y += .013;
      } else if (x >= .51 && p.y >= .09 && f > 0) {
        p.x -= side * (x - .51) * .63 * f;
      } else continue;
    } else if(model==='interceptor'){
      if(Math.abs(x-.5925)>.003)continue;
      if(p.z<0){
        if(Math.abs(p.z+1.38)>.12||p.y<.15||p.y>.17)continue;
        p.y+=.022;
      } else {
        const dz=p.z-1.301,dy=p.y+.27,r=Math.hypot(dz,dy);
        if(Math.abs(dz)>.386||dy<-.21||dy>.35)continue;
        p.x=side*.435;
        if(dy>0&&r>.27&&r<.40){
          const scale=Math.max(1,.444/r);
          p.y+=dy*(scale-1);p.z+=dz*(scale-1);
        }
      }
    } else if(model==='enforcer'){
      if(p.z<0){
        // Recess the inside edge and lift the upper seams above the
        // loaded outside shoulder on a turn across the 30 mm joint.
        const edge=Math.abs(p.z+1.438);
        if(x>.559 && x<.567 && edge<.25 && p.y>.05 && p.y<.14)p.y+=.020;
        else if(x>=.70 && x<=.74 && edge<=.085 && Math.abs(p.y+.04)<=.01)p.x-=side*.045;
        else continue;
      } else {
        const dz=p.z-1.243;
        // Follow the inboard lip and its three upper seams through a
        // steered bump. The livery and the outer arch remain untouched.
        if(Math.abs(x-.539)<.002 && Math.abs(dz+.330)<.002 && Math.abs(p.y+.103)<.002){
          p.y+=.06;
        } else if(x<.53 || x>.85 || Math.abs(dz)>.29 || p.y>(x>.70 ? .127 : .104) || p.y<-.47)continue;
        else if(Math.abs(x-.539)<.002 && p.y>0){
          if(Math.abs(dz)<.02){p.y+=.075;p.x+=side*.14;p.z-=.04;}
          else if(dz<0)p.y+=.100;
          else {p.y+=.075;p.x+=side*.06;}
        } else if(Math.abs(x-.811)<.002 && Math.abs(dz)>.12){
          p.z-=dz*.44;
          if(p.y>-.12)p.y-=.032;
        } else if(p.y<-.39 && x<.56){
          p.z-=dz*.64;
          p.y+=.055;
        } else if(Math.abs(dz)<.14){
          if(p.y>-.15 && x>.58)p.x=side*(.58+(x-.58)*.12);
          else if(x>.8 && p.y>-.20)p.y-=.085;
          else if(x>.8){p.z-=dz*.62;p.y+=.036;}
        }
      }
    } else if(model==='brz'||model==='camaro'){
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
      // Only the inside seams of the two liners share these X coordinates.
      if(Math.abs(Math.abs(cx)-.592)<.002 && Math.abs(p.z+1.16)<.38 && p.y>.31 && p.y<.60){
        p.x+=Math.sign(cx)*Math.max(0,p.y-.47)*.07;
        p.y+=(p.y-.31)*.38;
      } else {
        if(Math.abs(Math.abs(cx)-.5275)>.0025 || Math.abs(p.z-1.26)>.405 || p.y<.14 || p.y>.61)continue;
        p.x-=Math.sign(cx)*.052;
        const dy=p.y-.2835,dz=p.z-1.26,r=Math.hypot(dy,dz);
        if(p.y>.36 && r<.350){
          // Fade the crown into its neighboring seams clear of the footwell.
          const f=(.350/r-1)*Math.max(0,Math.min(1,(dz+.08)/.16,(.32-dz)/.115));
          p.y+=dy*f;
          p.z+=dz*f;
        }
      }
    } else if(model==='supra-1998'){
      // Two short undercarriage ledges beside the archive model's tires.
      const cx = Math.abs(p.x - .0075);
      if (Math.abs(p.z - 1.08) < .038 && p.y > .36 && p.y < .52 && cx > .484 && cx < .574)
        p.x -= side * .026;
      else if (Math.abs(p.z + 1.166) < .06 && Math.abs(p.y - .148) < .009 && cx > .49 && cx < .535)
        p.x -= side * .037;
      else continue;
    } else if(model==='timecar'){
      // Keep the painted skin and outside wheel arches untouched.
      // Recess inner suspension surfaces with a gradual transition to their
      // adjoining edges. Retain a nonzero width between neighboring points.
      if(Math.abs(x-.649)<.003 && Math.abs(p.z+1.043)<.003 && Math.abs(p.y+.400)<.006) {
        p.x-=side*.023;
      }
      const innerX=Math.abs(p.x), front=p.z>0;
      const dz=Math.abs(p.z-(front?1.2727:-1.1613));
      const limit=front?.42:.52;
      const blend=Math.max(0,Math.min(1,((front?.735:.72)-innerX)/.025,
        ((front?.47:.36)-dz)/.09,((front?.02:-.10)-p.y)/.09));
      if(innerX<=limit || blend<=0) {
        if (Math.abs(p.x)===x) continue;
      } else p.x-=side*(innerX-limit)*blend*.85;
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
