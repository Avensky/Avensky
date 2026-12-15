import { Group } from 'three';
import { strandHomes } from '../generation/strandHomes.mjs';
import { strandParks } from '../generation/strandParks.mjs';
import { strandTrail } from '../generation/strandTrail.mjs';
import { batches, type BayPart } from './sweetwaterGeometry.ts';
import type { LayoutObject } from '../document/layoutDocument.ts';

// Each authored row owns its own decoration. A streamed-out street cannot
// leave floating sidewalks behind, even at a boundary between two tiles.
export function strandScene(objects:readonly LayoutObject[]) {
  const root=new Group();
  const layers:{x:number;z:number;radius:number;draw:ReturnType<typeof batches>}[]=[];
  function add(name:string,x:number,z:number,radius:number,parts:BayPart[]) {
    if(!parts.length)return;
    const group=new Group();
    group.name=name;
    layers.push({x,z,radius,draw:batches(group,parts)});
    root.add(group);
  }
  const lots=new Set<number>(),streets=new Set<number>();
  let park=false,picnic=false,trail:ReturnType<typeof strandTrail>|undefined;
  for(const o of objects) {
    if(!o.id.startsWith('south-bay-coast-'))continue;
    const suffix=o.id.slice('south-bay-coast-'.length);
    if(suffix.startsWith('villa-'))lots.add(Number(suffix.slice(6)));
    if(suffix.startsWith('cays-quay-'))streets.add(Number(suffix.slice(10)));
    if(suffix==='strand-park-0')park=true;
    if(suffix==='strand-picnic-0')picnic=true;
    if(suffix.startsWith('bayshore-') && o.terrain) {
      trail??=strandTrail();
      const start=Number(suffix.slice(9)),end=start+o.terrain.points.length/o.terrain.columns-1;
      add(suffix,o.position[0],o.position[2],Math.hypot(o.size[0],o.size[2])/2,
        trail.filter(p=>p.section>=start && p.section<end));
    }
  }
  if(lots.size || streets.size)add('cays',74,1335,151,strandHomes(lots,streets));
  if(park || picnic) {
    const parts=strandParks();
    const north=(p:BayPart)=>(p.shape==='triangle'?p.points[0]:p.position)[2]<1100;
    if(park)add('cays-park',-39,1292,112,parts.filter(p=>!north(p)));
    if(picnic)add('shore-park',-119,980,66,parts.filter(north));
  }
  return {
    root,
    update(eye:{x:number;y:number;z:number},range:number,fast:boolean) {
      for(const {draw,x,z,radius} of layers) {
        const distance=Math.hypot(eye.x-x,eye.y,eye.z-z)-radius;
        draw.set(distance>range?-1:distance>(fast?185:360)?0:fast||distance>140?1:2);
      }
    },
    dispose(){for(const layer of layers)layer.draw.release()}
  };
}
