// A guide is a view of the installed directed navigation catalog. This module
// supplies destination wording, not connectivity. Keep the same movement
// policy used by drivingLanes; never infer an exit from nearby pavement.
import catalog from '../roads/southBayRoadSections.json' with {type:'json'};
import {southBayMovementAllowed,type SouthBayNavigationSection} from '../../navigation/lanes/southBayNavigation.ts';

type Section=SouthBayNavigationSection;
type Label={route?:'I-5'|'SR-54'|'I-805'; direction?:'NORTH'|'SOUTH'|'EAST'|'WEST'; destination?:string; exit?:string};
type Context={primary:string; terminal?:boolean};
type Movement={from:string;to:string;lanes:number[];exitOnly:boolean;primary:boolean;label:Label;arrow:'down'|'left'|'right'};
export type GuideStage='advance'|'decision'|'confirmation';
export type GuideFace=Movement & {stage:GuideStage;displayLanes:number[];tile:number;mount:'portal'|'shoulder'};
export type GuidePlacement={edge:string;station:number;stage:GuideStage;faces:GuideFace[];side?:'left'|'right'};

// These keys describe signed PUBLIC Sweetwater approaches only. Unknown
// branches get reported, not published (including any restricted portal).
// A primary movement is the same corridor unless the route terminates.
const context:Record<string,Context>={
  'i5-south-approach':{primary:'i5-south-2'},
  'i5-south-e-approach':{primary:'i5-south-braid'},
  'i5-south-taper':{primary:'i5-south-4'},
  'i5-north-1':{primary:'i5-north-2'},
  'i5-north-2':{primary:'i5-north-3'},
  'sr54-west-6':{primary:'sr54-west-7',terminal:true},
  'ramp-i5-sr54-4':{primary:'ramp-sr54-i5-landing'},
  'sr54-east-2':{primary:'sr54-east-3'},
};
const south:Label={route:'I-5',direction:'SOUTH',destination:'San Ysidro'},north:Label={route:'I-5',direction:'NORTH',destination:'San Diego'},
  east:Label={route:'SR-54',direction:'EAST',destination:'Bonita'};
const labels:Record<string,Label>={
  'i5-south-2':south,'i5-south-braid':south,'i5-south-4':south,
  'i5-north-2':north,'i5-north-3':north,'sr54-east-3':east,
  'ramp-i5-sr54-1':{...east,exit:'9'},'ramp-i5-sr54-2':{...east,exit:'9'},
  'ramp-i5-e-street':{destination:'E Street',exit:'8B'},
  'ramp-h-i5-off-s':{destination:'H Street',exit:'8A'},
  'ramp-h-i5-off-n':{destination:'H Street',exit:'8A'},
  'ramp-i5-sr54-3':{...north,exit:'1B'},
  'sr54-west-7':{...south,exit:'1A'},
  'ramp-sr54-i5-landing':south,
  // This is a downstream choice on the 1A connector, not a separate
  // numbered SR-54 exit. Do not invent an exit number for it.
  'ramp-sr54-e-street':{destination:'E Street'},
  'ramp-i805-sr54-6':{route:'I-805',exit:'2'},
};

// Minimum verified downstream confirmation windows in the installed geometry.
// In particular the old NB feeder and H ramp hug the through lanes; a sign
// at their nominal gore clips a drivable lane. Re-fit these station bounds
// with the replacement geometry, rather than preserving the old distances.
const confirmationDistance:Record<string,number>={
  'ramp-i5-sr54-2':36,'ramp-i5-e-street':42,
  'ramp-h-i5-off-s':42,'ramp-h-i5-off-n':72,
  'ramp-i5-sr54-1':117,'ramp-i5-sr54-3':47,
  'sr54-west-7':47,'ramp-sr54-e-street':39,'ramp-i805-sr54-6':42,
};

const sections=Object.values(catalog.sections) as unknown as Section[];
const first=new Map(sections.filter(s=>s.first).map(s=>[s.forwardEdge,s]));
const last=new Map(sections.filter(s=>s.last).map(s=>[s.forwardEdge,s]));
const outgoing=new Map<string,string[]>();
for(const [a,b] of catalog.connections){
  if(!outgoing.has(a))outgoing.set(a,[]);
  if(!outgoing.get(a)!.includes(b))outgoing.get(a)!.push(b);
}
// Resolve route direction from the receiving directed graph, not from a
// ramp's numeric suffix: installed ramp 6 reaches I-805 SOUTH, while the
// held reference source currently uses that ID for a NORTH candidate.
function routeDirection(edge:string,route:NonNullable<Label['route']>):Label['direction']{
  const prefix=route.toLowerCase().replace('i-','i').replace('sr-','sr')+'-';
  let frontier=[edge];const visited=new Set<string>();
  for(let depth=0;depth<12&&frontier.length;depth++){
    const directions=new Set<NonNullable<Label['direction']>>();
    for(const id of frontier){
      if(!id.startsWith(prefix)||first.get(id)?.kind!=='freeway')continue;
      const direction=id.slice(prefix.length).split('-')[0].toUpperCase();
      if(direction==='NORTH'||direction==='SOUTH'||direction==='EAST'||direction==='WEST')directions.add(direction);
    }
    if(directions.size)return directions.size===1?[...directions][0]:undefined;
    frontier=frontier.flatMap(id=>{visited.add(id);return outgoing.get(id)??[]}).filter(id=>!visited.has(id));
    frontier=[...new Set(frontier)];
  }
}
function guideLabel(to:string):Label|undefined{
  const label=labels[to];
  if(!label?.route)return label;
  const direction=routeDirection(to,label.route);
  if(!direction)return undefined;
  const destination=label.route==='I-805'?(direction==='NORTH'?'National City':'Chula Vista'):label.destination;
  return {...label,direction,destination};
}
const indices=(count:number)=>Array.from({length:count},(_,i)=>i);
const identity=(s:Section,index:number)=>({edge:s.forwardEdge,kind:s.kind,index,count:s.centers.length,
  externalRoadPrefixes:s.externalRoadPrefixes});
