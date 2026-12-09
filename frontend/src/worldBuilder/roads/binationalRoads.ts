import california from './sanDiegoFreeways.json' with { type: 'json' };
import { bajaCorridors, type BajaPoint, type BajaStructure } from './bajaCaliforniaCorridors.ts';
import { roadProfile } from './roadProfiles.ts';
import { colliderBox } from '../generation/excavation.ts';
import { ground, region } from '../generation/binationalGeo.ts';
import { terrainPatch } from '../document/terrainGrid.ts';
import { makePieceObject, type LayoutObject, type V3 } from '../document/layoutDocument.ts';
import { streetProp } from '../props/streetPropCatalog.ts';
import type { LayoutSpawn } from '../document/spawnDocument.ts';

export type BinationalRoadPath = {
  id: string; name: string; points: V3[]; width: number; elevated: boolean; clearanceBelow: number;
};
type Alignment = {id:string; name:string; from:string; to:string; points:BajaPoint[]; lanes:number; profile:string; structure:BajaStructure};
const gap = (a:V3, b:V3) => Math.hypot(a[0]-b[0], a[2]-b[2]);
function mix(a:V3,b:V3,t:number):V3 { return [0,1,2].map(i=>a[i]+(b[i]-a[i])*t) as V3; }
const atGround = (x:number,z:number) => Math.max(1.2,ground(x,z)+.42);
const viaductIds = new Set(bajaCorridors.find(c=>c.id==='tijuana-viaduct')!.sections.map(s=>s.id));

function californiaSections():Alignment[] {
  const five:BajaPoint[]=[];
  for (const source of [...california.routes[5]].reverse()) {
    // The postmile survey breaks at two county stations. Adjacent ends differ by less than 3 real metres.
    const part=source.map(([lon,lat]):BajaPoint=>[lon,lat]);
    if (five.length) {
      const [x,z]=five.at(-1)!;
      if (Math.hypot(part[0][0]-x,part[0][1]-z)>.00004) throw Error('Discontinuous I-5 reference');
      // Pin the slightly more northern survey value used by the downtown access road.
      five[five.length-1]=part[0];
    }
    five.push(...(five.length?part.slice(1):part));
  }
  const end=five.findIndex(p=>p[1]>33),a=five[end-1],b=five[end];
  const north:BajaPoint=[a[0]+(b[0]-a[0])*(33-a[1])/(b[1]-a[1]),33];
  five.splice(end,five.length-end,north);
  const make=(id:string,name:string,from:string,to:string,points:BajaPoint[],lanes:number):Alignment=>({
    id,name,from,to,points,lanes,profile:`section-freeway-${lanes}`,structure:'surface',
  });
  const nodes:[string,number][]=[['i5-san-ysidro',0],['905-junction',five.findIndex(p=>p[0]===-117.07299)],
    ['palm-avenue',five.findIndex(p=>p[0]===-117.0872)],['downtown-i5',five.findIndex(p=>p[0]===-117.14754)],
    ['washington-i5',five.findIndex(p=>p[0]===-117.17995)],['north-i5',five.length-1]];
  const sections=nodes.slice(1).map(([to,k],i)=>make(`i5-${i}`,'I-5 · San Diego',nodes[i][0],to,five.slice(nodes[i][1],k+1),6));
  const east=california.routes[905][0].map(([lon,lat]):BajaPoint=>[lon,lat]);
  sections.push(make('sr905-west','SR 905 · western approach','905-west','905-approach',east.slice(0,4),4),
    make('sr905','SR 905 · Otay Mesa','905-approach','sr905-otay',east.slice(3),4),
    make('i5-905-ramp','I-5 / SR 905 connector','905-junction','905-approach',[five[nodes[1][1]],east[3]],2));
  return sections;
}

