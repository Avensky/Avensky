// Node 24. The two verified ZIPs contain baked, indexed triangle meshes in
// metres. Do not assume an arbitrary glTF uses this coordinate convention.
import { openAsBlob } from "node:fs";
import { parcelFiles } from "../frontend/src/worldBuilder/scene/parcelPack.ts";
import { parcelBlocks, parcelDefault, parcelIndex, sites } from "../frontend/src/worldBuilder/generation/cityParcels.ts";
import { arcadeAngle, arcadeX } from "../frontend/src/worldBuilder/generation/exchangeAlignment.ts";

if(!process.argv[2])throw Error("Pass the path to Exchange-Streets.zip or Exchange-Parcels.zip");
const files=await parcelFiles(await openAsBlob(process.argv[2]));
const blocks=parcelBlocks({...parcelDefault,diagonal:true,split:!!files[5]});
const radians=arcadeAngle*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
const survey=[];
for(const o of blocks.flatMap(b=>b.buildings)){
  const i=parcelIndex(o.piece);
  if(i===undefined)continue;
  const data=await files[i].arrayBuffer();
  const size=new DataView(data).getUint32(12,true);
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,size)));
  function values(id){
    const a=doc.accessors[id],view=doc.bufferViews[a.bufferView];
    const ArrayType={5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[a.componentType];
    return new ArrayType(data,28+size+(view.byteOffset??0)+(a.byteOffset??0),a.count*(a.type==="VEC3"?3:1));
  }
  const [x,,z]=o.position,offset=(x-arcadeX(z))*c;
  let setback=Infinity,triangles=0;
  const areas=new Float64Array(90);
  for(const mesh of doc.meshes)for(const p of mesh.primitives){
    const v=values(p.attributes.POSITION),ix=values(p.indices);
    // Signed projections include roof lips, paving, repairs and trim.
    for(let k=0;k<v.length;k+=3)
      setback=Math.min(setback,Math.sign(offset)*(offset+c*v[k]+s*v[k+2])-6);
    triangles+=ix.length/3;
    if(mesh!==doc.meshes[0])continue;
    for(let k=0;k<ix.length;k+=3){
      const a=ix[k]*3,b=ix[k+1]*3,d=ix[k+2]*3;
      if(Math.max(v[a+1],v[b+1],v[d+1])<2)continue;
      const ux=v[b]-v[a],uy=v[b+1]-v[a+1],uz=v[b+2]-v[a+2];
      const vx=v[d]-v[a],vy=v[d+1]-v[a+1],vz=v[d+2]-v[a+2];
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      const area=Math.hypot(nx,ny,nz)/2;
      if(area<.03 || Math.abs(ny)>.05*area)continue;
      // Perpendicular faces vote for the same local street grid.
      const angle=(Math.round(Math.atan2(nz,nx)*180/Math.PI)+180)%90;
      areas[angle]+=area;
    }
  }
  const angle=areas.indexOf(Math.max(...areas));
  survey.push({unit:sites[i].name,triangles,dominantGridDegrees:angle>45?angle-90:angle,
    arcadeGridAreaM2:Math.round(areas[arcadeAngle]),setbackM:+setback.toFixed(2)});
  if(setback<3)process.exitCode=1;
}
console.table(survey);
