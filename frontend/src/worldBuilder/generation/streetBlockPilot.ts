import { emptyLayout, makePieceObject, parseLayout, pieceById, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";
import { authoredSurfaceHeight } from "./authoredSurfaceHeight.ts";

export type BlockOptions = {
  lanes: number; laneWidth: number; bikeWidth: number; buffer: number;
  divider: number; walk: number; spacing: number; planting: boolean;
};

// Concepts only. See docs/world-builder/palm-block.md for the evidence ledger.
export const palmConcept: BlockOptions = {
  lanes: 3, laneWidth: 3.35, bikeWidth: 1.8, buffer: .9144,
  divider: .6096, walk: 3.048, spacing: 15, planting: true
};
export const flatExample = "0,0,0,0\n60,0,0,0\n120,0,0,0";

export function readSections(csv: string, offset: string) {
  if (!offset.trim() || !Number.isFinite(Number(offset))) throw Error("Enter a signed height offset in metres.");
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2 || lines.length > 101) throw Error("Supply 2–101 rows.");
  const rows = lines.map((line,i) => {
    const cells = line.split(",");
    if (cells.length !== 4 || cells.some(v => !v.trim() || !Number.isFinite(Number(v))))
      throw Error("Row " + (i+1) + " needs station, north, crown, south in metres.");
    const [x, ...heights] = cells.map(Number);
    return { x, y: heights.map(v => v + Number(offset)) };
  });
  if (rows[0].x !== 0 || rows.at(-1)!.x < 40 || rows.at(-1)!.x > 400)
    throw Error("Start at zero and end between 40 and 400 m.");
  for (let i=1; i<rows.length; i++) {
    const dx = rows[i].x - rows[i-1].x;
    if (dx < .5) throw Error("Stations must increase by at least 0.5 m.");
    if (rows[i].y.some((y,k) => Math.abs(y-rows[i-1].y[k]) > Math.min(4,dx*.2)))
      throw Error("Check layer, units or grade at row " + (i+1) + ". Subdivide rises over 4 m.");
  }
  return rows;
}

// Mesh part rise is normalized by the parent height, not expressed in metres.
function slopeBox(o: LayoutObject, rise: number) {
  const thickness=o.size[1];
  const height=thickness+Math.abs(rise);
  o.position[1]-=Math.abs(rise)/2;
  o.size[1]=height;
  o.parts[0].size[1]=thickness/height;
  o.parts[0].rise=rise/height;
  return o;
}

