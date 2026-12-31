import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch, type TerrainGrid } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";

// Two mouths on the east edge of Exchange Avenue. The sand, dirt and banks
// share edge samples. No paved slab or invisible base plane under the beach.
export function coastalTrails() {
  const items: LayoutObject[] = [];
  function add(id: string, name: string, rows: V3[][], color: string, surface: TerrainGrid["surface"], trail = false) {
    const item = terrainPatch(id, name, rows, color, "terrain-grid", surface);
    if (trail) item.terrain!.trail = true;
    items.push(item);
  }
  const count = 30, bend = 24, cx = 414, cz = -358;
  const ridge: V3[][] = [], dunes: V3[][] = [], bluff: V3[][] = [], beach: V3[][] = [], basin: V3[][] = [];
  const point = (x:number, h:number, z:number):V3 => [x,h,z];
  for (let i = 0; i <= count; i++) {
    const t = i/count, x = 6 + (cx-6)*t;
    const envelope = Math.sin(Math.PI*t)**2;
    const north = cz-112 + envelope*(23*Math.sin(9*t)+11*Math.cos(14*t));
    const south = cz+112 + envelope*(17*Math.sin(14*t)-10*Math.cos(6*t));
    const top = envelope*(10+2.8*Math.sin(12*t)), sand = envelope*(5+2.5*Math.sin(18*t));
    // With +X travel, rows run south to north for upward-facing triangles.
    ridge.push([4,0,-4].map(d=>point(x,top,north+d)));
    dunes.push([4,0,-4].map(d=>point(x,sand,south+d)));
    // Sink the outer corners below the bay at the same points as the
    // tidal shelf. The last edge belongs to both meshes.
    if (i===count) {
      bluff.push([point(x,0,cz-116),point(x,-.65,cz-127),point(x,-3.8,cz-150)]);
      beach.push([point(x,-3.8,cz+144),point(x,-.65,cz+127+3*Math.sin(7)),point(x,0,cz+116)]);
    } else {
      bluff.push([point(x,top,north-4),point(x,top+envelope*3,(north-512)/2),point(x,-.16,-508)]);
      beach.push([point(x,-.16,-214),point(x,sand+envelope*4,(south-210)/2),point(x,sand,south+4)]);
    }
    // Keep a level apron alongside the building. Farther east the land
    // rises into wind-sculpted ridges between the two drives.
    const rise = Math.min(1,Math.max(0,(x-28)/85));
    basin.push(Array.from({length:7},(_,j)=>{
      const f = j/6;
      const crest = rise*(8+6*Math.sin(16*t+6*f)+4*Math.cos(28*t-4*f))*Math.sin(f*Math.PI);
      return point(i===count && j>0 && j<6 ? x-6 : x,sand+(top-sand)*f+crest,south-4+(north-south+8)*f);
    }));
  }
  add("trail-bluff","Bluff Dirt Trail",ridge,"#986c4c","dirt",true);
  add("trail-dunes","Sand Dunes",dunes,"#d9b171","sand",true);
  add("coast-basin","Windward ridges",basin,"#c4a274","sand");

  const shore: V3[][] = [], foreshore: V3[][] = [], inland: V3[][] = [];
  const seam = [...basin[count]].reverse();
  for (let i=0; i<=bend; i++) {
    const t=i/bend, angle=Math.PI*(t-.5), wave=Math.sin(Math.PI*t)**2;
    const at=(r:number,h:number)=>point(cx+r*Math.cos(angle),h,cz+r*Math.sin(angle));
    const radius=112+wave*5*Math.sin(4*Math.PI*t), h=.7*wave;
    shore.push([-4,0,4].map(d=>at(radius+d,h)));
    foreshore.push([at(radius+4,h),at(radius+15+3*Math.sin(7*t),-.65),at(radius+35-3*Math.sin(angle),-3.8)]);
    // Match the two inner slope samples on each end of the straight grid.
    const u=1+t*4, k=Math.min(4,Math.floor(u)), a=seam[k], b=seam[k+1];
    const edge=point(a[0]+(b[0]-a[0])*(u-k),a[1]+(b[1]-a[1])*(u-k),a[2]+(b[2]-a[2])*(u-k));
    const middle=at(84,edge[1]*2/3+wave*(5+2*Math.sin(14*t)));
    // Follow the inset seam and keep the first and last triangles open.
    middle[0]-=4*(1-wave);
    inland.push([edge,middle,at(radius-4,h)]);
  }
  add("trail-shore","Shoreline Drive",shore,"#c69f69","sand",true);
  add("coast-tide","Tidal shelf",foreshore,"#dfc79b","sand");
  add("coast-spit","Sand spit",inland,"#d5b888","sand");
  // Carry both sides of the spit around the existing district coast.
  // The last four samples also form the first row of each adjacent bank.
  for(const north of [true,false]){
    const x = north ? 376 : 372, z = north ? -508 : -214;
    const edge = (north ? bluff : beach).slice(-4).map(row => row[north ? 2 : 0]);
    const rows = Array.from({length:21},(_,i)=>{
      const v = z + (north ? -492 : 400)*i/20;
      const bay = Math.sin(i*.74)*6+Math.sin(i*1.3)*2;
      const cross = [point(x,-.12,v),point(edge[1][0]+bay*.33,.32+Math.sin(i*.63)*.58,v),
        point(edge[2][0]+bay,-.7+.5*Math.sin(i*.95),v),point(cx,-3.8,v)];
      if(!i) cross.forEach((p,j)=>{ edge[j][0]=p[0]; edge[j][1]=p[1]; });
      return cross;
    });
    add(north?"coast-north":"coast-south",north?"Runway bluff":"City beach",
      north?rows.reverse():rows,north?"#828654":"#d6bc8e",north?"grass":"sand");
  }
  add("coast-bluff","Bluff shoulders",bluff,"#828654","grass");
  add("coast-beach","Beach dunes",beach,"#d6bc8e","sand");
  // Water rectangles meet the existing airfield harbor at the same datum.
  for(const [id,x,z0,z1] of [
    ["coast-inlet",376,-1238,-1000],["coast-channel",376,-1000,-508],
    ["coast-sea",376,-508,-214],["coast-sound",372,-214,186],
  ] as const){
    const sea=colliderBox(id,"coastal-water-visual",[(x+884)/2,-1.59,(z0+z1)/2],[884-x,.04,z1-z0],"#237786",0,false);
    sea.name="Eastern bay";
    items.push(sea);
  }
  return {id:"regional-trails",name:"Shoreline trails",items};
}
