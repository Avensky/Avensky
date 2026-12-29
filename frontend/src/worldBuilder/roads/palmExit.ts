import { emptyLayout, parseLayout, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch, terrainIndices } from "../document/terrainGrid.ts";
import { colliderBox } from "../generation/excavation.ts";
import { bayLaneProfiles } from "./bayLaneProfiles.ts";
import { generateBayRoad } from "./bayRoadPieces.ts";
import { compileBayRoads, type BaySection } from "./baySector.ts";

// 1:1 regional editor coordinates, +X east, +Z south. Rounded, fitted game
// controls. County of San Diego ROADS_ALL 131524 → 28987 (reverse) locates
// the exit. 116686 continues below Palm. See docs/road-reviews.md.
// Lane offsets, grade, shoulders and the turn are design estimates.
export const palmExitDefaults = { rise: 10.5, radius: 30, outside: true };
export const palmExitCaption = "I-5 South · Exit 5A to Palm Avenue West";
const origin = [6928, 3, 14659];
const lane = bayLaneProfiles.palmSouthExit.laneWidth;
const ramp = 89;
const source = "Avensky Exit 5A draft / County of San Diego ROADS_ALL reference";
const steps = (a:number, b:number, n:number) => Array.from({length:n+1}, (_,i)=>a+(b-a)*i/n);
function ease(t:number) {
  const f=Math.min(1,Math.max(0,t));
  return f*f*(3-2*f);
}
function point(x:number,y:number,z:number):V3 { return [origin[0]+x,origin[1]+y,origin[2]+z]; }
const distance = (a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

// Parabolic vertical curves at the top and bottom of each uniform grade.
function climb(d:number, run:number, round:number) {
  const t=Math.min(run,Math.max(0,d));
  const s=Math.min(t,run-t);
  const f=(s<round ? s*s/(2*round) : s-round/2)/(run-round);
  return t<run/2 ? f : 1-f;
}

export function buildPalmExit(recipe = palmExitDefaults) {
  const {rise,radius,outside}=recipe;
  if(!Number.isFinite(rise)||rise<9||rise>11.5 || !Number.isFinite(radius)||radius<24||radius>36 ||
     typeof outside!=="boolean") throw Error("Check Exit 5A rise, radius and lane.");
  const turnZ=-9.6-radius;
  const height=(z:number)=>rise*climb(z+370,310,50);
  const drop=(x:number)=>7*climb(-x-45,205,42);
  const freeway=(z:number)=>ramp+2.5*lane+23*ease((z+600)/350)+10*ease((z+250)/260);
  const exit=(z:number)=>ramp*(1-ease((z+300)/190));
  const items:LayoutObject[]=[];
  const ground={positions:[] as number[],indices:[] as number[]};

  // One continuous graded surface beside the freeway. The fill stops at
  // the shoulders of the lower road. Keep the verge close enough to rejoin.
  function land(id:string, rows:number[]) {
    const bands=rows.map(z=>{
      const h=height(z), f=freeway(z);
      const west=steps(-270,-40,23).map(x=>point(x,h-drop(x)-.065,z));
      return [...west,point(f-24,h-.065,z),point(f-9,-.065,z),point(f+38,-.065,z)];
    });
    const soil=terrainPatch(id,"Graded bank",bands,"#949957","terrain-grid","dirt");
    const start=ground.positions.length/3;
    ground.positions.push(...bands.flat(2));
    ground.indices.push(...terrainIndices(soil.terrain!).map(i=>start+i));
    items.push(soil);
  }
  land("p5-north",[-760,-610,-500,...steps(-370,-310,6)]);
  land("p5-south",[...steps(-310,-60,25),-45,0,90]);

  const roads:{section:BaySection;built:ReturnType<typeof generateBayRoad>}[]=[];
  function piece(id:string,profile:BaySection["profile"],guide:V3[],left:number[],right:number[],startStation=0) {
    const spec=bayLaneProfiles[profile];
    const section:BaySection={id,profile,guide,source,structure:profile==="palmSouthExit"?"bank":"road",
      guideAtLaneCenter:true,leftShoulders:left,rightShoulders:right,startStation};
    const built=generateBayRoad(section);
    if(built.lanes.length!==spec.forward || spec.backward!==0) throw Error("Unexpected lane count on "+id);
    roads.push({section,built});
    return built;
  }

  // Three retained lanes and two auxiliary lanes share the same five-lane
  // slab upstream. Cut them once, without overlapping mainline colliders.
  const lead=piece("p5-lead","i5Taper",[-725,-650,-610].map(z=>point(ramp+1.5*lane,0,z)),
    [2,2,2],[2,2,2]);
  const gap=(z:number)=>Math.min(2,(freeway(z)-ramp-2.5*lane)/2);
  const mainZ=[...steps(-610,-260,35),...steps(-250,-120,13)];
  const main=piece("p5-main","i5Link",mainZ.map(z=>point(freeway(z),0,z)),
    mainZ.map(()=>2),mainZ.map(gap),lead.endStation);
  const lowerZ=steps(-120,70,19);
  piece("p5-under","i5Link",lowerZ.map(z=>point(freeway(z),0,z)),
    lowerZ.map(()=>2),lowerZ.map(()=>2),main.endStation);

  // The eastbound pocket takes new pavement on the left. Both original
  // lanes stay on the same line all the way to the signal.
  const approachZ=[...steps(-610,-400,21),...steps(-390,-110,56),-105,-100];
  const widths=approachZ.map(z=>gap(z)+lane*ease((z+185)/80));
  const approach=piece("p5-ramp","palmSouthExit",approachZ.map(z=>point(exit(z),height(z),z)),
    widths,approachZ.map(()=>2),lead.endStation);
  const mouth=piece("p5-stop","palmTerminal",[-100,-90,-80,-70,-60,turnZ-2].map(z=>point(lane/2,height(z),z)),
    Array(6).fill(2),Array(6).fill(2),approach.endStation);

  // Tangent straight rows at both ends keep lane portals and cut normals
  // identical. A single constant-radius pair meets the two westbound lanes.
  const arc=steps(0,Math.PI/2,32).map(t=>point(radius*(Math.cos(t)-1),rise,turnZ+radius*Math.sin(t)));
  const west=[point(0,rise,turnZ-2),...arc,point(-radius-.5,rise,-9.6),
    ...steps(-40,-260,44).map(x=>point(x,rise-drop(x),-9.6))];
  const turn=piece("p5-west","palmSouthExit",west,west.map(()=>2),west.map(([x])=>2+2.4*ease((origin[0]-x-40)/40)),mouth.endStation);

  // The expanding bay is open to the inner exit lane. Replace the nominal
  // yellow line instead of painting a solid divider across that movement.
  approach.objects=approach.objects.filter(o=>o.id!=="p5-ramp-inner");
  function mark(road:typeof turn,id:string,rows:V3[][],yellow=false) {
    const paint=terrainPatch(id,"Road marking",rows,yellow?"#e4b638":"#e9e6cd");
    paint.solid=false;
    road.objects.push(paint);
  }
  const left=approach.objects.find(o=>o.id==="p5-ramp-left")!;
  const boundary=left.terrain!.points.map(p=>p.map((v,k)=>v*left.size[k]+left.position[k]) as V3);
  mark(approach,"p5-pocket-edge",approachZ.map((z,i)=>{
    const a=boundary[2*i], b=boundary[2*i+1];
    const t=lane*ease((z+185)/80);
    return [-.07,.07].map(d=>point(a[0]-origin[0]+(b[0]-a[0])*(t-.09+d)/Math.max(.002,widths[i]),
      a[1]-origin[1]+.022,a[2]-origin[2]+(b[2]-a[2])*(t-.09+d)/Math.max(.002,widths[i])));
  }),true);
  mark(mouth,"p5-stop-bar",[turnZ-3.2,turnZ-2.7].map(z=>[point(-lane,rise+.023,z),point(2*lane,rise+.023,z)]));
  // Painted arrows, separate from the collision and navigation ribbons.
  for(const [i,x] of [1.5*lane,.5*lane,-.5*lane].entries()) {
    const z=turnZ-11, sign=i===0?1:-1;
    const at=(lateral:number,forward:number)=>point(x+sign*lateral,height(z+forward)+.024,z+forward);
    mark(mouth,"p5-shaft-"+i,[[at(-.22,-3),at(.22,-3)],[at(-.22,.2),at(.22,-.2)],
      [at(.24,.66),at(.46,.24)],[at(.78,.66),at(.78,.24)]]);
    mark(mouth,"p5-tip-"+i,[[at(.68,-.48),at(.68,1.38)],[at(1.58,.41),at(1.58,.49)]]);
  }
  // A two-metre bicycle strip outside the traffic edge. Do not promote
  // the buffer, shoulder or crossing approach to a motor-vehicle lane.
  for(const [i,z] of [-14.05,-16.05].entries()) {
    mark(turn,"p5-bike-"+i,steps(-80,-260,36).map(x=>[.07,-.07].map(d=>point(x,rise-drop(x)+.022,z+d))));
  }

  // The bank is graded along Z. Fit both edges and paint to it, including
  // the offset of each normal through the S bend.
  for(const item of approach.objects) {
    const t=item.terrain!;
    const points=t.points.map(p=>p.map((v,k)=>v*item.size[k]+item.position[k]) as V3);
    for(const p of points) p[1]=origin[1]+height(p[2]-origin[2])+(item.solid?0:.022);
    const rows:V3[][]=[];
    for(let i=0;i<points.length;i+=2) rows.push([points[i],points[i+1]]);
    const fit=terrainPatch(item.id,item.name,rows,item.color,"terrain-grid",t.surface);
    if(t.traffic) fit.terrain!.traffic=t.traffic;
    item.position=fit.position;
    item.size=fit.size;
    item.terrain=fit.terrain;
  }
  for(const {points} of approach.lanes) for(const p of points) p[1]=origin[1]+height(p[2]-origin[2]);
  const sector=compileBayRoads(roads,ground);
  const groups=roads.map(({section,built})=>{
    items.push(...built.objects);
    return {id:section.id,name:section.id,kind:"district" as const,parentId:null,objectIds:built.objects.map(o=>o.id)};
  });
  // The third lane stops at its own bar until the eastbound deck is
  // joined. No phantom GPS link to the freeway under Palm.
  for(const x of [-7.2,10.9]) items.push(colliderBox("p5-mast-"+(x<0?"west":"east"),
    "street-pole",point(x,rise-.07,turnZ-3),[.18,6.7,.18],"#556369"));
  items.push(colliderBox("p5-crossbar","street-signal",point(1.85,rise+6.4,turnZ-3),[18.3,.18,.18],"#556369"));
  for(const [i,x] of [1.5*lane,.5*lane,-.5*lane].entries()) {
    items.push(colliderBox("p5-light-"+i,"street-signal",point(x,rise+5.05,turnZ-3),[.56,1.4,.38],"#25292b"));
    items.push(colliderBox("p5-lens-"+i,"street-signal",point(x,rise+(i?5.17:5.98),turnZ-3.2),
      [.3,.3,.06],i?"#36d994":"#ed5449",0,false));
  }
  const paths=[0,1].map(i=>{
    const chain=[lead.lanes[i+3],approach.lanes[i],mouth.lanes[i+1],turn.lanes[i]];
    const points:V3[]=[];
    let metres=0,maxGrade=0;
    for(const lane of chain) {
      if(points.length && Math.hypot(...points.at(-1)!.map((v,j)=>v-lane.points[0][j]))>.01) throw Error("Exit 5A lane gap.");
      for(const p of lane.points.slice(points.length?1:0)) {
        const a=points.at(-1);
        if(a){
          const d=distance(a,p);
          metres+=d;
          maxGrade=Math.max(maxGrade,Math.abs(a[1]-p[1])/d);
        }
        points.push(p);
      }
    }
    if(!Number.isFinite(maxGrade)||maxGrade>.06) throw Error("Exit 5A grade exceeds 6%.");
    return {name:i?"Outside right":"Inside right",points,metres,maxGrade,lanes:chain.map(l=>l.id)};
  });
  const spawns=(outside?[1,0]:[0,1]).map((i,j)=>({
    id:j?"spawn-blue-1":"spawn-red-1",team:j?"blue" as const:"red" as const,
    position:paths[i].points[1],yaw:0,
  }));
  const layout=parseLayout({...emptyLayout("binational_practice"),title:palmExitCaption,
    ground:false,repeat:false,objects:items,groups,spawns});
  return {layout,sector,paths,sections:roads.map(r=>r.section)};
}