export function streetBlock(mapId: string, opt: BlockOptions, csv: string, offset: string) {
  const { lanes, laneWidth, bikeWidth, buffer, divider, walk, spacing } = opt;
  if (!Number.isInteger(lanes) || lanes<1 || lanes>4 ||
      ![laneWidth,bikeWidth,buffer,divider,walk,spacing].every(Number.isFinite) ||
      laneWidth<2.5 || laneWidth>4.5 || bikeWidth<1 || bikeWidth>4 ||
      divider<.2 || buffer<divider || buffer>3 || walk<1 || walk>6 || spacing<8 || spacing>40)
    throw Error("Check section widths, lanes and spacing. Divider must fit its buffer.");
  const rows = readSections(csv, offset);
  const length = rows.at(-1)!.x, half = lanes*laneWidth;
  const curb = half + buffer + bikeWidth, verge = curb + 2.4, edge = verge + walk;
  const objects: LayoutObject[] = [];
  const at = (s: number, z: number) => {
    const i = Math.max(1, rows.findIndex(r => r.x >= s));
    const a = rows[i-1], b = rows[i];
    const t = (s-a.x)/(b.x-a.x);
    const level = (y: number[]) => y[1] + (y[z<0 ? 0 : 2]-y[1])*Math.min(1,Math.abs(z)/half);
    return level(a.y)*(1-t) + level(b.y)*t;
  };
  if (rows.some(r => Math.max(Math.abs(r.y[0]-r.y[1]),Math.abs(r.y[2]-r.y[1])) > half*.12))
    throw Error("Crossfall exceeds the pilot range. Check edges and return classification.");
  function ribbon(id: string, name: string, low: number, high: number, color: string,
                  lift=0, direction=0, paint=false) {
    const points = rows.map(r => [high,low].map(z => [r.x-length/2,at(r.x,z)+lift,z] as V3));
    if (direction<0) points.reverse().forEach(row=>row.reverse());
    const patch = terrainPatch(id,name,points,color,"terrain-grid","firm");
    if (direction) patch.terrain!.traffic = "one-way";
    patch.solid = !paint;
    objects.push(patch);
  }
  for (const side of [-1,1]) {
    const key = side<0 ? "north-" : "south-";
    const strip = (id:string, name:string, a:number, b:number, color:string, lift=0, flow=0, paint=false) =>
      ribbon(key+id,name,side<0?-b:a,side<0?-a:b,color,lift,flow,paint);
    for(let i=0;i<lanes;i++) {
      strip("lane-"+i,side<0?"Westbound":"Eastbound",i*laneWidth,(i+1)*laneWidth,"#464b52",0,side);
      if(i) {
        const z=side*i*laneWidth;
        for(let s=4;s+3<length;s+=10) {
          const dash=colliderBox(key+"stripe-"+i+"-"+s,"lane-paint",
            [s+1.5-length/2,at(s,z)+.012,z],[3,.02,.12],"#f4f1dc",0,false);
          const rise=at(s+3,z)-at(s,z);
          dash.position[1]+=rise/2;
          objects.push(slopeBox(dash,rise));
        }
      }
    }
    strip("yellow","Center line",.06,.17,"#ecbe47",.018,0,true);
    strip("buffer","Bicycle buffer",half,half+buffer,"#9b9d96");
    strip("cycle","Separated bike lane",half+buffer,curb,"#38897c");
    strip("planting","Planting strip",curb,verge,"#739154",.12);
    strip("walk","Sidewalk",verge,edge,"#d4cabb",.12);
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1].x, b=rows[i].x, z=side*(half+buffer/2);
      const separator=colliderBox(key+"separator-"+i,"cycle-separator",
        [(a+b-length)/2,(at(a,z)+at(b,z))/2,z],[b-a,.16,divider],"#d8d5bb");
      objects.push(slopeBox(separator,at(b,z)-at(a,z)));
    }
    const lamp=pieceById("harbor-lamp")!;
    for(let s=12,i=0;s<=length-12;s+=spacing,i++) {
      const x=s-length/2, z=side*(curb+1.2), y=at(s,z)+.12;
      if(i%2===0) {
        const dz=lamp.parts[0].position[2]*lamp.size[2];
        objects.push(makePieceObject(lamp,key+"lamp-"+i,"Street light",[x,y,z-side*dz],side<0?180:0));
      } else if(opt.planting) {
        if (i%4===1) {
          const palm=makePieceObject(pieceById("coastal-feather-palm")!,key+"palm-"+i,"Street palm",[x,y,z],i*31);
          palm.solid=false;
          objects.push(palm);
        } else {
          objects.push(colliderBox(key+"tree-"+i,"street-tree",[x,y,z],[2.3,5.6,2.3],"#52774c",i*31,false));
        }
      }
    }
  }
  // A flat apron would leave a vertical step at a banked first row.
  const apron = rows[0].y.every(y=>y===rows[0].y[1]);
  if (apron) ninthApproach(objects,-length/2,edge,rows[0].y[1]);
  const layout=parseLayout({...emptyLayout(mapId),title:"Palm 9th–10th · local design study",ground:false,objects});
  const pavement=layout.objects.filter(o=>o.terrain?.traffic);
  const report=rows.flatMap(r => [-half,0,half].map((z,k)=>{
    const x=r.x-length/2, expected=r.y[k];
    const actual=authoredSurfaceHeight(pavement,x,z);
    return {station:r.x,x,z,expected,actual,residual:actual===undefined?null:actual-expected};
  }));
  return {layout,report,length,half,edge,curb,apron};
}

