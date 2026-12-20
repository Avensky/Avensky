// Held full-width terrain ownership review. This is a counterfactual cell
// partition of serialized terrain; it never edits the saved world. Areas are
// projected face-pair areas, not a union of stacked terrain surfaces.
import {terrainFaces} from './landSurvey.ts';
import {validateTerrain} from '../document/terrainGrid.ts';
import {verticalScreen} from './sweetwaterVerticalSupport.mjs';

const EPS=1e-8,cellSize=32;
const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
const area=p=>p.length<3?0:Math.abs(p.slice(1,-1).reduce((s,a,i)=>s+cross(p[0],a,p[i+2]),0))/2;
const bounds=p=>[Math.min(...p.map(v=>v[0])),Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[0])),Math.max(...p.map(v=>v[1]))];
const within=(a,b)=>a[0]<b[2]&&a[1]<b[3]&&b[0]<a[2]&&b[1]<a[3];
const bridge=k=>['bridge','open-reservation','bridge-reservation'].includes(k);
const planar=(p,values)=>{
 const [a,b,c]=p,d=cross(a,b,c);
 return q=>{
   const v=cross(a,q,c)/d,w=cross(a,b,q)/d;
   return values[0]+v*(values[1]-values[0])+w*(values[2]-values[0]);
 };
};
// Clip an arbitrary convex polygon by an affine half-plane. Intersections
// lie on the same serialized physical triangles; no height or XY raster.
function clip(poly,fn){
 if(!poly.length)return [];
 let a=poly.at(-1),da=fn(a);const out=[];
 for(const b of poly){
   const db=fn(b);
   if((da>=0)!==(db>=0)){
     const t=da/(da-db);
     out.push(a.map((x,i)=>x+(b[i]-x)*t));
   }
   if(db>=0)out.push(b);
   a=b;da=db;
 }
 return out;
}
function intersect(a,b){
 const sign=Math.sign(cross(...b));
 for(let i=0;i<b.length&&a.length;i++)a=clip(a,p=>sign*cross(b[i],b[(i+1)%b.length],p));
 return a;
}
function faces(object){
 let n=0;const result=[];
 for(const tri of terrainFaces([object])){
   const id=n++,poly=tri.map(p=>[p[0],p[2]]);
   if(area(poly)<EPS)continue;
   result.push({id:object.id,triangle:id,cell:Math.floor(id/2),poly,box:bounds(poly),height:planar(poly,tri.map(p=>p[1]))});
 }
 return result;
}
function spatial(entries){
 const map=new Map(),key=(x,z)=>x+','+z;
 function visit(b,fn){
   for(let x=Math.floor(b[0]/cellSize);x<=Math.floor(b[2]/cellSize);x++)
     for(let z=Math.floor(b[1]/cellSize);z<=Math.floor(b[3]/cellSize);z++)fn(key(x,z));
 }
 for(const f of entries)visit(f.box,k=>{if(!map.has(k))map.set(k,[]);map.get(k).push(f);});
 return box=>{const seen=new Set();visit(box,k=>{for(const f of map.get(k)??[])if(within(box,f.box))seen.add(f);});return seen;};
}

// A packed triangle may cross a structural station boundary. Interpolate
// source station in that same triangle and split its footprint exactly there.
function reservations(road){
 const stations=road.packed.map(r=>r[5]),parts=[];
 if(road.object.terrain.columns!==2||stations.length*2!==road.object.terrain.points.length)throw Error('Expected physical paired road sections '+road.id);
 if(road.spans[0].from!==stations[0]||road.spans.at(-1).to!==stations.at(-1))throw Error('Unbounded road reservations '+road.id);
 for(const f of faces(road.object)){
   const i=f.cell,a=stations[i],b=stations[i+1];
   const station=planar(f.poly,f.triangle%2?[a,b,b]:[a,b,a]);
   for(const span of road.spans){
     if(span.to<=a||span.from>=b)continue;
     const poly=clip(clip(f.poly,p=>station(p)-span.from),p=>span.to-station(p));
     if(area(poly)>EPS)parts.push({...f,poly,box:bounds(poly),kind:span.kind,span:[span.from,span.to]});
   }
 }
 return parts;
}
const tag=f=>f.id+':'+f.cell;
const zero=()=>({overlapArea:0,bleedArea:0,bridgeObstructionArea:0,groundProximityArea:0,maxGroundAboveDeck:null,minDeckGroundGap:null,pairs:0});
function accumulate(target,values){
 for(const k of ['overlapArea','bleedArea','bridgeObstructionArea','groundProximityArea','pairs'])target[k]+=values[k];
 if(values.maxGroundAboveDeck!==null)target.maxGroundAboveDeck=Math.max(target.maxGroundAboveDeck??-Infinity,values.maxGroundAboveDeck);
 if(values.minDeckGroundGap!==null)target.minDeckGroundGap=Math.min(target.minDeckGroundGap??Infinity,values.minDeckGroundGap);
}