function sampleRoute(s:Alignment) {
  const controls=s.points.map(([lon,lat]):V3=>{const {x,z}=region.project(lon,lat);return [x,atGround(x,z),z];});
  const focus=viaductIds.has(s.id), result:V3[]=[controls[0]];
  // Round survey vertices inside the adjacent chords. The first and last geographic point of
  // each section stay pinned for cross-border and cross-district joins.
  function append(point:V3) {
    const prev=result.at(-1)!, distance=gap(point,prev);
    if (distance < .04) return;
    const count=Math.ceil(distance/(focus?18:85));
    for(let i=1;i<=count;i++) {
      const p=mix(prev,point,i/count); p[1]=atGround(p[0],p[2]); result.push(p);
    }
  }
  for(let i=1;i<controls.length-1;i++) {
    const [a,b,c]=controls.slice(i-1,i+2), incoming=gap(a,b), outgoing=gap(b,c);
    const trim=Math.min(17, Math.min(incoming,outgoing)*.23);
    const left=mix(b,a,trim/incoming),right=mix(b,c,trim/outgoing);
    const dx=(b[0]-a[0])/incoming-(c[0]-b[0])/outgoing, dz=(b[2]-a[2])/incoming-(c[2]-b[2])/outgoing;
    if (Math.hypot(dx,dz)*trim<1.3) { append(b); continue; }
    append(left); append(mix(mix(left,b,.5),mix(b,right,.5),.5)); append(right);
  }
  append(controls.at(-1)!);
  const stations=[0]; for(let i=1;i<result.length;i++) stations.push(stations[i-1]+gap(result[i],result[i-1]));
  const length=stations.at(-1)!;
  const landing = 11;
  if(s.from==='chaparral' || s.to==='chaparral') {
    const marker=s.from==='chaparral'?landing:length-landing;
    const i=stations.findIndex(v=>v>=marker);
    if(i>0&&stations[i]-marker>.03&&marker-stations[i-1]>.03) {
      result.splice(i,0,mix(result[i-1],result[i],(marker-stations[i-1])/(stations[i]-stations[i-1])));
      stations.splice(i,0,marker);
    }
  }
  // Authored deck elevations are in game metres. Road grades use the same endpoint height on every
  // arm. Surface connectors ramp back to the sampled DEM. The tunnel spans two lowered portal sills.
  const special:Record<string,number>={ 'matadero-east':27,'soler-west':27,'soler-east':22,
    internacional:21,chaparral:16.65,zapata:42 };
  const first=special[s.from]??result[0][1],last=special[s.to]??result.at(-1)![1];
  for(let i=0;i<result.length;i++) {
    const d=stations[i], t=d/length,p=result[i];
    if(focus) {
      p[1]=first+(last-first)*t + (s.structure==='bridge'?2.5*Math.sin(Math.PI*t)**2:0);
    } else {
      const left=Math.max(0,1-d/100),right=Math.max(0,1-(length-d)/100);
      p[1]+=(first-atGround(result[0][0],result[0][2]))*left+(last-atGround(result.at(-1)![0],result.at(-1)![2]))*right;
    }
  }
  result[0][1]=first; result.at(-1)![1]=last;
  if(s.from==='chaparral' || s.to==='chaparral') {
    // Four approaches meet here. Hold a full half-width of pavement at one height, including
    // the outside corners. Remap the adjoining grades to meet that landing from either side.
    const entry=s.from==='chaparral'?landing:0, exit=s.to==='chaparral'?landing:0;
    const heights=result.map(p=>p[1]);
    for(let i=0;i<result.length;i++) {
      const t=Math.max(0,Math.min(1,(stations[i]-entry)/(length-entry-exit)))*length;
      const next=Math.max(1,stations.findIndex(d=>d>=t));
      const u=(t-stations[next-1])/(stations[next]-stations[next-1]);
      result[i][1]=heights[next-1]+(heights[next]-heights[next-1])*u;
    }
  }
  if(focus) return result;
  // A compressed DEM can put a freeway on the top of a cliff and then down on its beach.
  // Grade the carriageway through those cells independently of the terrain. Both end heights
  // stay fixed, including a short port ramp whose endpoints already define its minimum grade.
  const grade=Math.max(.115, Math.abs(last-first)/length);
  for(let i=1;i<result.length;i++) result[i][1]=Math.min(result[i][1],result[i-1][1]+grade*(stations[i]-stations[i-1]));
  for(let i=result.length-2;i>=0;i--) result[i][1]=Math.min(result[i][1],result[i+1][1]+grade*(stations[i+1]-stations[i]));
  for(let i=0;i<result.length;i++) result[i][1]=Math.max(result[i][1],first-grade*stations[i],last-grade*(length-stations[i]));
  // Retain sub-metre bend and grade changes without charging a pair of asphalt and paint
  // triangles for every nearly collinear interpolation sample. Limit chords for editability.
  const kept:V3[]=[result[0]];
  function simplify(lo:number,hi:number) {
    if(hi===lo+1){kept.push(result[hi]);return;}
    const span=stations[hi]-stations[lo]; let split=lo+1, worst=0;
    for(let i=lo+1;i<hi;i++){
      const p=mix(result[lo],result[hi],(stations[i]-stations[lo])/span);
      const error=Math.max(gap(result[i],p)/.85,Math.abs(p[1]-result[i][1])/.55);
      if(error>worst){worst=error;split=i;}
    }
    if(worst<=1 && span<=170){kept.push(result[hi]);return;}
    if(worst<=1)split=Math.floor((lo+hi)/2);
    simplify(lo,split);simplify(split,hi);
  }
  simplify(0,result.length-1);
  return kept;
}

