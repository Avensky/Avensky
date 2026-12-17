// Compile one isolated, native World Builder test layout. No writes to maps,
// user saves, ownership records or installed world catalogs.
import {terrainPatch} from '../document/terrainGrid.ts';
import {parseLayoutText} from '../document/layoutDocument.ts';
import {bypassFaces} from './strandDistrict.mjs';

export function strandPathLayout(data){
  if(data.activation!=='inactive'||!data.link||data.frame?.horizontalScale!==.125)
    throw Error('Expected an inactive Silver Strand district');
  const {road,link}=data,objects=[];
  const push=(name,rows,color,mode='drive')=>{
    for(let i=0;i<rows.length-1;i+=80){
      const patch=terrainPatch('strand-path-'+objects.length,name,rows.slice(i,i+81),color,
        mode==='lining'?'tunnel-lining':'terrain-grid',mode==='bank'?'sand':'firm');
      if(mode==='drive')patch.terrain.traffic='two-way';
      if(mode==='trim')patch.solid=false;
      objects.push(patch);
    }
  };
  const at=(i,offset,y=0)=>{
    const a=road[Math.max(0,i-1)],b=road[Math.min(road.length-1,i+1)];
    const dx=b[0]-a[0],dz=b[2]-a[2],s=offset/Math.hypot(dx,dz);
    return [road[i][0]+s*dz,road[i][1]+y,road[i][2]-s*dx];
  };
  const ribbon=(l,r,y=0)=>road.map((_,i)=>[at(i,l,y),at(i,r,y)]);
  push('Silver Strand · highway',ribbon(-9.5,9.5),'#455359');
  push('Silver Strand · bike path',ribbon(11.1,14.1),'#467568','cycle');
  const index=link.index;
  // Keep the highway, buffer and path on one uninterrupted riding plane.
  const median=ribbon(9.5,11.1);
  push('Path buffer',median.slice(0,index-1),'#b5ac7a','bank');
  push('Bicycle crossing',median.slice(index-2,index+3),'#455359','cycle');
  push('Path buffer',median.slice(index+2),'#b5ac7a','bank');
  for(const offset of [-7.1,-.4,.4,7.1]){
    push('Shoulder or median',ribbon(offset-.065,offset+.065,.024),
      Math.abs(offset)<1?'#ffc54a':'#eff2e8','trim');
  }
  for(const offset of [-3.75,3.75,12.6]){
    const stripe=ribbon(offset-.062,offset+.062,.025);
    for(let j=0;j<stripe.length-1;j+=3)push('Dashed lane line',stripe.slice(j,j+2),'#eff2e8','trim');
  }

  const faces=bypassFaces(link);
  // Retain the same cross sections and diagonal as the district collider.
  // The second triangle contains the next row's first and last points.
  function quads(keys,name,color,mode){
    let rows=[];
    const flush=()=>{if(rows.length)push(name,rows,color,mode);rows=[]};
    for(const a of keys){
      const first=[a.slice(0,3),a.slice(3,6)],last=[a.slice(6,9),a.slice(15,18)];
      if(rows.length&&rows.at(-1).flat().some((x,k)=>x!==a[k]))flush();
      if(!rows.length)rows.push(first);
      rows.push(last);
    }
    flush();
  }
  const packets=arr=>Array.from({length:arr.length/18},(_,i)=>arr.slice(i*18,i*18+18));
  const floor=packets(faces.road),walls=packets(faces.wall);
  quads(floor,'Bay Link · two-way tunnel','#344657','drive');
  for(const side of [0,1]){
    quads(walls.filter((_,k)=>k%2===side),'Bay Link · wall','#6f8c9f','lining');
    quads(packets(faces.tile).filter((_,k)=>k%2===side),'Bay Link · guide band','#18bbb1','trim');
    quads(packets(faces.white).filter((_,k)=>k%2===side),'Tunnel edge','#ccdde5','trim');
  }
  quads(packets(faces.roof),'Bay Link · ceiling','#25384a','lining');
  quads(packets(faces.yellow),'Tunnel center','#ffc54a','trim');
  quads(packets(faces.light),'Tunnel lamp','#fff0c3','trim');
  const first=[floor[0].slice(0,3),floor[0].slice(3,6)];
  // The short access apron follows the bike path's curved outer edge.
  // Two-centimeter seam overlap prevents float32 cracks between sector-local origins.
  const tangent=first[0].map((v,k)=>(floor[0][k+6]-v)/link.station[1]);
  const apron=Array.from({length:5},(_,k)=>[at(index-2+k,14.08),
    first[1].map((x,axis)=>x+(first[0][axis]-x)*k/4+.02*tangent[axis])]);
  push('Imperial Beach · apron',apron,'#455359','cycle');
  const [cx,cz,width,depth,slope,middle]=link.landing;
  const landing=(x,z)=>[x,link.height.at(-1)+(x-cx)*slope,z];
  push('Horton · landing',[cz-depth,cz+.02].map(z=>[landing(middle-width/2,z),landing(middle+width/2,z)]),'#455359','cycle');

  const start=link.sprint?link.station.findIndex(s=>s>=link.sprint[0]-8):5;
  const spawns=['red','blue'].map((team,j)=>{
    const packet=floor[start],a=packet.slice(0,3),b=packet.slice(3,6),c=packet.slice(6,9);
    return {id:'spawn-'+team+'-strand',team,position:a.map((x,k)=>x+(b[k]-x)*(.25+.5*j)),
      yaw:Math.atan2(c[0]-a[0],c[2]-a[2])*180/Math.PI};
  });
  return parseLayoutText(JSON.stringify({format:'avenlab-world-layout',version:1,
    map_id:'binational_practice',title:'Silver Strand · isolated quarter mile',base:'replace',
    ground:false,repeat:false,objects,spawns}),'binational_practice');
}
