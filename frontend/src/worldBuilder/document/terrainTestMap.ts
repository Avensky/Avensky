import { terrainPatch, validateTerrain } from "./terrainGrid.ts";
import { terrainReviewMesh, type TerrainReview } from "./terrainReview.ts";
import type { LayoutObject, V3, WorldLayout } from "./layoutDocument.ts";
import type { MapDocument } from "./mapDocument.ts";

export const TERRAIN_TEST_TITLE = "Silver Strand — 1:1 land-only test";
export const TEST_LAYOUT_ID = "silver-strand-1to1-pilot";
function invariant(value: unknown, message: string): asserts value {
  if (!value) throw Error(message);
}
/** Clean test replacement under the existing map ID. This is an explicit
 * land-only temporary test datum, not a sea-level or shared-world migration. */
export function buildTerrainTestMap(review: TerrainReview) {
  const h=review.metadata;
  invariant(h.mapId==="binational_practice"&&h.horizontalScale===1&&h.verticalScale===1&&h.metresPerUnit===1&&h.gameZeroNavd88===null,
    "Expected measured 1:1 terrain with unresolved coastal datum.");
  const mesh=terrainReviewMesh(review);
  const heights=new Float64Array(201*201);heights.fill(NaN);
  const baseY=review.elevationRange[0];
  for(let i=0;i<mesh.positions.length;i+=3){
    const c=Math.round((mesh.positions[i]+50)*2),r=Math.round((mesh.positions[i+2]+50)*2);
    invariant(r>=0&&r<=200&&c>=0&&c<=200&&Number.isFinite(mesh.positions[i+1]),"Invalid measured source vertex.");
    heights[r*201+c]=mesh.positions[i+1]+baseY;
  }
  invariant(heights.every(Number.isFinite),"Missing measured source point.");
  const zero=Math.floor(baseY)-1; // local test origin only; water deliberately absent
  const at=(r:number,c:number)=>heights[r*201+c];
  let maxError=0,sumSquares=0;
  for(let r=0;r<=200;r++)for(let c=0;c<=200;c++){
    const j=Math.min(99,Math.floor(r/2)),i=Math.min(99,Math.floor(c/2)),v=r/2-j,u=c/2-i;
    const a=at(j*2,i*2),b=at(j*2,i*2+2),g=at(j*2+2,i*2),d=at(j*2+2,i*2+2);
    const q=u+v<=1?(1-u-v)*a+u*b+v*g:(u+v-1)*d+(1-v)*b+(1-u)*g;
    const err=Math.abs(q-at(r,c));maxError=Math.max(maxError,err);sumSquares+=err*err;
  }
  invariant(maxError<=.1,"The 1 m native shape-budget resampling exceeds the 0.10 m test tolerance.");
  const x=h.west-h.originEN[0],z=h.originEN[1]-h.north;
  const height=(r:number,c:number)=>at(r*2,c*2)-zero;
  const objects:LayoutObject[]=[];
  for(let row=0;row<100;row+=50)for(let col=0;col<100;col+=50){
    const rows:V3[][]=Array.from({length:51},(_,r)=>Array.from({length:51},(_,c)=>[
      x+col+c,height(row+r,col+c),z+row+r]));
    const tile=terrainPatch(`${TEST_LAYOUT_ID}-terrain-${row}-${col}`,"Measured 1 m test terrain",rows,"#b7a982");
    tile.locked=true;
    // Retain exact source lattice and shared heights in double precision.
    tile.terrain!.points=rows.flat().map(p=>p.map((v,i)=>Number(((v-tile.position[i])/tile.size[i]).toFixed(9))) as V3);
    invariant(validateTerrain(tile.terrain)===5000,"Invalid native terrain grid.");
    objects.push(tile);
  }
  // The collar is measured, not exported. Mark and protect the temporary
  // 100 m test boundary; never generate flat filler or a water plane.
  const top=review.elevationRange[1]-zero+2, bottom=0;
  function boundary(id:string,cx:number,cz:number,w:number,d:number):LayoutObject{
    return {id:`${TEST_LAYOUT_ID}-edge-${id}`,name:"Temporary test perimeter",piece:"wall",
      position:[cx,bottom,cz],size:[w,top-bottom,d],yaw:0,color:"#c9a04f",locked:true,solid:true,
      parts:[{shape:"box",position:[0,.5,0],size:[1,1,1],solid:true}]};
  }
  objects.push(boundary("north",x+50,z+.25,100,.5),boundary("south",x+50,z+99.75,100,.5),
    boundary("west",x+.25,z+50,.5,99),boundary("east",x+99.75,z+50,.5,99));
  // Select two measured near-flat interior points, separated by >= 16 m.
  // Check the entire 8 x 8 m spawn neighborhood, not just its center height.
  const candidates:{r:number;c:number;score:number}[]=[];
  for(let r=20;r<=80;r++)for(let c=20;c<=80;c++){
    let lo=Infinity,hi=-Infinity,slope=0;
    for(let j=r-4;j<=r+4;j++)for(let i=c-4;i<=c+4;i++){
      const y=height(j,i);lo=Math.min(lo,y);hi=Math.max(hi,y);
      if(i<c+4)slope=Math.max(slope,Math.abs(y-height(j,i+1)));
      if(j<r+4)slope=Math.max(slope,Math.abs(y-height(j+1,i)));
    }
    if(slope<=.125&&hi-lo<=.45)candidates.push({r,c,score:hi-lo+slope});
  }
  candidates.sort((a,b)=>a.score-b.score || a.r-b.r || a.c-b.c);
  const red=candidates[0],blue=candidates.find(t=>red&&Math.hypot(t.r-red.r,t.c-red.c)>=16);
  invariant(red&&blue,"No suitable measured, separated native test spawns.");
  const spawns=[{id:"spawn-silver-strand-red",team:"red" as const,position:[x+red.c,height(red.r,red.c),z+red.r] as V3,yaw:0},
    {id:"spawn-silver-strand-blue",team:"blue" as const,position:[x+blue.c,height(blue.r,blue.c),z+blue.r] as V3,yaw:180}];
  const layout:WorldLayout={format:"avenlab-world-layout",version:1,map_id:"binational_practice",title:TERRAIN_TEST_TITLE,base:"replace",repeat:false,ground:false,
    objects,spawns,groups:[{id:"silver-strand",name:"Silver Strand terrain pilot",kind:"district",parentId:null,objectIds:objects.map(o=>o.id),
      bounds:{min:[x,bottom,z],max:[x+100,top,z+100]}}]};
  const cell:[number,number]=[2*Math.max(100,Math.abs(x)+16,Math.abs(x+100)+16),2*Math.max(100,Math.abs(z)+16,Math.abs(z+100)+16)];
  invariant(cell.every(n=>n<=32000),"Test is outside the native single-tile envelope.");
  const map:MapDocument={schema_version:2,map_id:layout.map_id,sky:"foggy_day",coordinate_system:{units:"meters",up_axis:"y",forward_axis:"+z"},
    cell,surface:{road_y:0},layout:{kind:"fixed_grid",origin:[0,0],size:[1,1]},visuals:[],roads:[],buildings:[],authored_layout:layout,
    team_spawns:Object.fromEntries(spawns.map(p=>[p.team,[{chunk:[0,0],local:[p.position[0],p.position[2]],surface_y:p.position[1],yaw:p.yaw*Math.PI/180}]])),
    metadata:{name:TERRAIN_TEST_TITLE,description:"Temporary dry measured terrain test; no water, no legacy roads or scenery.",
      terrain_test:{horizontalScale:1,verticalScale:1,sourceCrs:"EPSG:6340",sourceDatum:"NAVD88",
        geodeticOrigin:[...h.origin],projectedOrigin:[...h.originEN],bounds:[h.west,h.north-100,h.west+100,h.north],
        gameZeroNavd88:zero,waterRegistered:false,spacingMetres:1,maxSourceErrorM:maxError}}};
  invariant(new TextEncoder().encode(JSON.stringify(map)).byteLength<1024*1024-512,"Terrain test exceeds live editor byte budget.");
  return {map,layout,stats:{sourceErrorMaxM:maxError,sourceErrorRmseM:Math.sqrt(sumSquares/heights.length),testZeroNavd88:zero,triangles:20000,
    shapeCount:20004,spawns,cell,requestDocumentBytes:new TextEncoder().encode(JSON.stringify(map)).byteLength}};
}