// At a two-arm joint, supply the neighboring tangent on the other side of the shared mouth.
// Multi-arm intersections use overlapping end mouths and a physical asphalt apron.
export function crossSections(points:V3[], before?:V3, after?:V3) {
  const normal=(a:V3,b:V3)=>{const d=gap(a,b);return [-(b[2]-a[2])/d,(b[0]-a[0])/d];};
  return points.map((p,i)=>{
    const a=i?normal(points[i-1],p):before?normal(before,p):normal(p,points[1]);
    const b=i<points.length-1?normal(p,points[i+1]):after?normal(p,after):a;
    const denom=Math.max(.65,1+a[0]*b[0]+a[1]*b[1]);
    return {p,nx:(a[0]+b[0])/denom,nz:(a[1]+b[1])/denom};
  });
}
type Row = ReturnType<typeof crossSections>[number];
const at=(r:Row, across:number, up=0):V3=>[r.p[0]+r.nx*across,r.p[1]+up,r.p[2]+r.nz*across];

/** Pack each straight run into one decorative editor object. Local X follows the road and
 * part.rise sets each stripe's slope; end miters on an offset lane still lie on that chord. */
function viaductMarkings(section: Alignment, rows: Row[], half: number, laneOffset: number) {
  const objects: LayoutObject[] = [];
  const round = (x: number) => Number(x.toFixed(6));
  let station = 0;
  for (let start = 0; start < rows.length - 1;) {
    const a = rows[start].p, b = rows[start + 1].p, distance = gap(a, b);
    const dx = (b[0] - a[0]) / distance, dz = (b[2] - a[2]) / distance;
    let end = start + 1;
    while (end < rows.length - 1) {
      const p = rows[end + 1].p, length = gap(a, p);
      if (length > 360 || Math.abs((p[0] - a[0]) * dz - (p[2] - a[2]) * dx) > .0001 ||
          (p[0] - rows[end].p[0]) * dx + (p[2] - rows[end].p[2]) * dz <= 0) break;
      end++;
    }
    const sections = rows.slice(start, end + 1);
    const length = gap(a, rows[end].p), minY = Math.min(...sections.map(r => r.p[1]));
    const h = Math.max(.3, Math.max(...sections.map(r => r.p[1])) - minY + .15);
    const body = colliderBox(`bi-${section.id}-paint-${start}`, 'road-markings',
      [a[0] + dx * length / 2, minY, a[2] + dz * length / 2],
      [length, h, half * 2], '#e6e9df', -Math.atan2(dz, dx) * 180 / Math.PI, false);
    body.name = 'Viaduct centerline, shoulders and lane markings';
    body.parts = [];
    for (let i = start + 1; i <= end; i++) {
      const left = rows[i - 1], right = rows[i], span = gap(left.p, right.p);
      const stripe = (offset: number, u: number, v: number, width: number, color?: string) => {
        const p = mix(at(left, offset), at(right, offset), u), q = mix(at(left, offset), at(right, offset), v);
        const lo = (p[0] - a[0]) * dx + (p[2] - a[2]) * dz;
        const hi = (q[0] - a[0]) * dx + (q[2] - a[2]) * dz;
        if (hi - lo < Math.max(.1, length * .0011)) return;
        body.parts.push({ shape: 'box', position: [round((lo + hi) / (2 * length) - .5),
          round(((p[1] + q[1]) / 2 - minY + .045) / h), round(offset / (half * 2))],
          size: [round((hi - lo) / length), round(.025 / h), round(width / (half * 2))],
          ...(Math.abs(q[1] - p[1]) > .0001 && {rise: round((q[1] - p[1]) / h)}), ...(color && {color}) });
      };
      stripe(0, 0, 1, .24, '#efbd58');
      for (const side of [-1, 1]) {
        stripe(side * (half - 1.05), 0, 1, .16);
        // Carry a partially completed four-metre dash across survey stations.
        for (let mark = Math.floor(station / 14) * 14; mark < station + span; mark += 14) {
          const begin = Math.max(0, mark - station), finish = Math.min(span, mark + 4 - station);
          if (finish > begin) stripe(side * laneOffset, begin / span, finish / span, .17);
        }
      }
      station += span;
    }
    objects.push(body); start = end;
  }
  return objects;
}