// A flat, disconnected approach study. No invented turn permissions or signal timing.
function ninthApproach(objects: LayoutObject[], west: number, edge: number, y: number) {
  const cx=west-10, arm=32, w=3.2;
  function slab(id:string,name:string,x:number,z:number,width:number,depth:number,color:string,paint=false) {
    const o=colliderBox("ninth-"+id,"study-slab",[cx+x,y+(paint ? .012:-.18),z],
      [width,paint ? .02:.18,depth],color,0,!paint);
    o.name=name;
    objects.push(o);
  }
  slab("apron","9th · crossing study",0,0,20,2*edge,"#464b52");
  // Northbound is toward decreasing Z, east of the center pocket.
  for(const side of [-1,1]) {
    const a=side*w, z=edge+arm/2;
    const pair=side>0 ? [edge+arm,edge] : [edge,edge+arm];
    const road=terrainPatch("ninth-through-"+side,"9th · through",pair.map(v=>
      [1,-1].map(sign=>[cx+a+sign*side*w/2,y,v] as V3)),"#464b52","terrain-grid","firm");
    road.terrain!.traffic="one-way";
    objects.push(road);
    slab("cycle-"+side,"9th · cycle",side*(1.5*w+.9),z,1.8,arm,"#38897c");
    slab("walk-"+side,"9th · sidewalk",side*(1.5*w+3.5),z,3.4,arm,"#d4cabb");
    slab("line-"+side,"Turn pocket edge",side*(w/2-.09),z,.12,arm,"#ecbe47",true);
    objects.push(makePieceObject(pieceById("parkway-signal-"+(side>0?"side":"main"))!,
      "ninth-signal-"+side,"9th · signal study",
      [cx+side*6.6,y,side*(edge-1)],side>0?0:90));
  }
  slab("turn","9th · center turn pocket",0,edge+arm/2,w,arm,"#57595b");
  for(let i=-6;i<=6;i++) slab("cross-"+i,"9th · crossing",i,edge-2,.48,3,"#e5e2d8",true);
}

// Small, preclassified pavement clips only. Coordinates are local metres.
// Never fill a missing edge from a different surface or the previous station.
export function sampleRoadReturns(text:string, stations:number[], half:number) {
  if (text.length>2_000_000 || !stations.length || stations.length>101 ||
      !Number.isFinite(half) || half<=0) throw Error("Use a small pavement clip and a valid section.");
  const buckets=new Map<number,number[][]>();
  for (const [i,line] of text.trim().split(/\r?\n/).entries()) {
    const cells=line.split(",");
    if(cells.length!==3 || cells.some(v=>!v.trim() || !Number.isFinite(Number(v))))
      throw Error("Expected station, south offset, source height on line "+(i+1));
    const [x,z,y]=cells.map(Number);
    const key=Math.floor(x);
    if (!buckets.has(key)) buckets.set(key,[]);
    buckets.get(key)!.push([x,z,y]);
  }
  const samples=stations.map(s=>{
    if (!Number.isFinite(s)) throw Error("Invalid station.");
    const k=Math.floor(s);
    const near=[k-1,k,k+1].flatMap(n=>buckets.get(n)??[]);
    return [-half,0,half].map(z=>{
      const hits=near.filter(p=>Math.hypot(p[0]-s,p[1]-z)<=.5);
      const ys=hits.map(p=>p[2]).sort((a,b)=>a-b);
      const n=ys.length;
      if(n<3 || ys[n-1]-ys[0]>.12)
        throw Error("Check coverage or mixed layers at "+s+" m, offset "+z.toFixed(3)+" m ("+n+" hits).");
      return {station:s,z,count:n,spread:ys[n-1]-ys[0],
        median:(ys[Math.floor((n-1)/2)]+ys[Math.floor(n/2)])/2};
    });
  });
  return {samples,csv:samples.map(row=>[row[0].station,...row.map(p=>p.median)].join(",")).join("\n")};
}
