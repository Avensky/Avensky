import { footprint, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { placePiece } from "./waterfrontCivics.ts";
import { coastalTerrain } from "./coastalTerrain.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";

type Survey = ReturnType<typeof landSurvey>;
const clamp = (n:number) => Math.max(0,Math.min(1,n));
const smooth = (n:number) => {const t=clamp(n);return t*t*(3-2*t);};

// Continue the actual northern park boundary, including every terrain vertex
// on its seam. The green headland extends beyond the square on three sides,
// slopes down to the bay, and carries the old eastern ridge into the distance.
export function ridgeLand(objects: LayoutObject[], floor: Survey, west: number, east: number, front: number, back:number, top:number) {
  const park = objects.filter(o=>o.terrain && /^geo-garden--1(?:-|$)/.test(o.id));
  const outline = park.flatMap(footprint);
  if (!outline.length) throw Error("Library Square needs the northern waterfront park to continue its shoreline.");
  const seam = Math.min(...outline.map(p=>p[1]));
  if (Math.abs(seam-front)>10) throw Error("The edited park boundary no longer meets the Library Square terrace.");
  const edge = [...new Set(outline.filter(p=>Math.abs(p[1]-seam)<.01).map(p=>Math.round(p[0]*1e5)/1e5))].sort((a,b)=>a-b);
  const shore=edge[0], inland=edge.at(-1)!;
  const water=objects.find(o=>o.id==="geo-bay--1" && o.piece==="coastal-water-visual");
  if (!water || edge.length<2) throw Error("Library Square needs both the waterfront park and its bay.");
  const waterY=water.position[1]+water.size[1];
  const columns = [shore-16,shore-5,shore];
  for (const right of edge.slice(1)) {
    const left=columns.at(-1)!, count=Math.ceil((right-left)/15);
    for (let i=1;i<=count;i++) columns.push(left+(right-left)*i/count);
  }
  const depth=380;
  function vertex(x:number,d:number):V3 {
    const z=seam-d, u=clamp((x-shore)/(inland-shore));
    const coastline=32*Math.sin(d/102)+21*Math.sin(d/158);
    const px=x-coastline*(1-u)**2;
    if (x<shore) return [px,x<shore-10?waterY-2.4:waterY-.18,z];
    // Move a hair into the surveyed park so rounding its normalized mesh
    // vertices cannot send an edge lookup into the neighboring empty cell.
    const land=floor(Math.max(shore+.001,Math.min(inland-.001,x)),seam+.002);
    if (land===undefined) throw Error("A gap in the northern park prevents a continuous Library Square shoreline.");
    const hills=8*Math.sin(px*.018+d*.021)+5*Math.cos(px*.027-d*.014);
    let y=land+smooth(d/115)*hills;
    const bank=smooth((x-shore)/22);
    y=waterY+1.2+(y-waterY-1.2)*(1-smooth(d/43)*(1-bank));
    // Terrace into the rise behind the square. The outer 48 m rolls back
    // onto the surrounding terrain while the road stays above the fill.
    const outside=Math.hypot(Math.max(0,west-10-px,px-east-10),Math.max(0,back-10-z,z-front-10));
    y+=(top-.8-y)*(1-smooth(outside/48))*smooth(d/28);
    if (x===shore) y=Math.min(y,land+(waterY+1.2-land)*smooth(d/43));
    return [px,y,z];
  }
  const rows=Array.from({length:39},(_,i)=>columns.map(x=>vertex(x,depth*(38-i)/38)));
  const land:LayoutObject[]=[];
  for (let first=0;first<columns.length-1;) {
    let last=first+1;
    while (last+1<columns.length && columns[last+1]-columns[first]<430 && last-first<60) last++;
    land.push(terrainPatch("west-ridge-headland-"+first,"West Ridge coastal park",rows.map(row=>row.slice(first,last+1)),
      "#718752","terrain-grid","grass"));
    first=last;
  }
  const addedFloor=landSurvey(land);
  for (let i=0;i<36;i++) {
    const x=west-3+(east-west+108)*((i*17)%37)/37;
    const z=back-22-i*79%189, height=addedFloor(x,z);
    if (height===undefined || height<waterY+2) continue;
    const species=["stage-tree-spruce-2","stage-tree-pine-2","stage-tree-birch-1","stage-tree-maple-2"];
    const item=placePiece("west-ridge-park-tree-"+i,species[i%species.length],
      [x,height-.12,z],i*79%360,.54+(i%4)*.07);
    item.solid=false;
    item.name="West Ridge park "+["spruce","pine","birch","maple"][i%species.length];
    land.push(item);
  }
  const [waterX,,]=water.position;
  const bay=colliderBox("west-ridge-bay","coastal-water-visual",[waterX+32,water.position[1],seam-depth/2],
    [water.size[0]+64,water.size[1],depth],water.color,0,false);
  bay.name="West Ridge bay";
  land.push(bay);
  coastalTerrain(land);
  return land;
}