function viaductLights(rows: Row[], half: number) {
  const fixture = streetProp('harbor-lamp')!;
  const lights: LayoutObject[] = [];
  let distance = 0, nextStation = 23;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i], span = gap(a.p, b.p);
    while (nextStation <= distance + span) {
      const side = lights.length % 2 ? -1 : 1, t = (nextStation - distance) / span;
      // The measured arm extends toward local −Z; its pole sits at +0.43 of the model depth.
      const offset = side * (half - .43 * fixture.size[2]);
      const position = mix(at(a, offset, .8), at(b, offset, .8), t);
      const yaw = Math.atan2(side * -(b.p[2] - a.p[2]), side * (b.p[0] - a.p[0])) * 180 / Math.PI;
      lights.push(makePieceObject(fixture, `bi-internacional-lamp-${lights.length + 1}`, 'Avenida Internacional · deck light', position, yaw));
      nextStation += 44;
    }
    distance += span;
  }
  return lights;
}

function builtStructures(section:Alignment,rows:Row[],half:number,objects:LayoutObject[]) {
  const id=section.id;
  if(section.structure==='tunnel') {
    const inner=half+.5, clearance=5.8;
    // A concave open-bottom lining leaves the portals and running lanes clear. The solid second
    // mesh forms a hill above the roof and down the outer flanks, with a cut face at both portals.
    const lining=rows.map(r=>[at(r,inner,-.12),at(r,inner,clearance-1),at(r,inner-1.6,clearance),
      at(r,-inner+1.6,clearance),at(r,-inner,clearance-1),at(r,-inner,-.12)]);
    objects.push(terrainPatch('bi-soler-lining','El Soler · concrete tunnel lining',lining,'#94928a','tunnel-lining'));
    const hill=rows.map((r,i)=>{
      const crest=clearance+2+7*Math.sin(Math.PI*i/(rows.length-1));
      return [at(r,inner+16,-.15),at(r,inner+4,crest-1.8),at(r,0,crest+1),at(r,-inner-4,crest-1.1),at(r,-inner-16,-.15)];
    });
    objects.push(terrainPatch('bi-soler-hill','El Soler hillside above the tunnel',hill,'#97896a','terrain-grid','grass'));
    for(const [j,idx] of [0,rows.length-1].entries()) {
      const r=rows[idx]; const lower=[at(r,inner+16,-.27),at(r,inner+4,clearance),at(r,0,clearance),at(r,-inner-4,clearance),at(r,-inner-16,-.27)];
      objects.push(terrainPatch('bi-soler-face-'+j,'El Soler · cut portal face',[hill[idx],lower], '#867961','tunnel-lining'));
    }
    return;
  }
  if(section.structure!=='bridge'&&section.structure!=='viaduct') return;
  for(const side of [-1,1]) {
    const sideRows=rows.map(r=>[at(r,side*(half-.17),.8),at(r,side*(half+.15),.8),at(r,side*(half+.15),-1.0)]);
    // Render both faces of the barrier and bridge fascia.
    sideRows.forEach((row,i)=>row.unshift(at(rows[i],side*(half-.17),0)));
    for(let start=0;start<rows.length-1;) {
      let end=start+1; while(end<rows.length-1&&gap(rows[start].p,rows[end+1].p)<350) end++;
      objects.push(terrainPatch(`bi-${id}-parapet-${side}-${start}`,'Viaduct parapet and edge beam',sideRows.slice(start,end+1),'#b8b7aa'));
      start=end;
    }
  }
  // Edge piers keep the lower Avenida Internacional clear. The crosshead sits just below the deck.
  let spacing=0;
  for(let i=1;i<rows.length-1;i++){
    spacing+=gap(rows[i-1].p,rows[i].p); if(spacing<48)continue; spacing=0;
    // Leave both sides of the shared border-ramp landing clear of bents: the lower road
    // climbs to meet the upper carriageway here and passes through the usual pier line.
    if (section.to==='chaparral' && gap(rows[i].p,rows.at(-1)!.p)<30 ||
        section.from==='chaparral' && gap(rows[i].p,rows[0].p)<30) continue;
    const r=rows[i], yaw=Math.atan2(-r.nz,r.nx)*180/Math.PI;
    // Embed the columns below the region's -3 m seabed datum. Neighboring road cuts can
    // lower the final terrain below the standalone DEM, especially at the canyon crossing.
    const baseY=-3.5, height=r.p[1]-baseY, column=(height-1.1)/height;
    const beam=colliderBox(`bi-${id}-bent-${i}`,'viaduct-pier',[r.p[0],baseY,r.p[2]],[2*half+4,height,2.4],'#aba99c',yaw);
    beam.parts=[...[-1,1].map(side=>({shape:'box' as const,position:[side*.465,column/2,0] as V3,size:[.045,column,.65] as V3})),
      {shape:'box',position:[0,1-.8/height,0],size:[1,1.2/height,1]}];
    objects.push(beam);
  }
}