// Remove only entire named legacy grid cells for this isolated trial. Preserve
// the original transform, vertices, winding, diagonal, surface and all other
// cells. A strip boundary duplicates the original vertex row, never refits it.
export function partitionLegacyCells(object,dropped){
 const {columns,points}=object.terrain,rows=points.length/columns,wide=columns-1;
 for(const i of dropped)if(!Number.isInteger(i)||i<0||i>=(rows-1)*wide)throw Error('Invalid cell '+i+' '+object.id);
 if(!dropped.size)return [object];
 const output=[],rectangles=[],active=new Map();
 for(let row=0;row<rows-1;row++){
   const next=new Map();
   for(let col=0;col<wide;){
     if(dropped.has(row*wide+col)){col++;continue;}
     const start=col;while(col<wide&&!dropped.has(row*wide+col))col++;
     const end=col,key=start+':'+end;
     const rect=active.get(key)??{first:row,last:row,start,end};
     rect.last=row;next.set(key,rect);
   }
   for(const [key,rect] of active)if(!next.has(key))rectangles.push(rect);
   active.clear();for(const [key,rect] of next)active.set(key,rect);
 }
 rectangles.push(...active.values());
 for(const {first,last,start,end} of rectangles.sort((a,b)=>a.first-b.first||a.start-b.start)){
   const grid={...object.terrain,columns:end-start+1,points:Array.from({length:last-first+2},(_,i)=>
     points.slice((first+i)*columns+start,(first+i)*columns+end+1)).flat()};
   const patch={...object,id:object.id+'-held-cell-'+first+'-'+last+'-'+start+'-'+end,terrain:grid};
   validateTerrain(grid);output.push(patch);
 }
 const remain=output.reduce((s,o)=>s+validateTerrain(o.terrain),0);
 if(remain+2*dropped.size!==validateTerrain(object.terrain))throw Error('Cell partition lost geometry '+object.id);
 return output;
}

// Discrete removal is purposely conservative. Protect every nonbridge road
// footprint (including retained regional contacts), both trails and rail.
// Only named legacy grade patches may be partitioned; never regional land,
// unknown parcels, or new candidate river/bank/bench. No removal authorization.
export function auditSweetwaterEarthwork(roads,groundObjects,protectedObjects=[],screen=verticalScreen,{trial=true}={}){
 const roadParts=roads.flatMap(reservations),ground=groundObjects.flatMap(faces),lookup=spatial(ground);
 const protectedParts=[...roadParts.filter(r=>!bridge(r.kind)),...protectedObjects.flatMap(faces)],protector=spatial(protectedParts);
 const pairs=[],byRoad=new Map(),byOwner=new Map(),cells=new Map(),summary=zero();
 for(const road of roadParts){
   for(const land of lookup(road.box)){
     const poly=intersect(road.poly,land.poly),overlapArea=area(poly);
     if(overlapArea<=EPS)continue;
     const above=p=>land.height(p)-road.height(p),max=Math.max(...poly.map(above)),
       bleedArea=max>screen.bleed+EPS?area(clip(poly,p=>above(p)-screen.bleed)):0,
       bridgeObstructionArea=bridge(road.kind)&&max+screen.soffit>EPS?area(clip(poly,p=>above(p)+screen.soffit)):0,
       groundProximityArea=bridge(road.kind)?0:area(clip(clip(poly,p=>above(p)+screen.groundGap),p=>screen.bleed-above(p)));
     const values={overlapArea,bleedArea,bridgeObstructionArea,groundProximityArea,maxGroundAboveDeck:max,minDeckGroundGap:-max,pairs:1};
     accumulate(summary,values);
     const roadKey=road.id+'|'+road.kind,ownerKey=land.id;
     if(!byRoad.has(roadKey))byRoad.set(roadKey,{roadId:road.id,kind:road.kind,...zero()});
     if(!byOwner.has(ownerKey))byOwner.set(ownerKey,{owner:ownerKey,...zero()});
     accumulate(byRoad.get(roadKey),values);accumulate(byOwner.get(ownerKey),values);
     if(bleedArea>EPS||bridgeObstructionArea>EPS){
       pairs.push({roadId:road.id,roadTriangle:road.triangle,kind:road.kind,span:road.span,groundId:land.id,groundTriangle:land.triangle,cell:land.cell,...values});
     }
     if(bridgeObstructionArea>EPS){
       if(!cells.has(tag(land)))cells.set(tag(land),{owner:land.id,cell:land.cell,bridgeRoads:new Set(),obstructionArea:0,protectors:new Set(),footprintArea:0,footprintTriangles:[]});
       const c=cells.get(tag(land));c.bridgeRoads.add(road.id);c.obstructionArea+=bridgeObstructionArea;
     }
   }
 }
 // Guard the entire affected cell, not merely the obstructing polygon.
 for(const land of ground){
   const c=cells.get(tag(land));if(!c)continue;c.footprintArea+=area(land.poly);c.footprintTriangles.push(land.poly);
   for(const p of protector(land.box))if(area(intersect(p.poly,land.poly))>EPS)c.protectors.add(p.id);
 }
 const drop=new Map(),receipts=[];
 for(const c of cells.values()){
   const eligible=trial&&/^south-bay-grade-/.test(c.owner)&&!c.protectors.size;
   if(eligible){if(!drop.has(c.owner))drop.set(c.owner,new Set());drop.get(c.owner).add(c.cell);}
   receipts.push({...c,bridgeRoads:[...c.bridgeRoads].sort(),protectors:[...c.protectors].sort(),eligible});
 }
 const partition=groundObjects.flatMap(o=>drop.has(o.id)?partitionLegacyCells(o,drop.get(o.id)):[o]);
 const counts=objects=>objects.reduce((s,o)=>s+validateTerrain(o.terrain),0);
 const result={activation:false,structurallyVerified:false,runtimeVerified:false,
   semantics:'Projected physical triangle-pair areas; overlapping terrain layers may double count. No terrain union or structural load-path certification.',
   summary,byRoad:[...byRoad.values()],byOwner:[...byOwner.values()],pairs,cells:receipts,
   trial:{applied:false,objectsBefore:groundObjects.length,objectsAfter:partition.length,trianglesBefore:counts(groundObjects),trianglesAfter:counts(partition),
     removedCells:[...drop].map(([owner,indices])=>({owner,cells:[...indices].sort((a,b)=>a-b)})),removedFootprintArea:receipts.filter(c=>c.eligible).reduce((s,c)=>s+c.footprintArea,0)}};
 return {result,partition};
}