const link=(a:Section,b:Section,i:number,j:number)=>southBayMovementAllowed(identity(a,i),identity(b,j),a.roadId,b.roadId);
const allowed=(a:Section,b:Section,index:number)=>indices(b.centers.length).some(j=>link(a,b,index,j));

export function planSouthBayExitGuides(){
  const movements:Movement[]=[],faces:GuideFace[]=[],placements:GuidePlacement[]=[],regressions:string[]=[];
  const add=(edge:string,station:number,stage:GuideStage,items:{movement:Movement;displayLanes:number[]}[],side?:'left'|'right')=>{
    const panels=items.filter(i=>i.displayLanes.length).map(({movement,displayLanes})=>{
      const face:GuideFace={...movement,stage,displayLanes,tile:faces.length,mount:side?'shoulder':'portal'};faces.push(face);return face;
    });
    if(panels.length)placements.push({edge,station,stage,faces:panels,side});
  };
  for(const [edge,rule] of Object.entries(context)){
    const a=last.get(edge),begin=first.get(edge),targets=outgoing.get(edge)??[];
    if(!a||!begin||targets.length<2||!targets.includes(rule.primary)){
      regressions.push(`missing public fork ${edge}`);continue;
    }
    const choices:Movement[]=[];
    for(const to of targets){
      const b=first.get(to),label=guideLabel(to);
      if(!b||!label){regressions.push(`missing public guide ${edge} > ${to}`);continue;}
      const lanes=indices(a.centers.length).filter(i=>allowed(a,b,i));
      if(!lanes.length){regressions.push(`no directed lane ${edge} > ${to}`);continue;}
      const primary=to===rule.primary;
      const through=first.get(rule.primary);
      // A yellow EXIT ONLY strip is permitted only if the receiving mainline
      // loses lanes AND every lane serving the branch cannot continue down it.
      // A route-ending directional split is not a same-route lane drop.
      const exitOnly=!primary&&!rule.terminal&&!!through&&a.centers.length>through.centers.length&&
        lanes.every(i=>!allowed(a,through,i) && targets.filter(id=>id!==to).every(id=>{
          const alternative=first.get(id);return !alternative||!allowed(a,alternative,i);
        }));
      choices.push({from:edge,to,lanes,exitOnly,primary,label,arrow:primary?(rule.terminal?'left':'down'):'right'});
    }
    if(choices.length!==targets.length)continue;
    movements.push(...choices);
    // Shared optional lanes receive the branch's diagonal arrow, not a
    // contradictory through arrow or a false yellow drop. The movement
    // record still retains their through permission.
    const branchLanes=new Set(choices.filter(c=>!c.primary).flatMap(c=>c.lanes));
    const display=choices.map(m=>({movement:m,displayLanes:m.primary?m.lanes.filter(i=>!branchLanes.has(i)):m.lanes}));
    const end=a.endStation,span=end-begin.startStation;
    if(edge==='i5-south-taper'){
      // The installed taper is below the E Street bridge; an 8.25 m gantry
      // intersects its deck. Sign the actual predecessor before the crossing,
      // projecting its lane groups through the same directed taper links.
      const previous=last.get('i5-south-3'),taper=first.get(edge);
      if(previous&&taper&&outgoing.get(previous.forwardEdge)?.includes(edge)){
        const upstream=choices.map(m=>({movement:{...m,exitOnly:false},
          displayLanes:indices(previous.centers.length).filter(i=>m.lanes.some(j=>link(previous,taper,i,j)))}));
        add(previous.forwardEdge,previous.endStation-35,'advance',upstream);
        // No through board or tall lattice under the crossing. A shoulder
        // mounted guide marks the real fifth-lane exit at the final choice.
        add(edge,end-14,'decision',display.filter(d=>!d.movement.primary),'right');
      }else regressions.push('missing H Street advance predecessor');
    }else{
      // The installed northbound road passes below H Street at station
      // 215–230 m. Select the upstream clear window on this same edge.
      add(edge,end-Math.min(edge==='i5-north-2'?175:145,span*.70),'advance',display);
      add(edge,end-Math.min(39,span*.24),'decision',display);
    }
    // A confirmation belongs to the receiving branch, not the through
    // carriageway or a nearby flyover. The geometry pass places the compact
    // marker on the gore-side shoulder after the physical split.
    for(const m of choices.filter(c=>!c.primary||rule.terminal)){
      const p=first.get(m.to)!,q=last.get(m.to)!;
      const distance=confirmationDistance[m.to]??32;
      if(q.endStation-p.startStation<distance+5){regressions.push(`missing safe confirmation window ${m.to}`);continue;}
      const station=p.startStation+distance;
      add(m.to,station,'confirmation',[{movement:m,displayLanes:[0]}],m.arrow==='left'?'right':'left');
    }
  }
  // Regression inventory for the other regional public freeway forks; this
  // task does not silently add signs or alter their existing projects.
  const otherRegionalForks=[...outgoing].filter(([edge,targets])=>
    targets.length>1&&last.get(edge)?.kind==='freeway'&&!context[edge]).map(([edge,targets])=>({edge,targets}));
  return {movements,faces,placements,regressions,otherRegionalForks};
}
export const southBayExitGuides=planSouthBayExitGuides();