export function binationalRoads() {
  const roads:Alignment[]=[...bajaCorridors.flatMap(c=>c.sections),...californiaSections()];
  const objects:LayoutObject[]=[],paths:BinationalRoadPath[]=[],spawns:LayoutSpawn[]=[];
  const sampled=roads.map(s=>sampleRoute(s));
  const mouths=new Map<string,{index:number;adjacent:V3}[]>();
  roads.forEach((s,index)=>{
    const points=sampled[index];
    for(const [node,p] of [[s.from,points[1]],[s.to,points.at(-2)!]] as const){
      const arms=mouths.get(node)??[]; arms.push({index,adjacent:p}); mouths.set(node,arms);
    }
  });
  roads.forEach((s,index)=>{
    const points=sampled[index], profile=roadProfile(s.profile)!, half=profile.width/2;
    const elevated=s.structure==='bridge'||s.structure==='viaduct';
    paths.push({id:s.id,name:s.name,points,width:profile.width,elevated,clearanceBelow:elevated?7:0});
    const neighbor=(key:string)=>{const arms=mouths.get(key)!;return arms.length===2?arms.find(a=>a.index!==index)?.adjacent:undefined;};
    const rows=crossSections(points,neighbor(s.from),neighbor(s.to));
    const focus=viaductIds.has(s.id);
    // Each chunk remains an independently editable two-column navigation and Rapier ribbon.
    for(let start=0,chunk=0;start<rows.length-1;chunk++) {
      let end=start+1, length=gap(rows[start].p,rows[end].p);
      while(end<rows.length-1 && length+gap(rows[end].p,rows[end+1].p)<388) {
        length+=gap(rows[end].p,rows[end+1].p); end++;
      }
      const group=rows.slice(start,end+1), base=`bi-${s.id}-${chunk}`;
      const ribbon=(key:string,name:string,right:number,left:number,color:string,paint=false)=>{
        const mesh=terrainPatch(key,name,group.map(r=>[at(r,right,paint ? .045 : 0),at(r,left,paint ? .045 : 0)]),color,'terrain-grid','firm');
        if(paint)mesh.solid=false;else mesh.terrain!.traffic='two-way';
        objects.push(mesh);
      };
      ribbon(base,s.name,half,-half,'#474c4d');
      if(!focus) ribbon(base+'-axis','Yellow centerline',.12,-.12,'#efbd58',true);
      start=end;
    }
    if(focus) objects.push(...viaductMarkings(s,rows,half,profile.median/2+profile.laneWidth));
    if(s.id==='internacional-deck') objects.push(...viaductLights(rows,half));
    builtStructures(s,rows,half,objects);
    if(s.id==='internacional-deck'||s.id==='matadero-bridge'||s.id==='i5-2') {
      const i=Math.max(0,Math.floor((rows.length-1)*.35)),row=rows[i],next=rows[i+1];
      spawns.push({id:'spawn-'+s.id,team:s.id==='matadero-bridge'?'blue':'red',position:at(row,2.5,.12),
        yaw:Math.atan2(next.p[0]-row.p[0],next.p[2]-row.p[2])*180/Math.PI});
    }
  });
  // The largest tile is < 400 m across. Five decimals in normalized terrain coordinates
  // retain millimetre-scale seams; keep world positions and bounds to the nearest millimetre.
  const metric = (v: V3): V3 => v.map(n => Number(n.toFixed(3))) as V3;
  for (const object of objects) {
    object.position = metric(object.position);
    object.size = metric(object.size);
    object.yaw = Number(object.yaw.toFixed(5));
    if (object.terrain) object.terrain.points = object.terrain.points.map(p => p.map(n => Number(n.toFixed(5))) as V3);
  }
  return {objects,paths,spawns};
}
