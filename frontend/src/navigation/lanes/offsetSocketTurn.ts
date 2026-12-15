import {drivingRoadBlocker, interpolate, laneTurn, type DrivingLane, type DrivingMap, type LanePoint} from './drivingLanes.ts';
import {southBayNavigationSection} from './southBayNavigation.ts';
import {deckBreak, laneDeck, type DeckPanel} from './viaductLaneSurface.ts';

type Pose = {x:number; z:number; y?:number};
export type OffsetSocketJoin = {from:number; to:number; pathIndex:number; before:number; after:number};
export type OffsetSocketFillet = {
  radius:number; angle:number; points:LanePoint[]; incoming:number[]; outgoing:number[];
};
type Blocker = NonNullable<ReturnType<typeof drivingRoadBlocker>>;
type Fit = OffsetSocketFillet & {
  panels:DeckPanel[]; continuation:LanePoint[]; blocked:Blocker; roads:[string,string];
};
type Cache = {previous:number[][]; turns:Map<string,Fit|undefined>; approaches:Map<number,Fit[]>};
const caches = new WeakMap<DrivingMap,Cache>();
const cross = (a:Pose,b:Pose) => a.x*b.z-a.z*b.x;
const gap = (a:Pose,b:Pose) => Math.hypot(b.x-a.x,b.z-a.z);
const direction = (a:Pose,b:Pose) => {const length=gap(a,b);return {x:(b.x-a.x)/length,z:(b.z-a.z)/length};};
const dot = (a:Pose,b:Pose) => a.x*b.x+a.z*b.z;
const clamp = (n:number) => Math.max(0,Math.min(1,n));

function axes(a:Pose,u:Pose,b:Pose,v:Pose) {
  const determinant=cross(u,v);
  if(Math.abs(determinant)<.05)return;
  const delta={x:b.x-a.x,z:b.z-a.z};
  return {a:cross(delta,v)/determinant,b:cross(delta,u)/determinant,
    angle:Math.atan2(determinant,dot(u,v))};
}
const otayRamp='bi-i5-905-ramp-0';
const otayExit=(a:DrivingLane,b:DrivingLane)=>a.road==='bi-i5-0-1'&&b.road===otayRamp;
function offsetSocket(a:DrivingLane,b:DrivingLane) {
  if(otayExit(a,b))return true;
  const before=southBayNavigationSection(a.road),after=southBayNavigationSection(b.road);
  const native=(section:typeof before,other:string)=>section
    && (section.nodeStart||section.nodeEnd)
    && section.externalRoadPrefixes.some(prefix=>other.startsWith(prefix));
  return before?.legacyApproach && native(after,a.road)
    || after?.legacyApproach && native(before,b.road);
}
function cache(map:DrivingMap) {
  let value=caches.get(map);
  if(!value){
    const previous:number[][]=map.lanes.map(()=>[]);
    map.lanes.forEach((lane,i)=>lane.next.forEach(next=>previous[next].push(i)));
    value={previous,turns:new Map(),approaches:new Map()};caches.set(map,value);
  }
  return value;
}
function extend(map:DrivingMap,id:number,reverse:boolean,previous:number[][]) {
  const result=[id];let metres=map.lanes[id].length;
  while(metres<40&&result.length<32){
    const lane=map.lanes[id],u=direction(lane.start,lane.end);
    const choices=(reverse?previous[id]:lane.next).filter(next=>{
      const other=map.lanes[next];
      return other.road===lane.road&&!result.includes(next)
        && dot(u,direction(other.start,other.end))>.8;
    }).sort((a,b)=>{
      const score=(n:number)=>reverse?gap(map.lanes[n].end,lane.start):gap(lane.end,map.lanes[n].start);
      return score(a)-score(b);
    });
    if(!choices.length)break;
    const next=choices[0],other=map.lanes[next];
    metres+=other.length+(reverse?gap(other.end,lane.start):gap(lane.end,other.start));
    if(reverse)result.unshift(next);else result.push(next);
    id=next;
  }
  return result;
}

// Unlike onDeck, absence stays undefined: a fallback Y cannot prove support.
function height(panel:DeckPanel,p:Pose) {
  for(const [a,b,c] of [[panel[0],panel[2],panel[1]],[panel[1],panel[2],panel[3]]]){
    const u={x:b.x-a.x,z:b.z-a.z},v={x:c.x-a.x,z:c.z-a.z},d={x:p.x-a.x,z:p.z-a.z},den=cross(u,v);
    if(Math.abs(den)<1e-9)continue;
    const s=cross(d,v)/den,t=cross(u,d)/den;
    if(s>=-1e-8&&t>=-1e-8&&s+t<=1+1e-8)return a.y+s*(b.y-a.y)+t*(c.y-a.y);
  }
}
function supportedHeight(p:Pose,hint:number,panels:DeckPanel[]) {
  let result:number|undefined,error=.25;
  for(const panel of panels){
    const y=height(panel,p);
    if(y!==undefined&&Math.abs(y-hint)<error){result=y;error=Math.abs(y-hint);}
  }
  return result;
}
function clear(points:LanePoint[],blocked:Blocker,roads:[string,string]) {
  return points.every((p,i)=>!i||!blocked(points[i-1],p,...roads));
}

/** Correct reversing local joins and the short I-5 to SR-905 exit on its
 * shared landing. All graph movements and collision stay intact.
 * Fits are cached by immutable graph + directed lane pair, never by live pose. */
export function offsetSocketFillet(map:DrivingMap,from:number,to:number):Fit|undefined {
  const a=map.lanes[from],b=map.lanes[to];
  if(!a.next.includes(to)||!offsetSocket(a,b))return;
  const blocked=drivingRoadBlocker(map);
  if(!blocked)return;
  const crossing=axes(a.end,direction(a.start,a.end),b.start,direction(b.start,b.end));
  if(!crossing||Math.abs(crossing.angle)<.4||Math.abs(crossing.angle)>2.7)return;
  // On local approaches both endpoints have already passed the intersection.
  // The three I-5 lanes straddle it. Even the closest generic connector
  // doubles back or turns too tightly to steer. Only fit the short socket.
  const exit905=otayExit(a,b);
  if(exit905 ? Math.max(Math.abs(crossing.a),Math.abs(crossing.b))>6
             : crossing.a>=-.25||crossing.b<=.25)return;
  const state=cache(map),key=from+'>'+to;
  if(state.turns.has(key))return state.turns.get(key);
  const incoming=extend(map,from,true,state.previous),outgoing=extend(map,to,false,state.previous),path=[...incoming,...outgoing];
  const points=[map.lanes[path[0]].start],panels:DeckPanel[]=[];
  let before=0,after=0;
  for(let i=0;i<path.length;i++){
    const lane=map.lanes[path[i]],panel=laneDeck(lane);
    if(panel&&!panels.includes(panel))panels.push(panel);
    const seam=deckBreak(lane,points.at(-1)!,lane.end);
    if(seam)points.push(seam);
    points.push(lane.end);
    if(i===incoming.length-1)before=points.length-1;
    if(i<path.length-1)points.push(...laneTurn(lane,map.lanes[path[i+1]]));
    if(i===incoming.length-1)after=points.length-1;
  }
  let fitted:Fit|undefined;
  const radii=exit905?[12,11,10,9,8,7,6]:[6,5.75,5.5,5.25,5];
  for(const radius of radii){
    for(let i=0;i<before&&!fitted;i++)for(let j=after;j<points.length-1&&!fitted;j++){
      const p=points[i],q=points[i+1],r=points[j],s=points[j+1],li=gap(p,q),lo=gap(r,s);
      if(li<.01||lo<.01)continue;
      const u=direction(p,q),v=direction(r,s),axis=axes(p,u,r,v);
      if(!axis||Math.sign(axis.angle)!==Math.sign(crossing.angle)||Math.abs(axis.angle)<.4||Math.abs(axis.angle)>2.7)continue;
      const inset=radius*Math.tan(Math.abs(axis.angle)/2),entry=axis.a-inset,exit=axis.b+inset;
      if(entry<0||entry>li||exit<0||exit>lo)continue;
      const start=interpolate(p,q,entry/li),end=interpolate(r,s,exit/lo),sign=Math.sign(axis.angle),
        center={x:start.x-u.z*radius*sign,z:start.z+u.x*radius*sign},
        alpha=Math.atan2(start.z-center.z,start.x-center.x),count=Math.ceil(radius*Math.abs(axis.angle)/.25),arc:LanePoint[]=[];
      let supported=true;
      for(let k=0;k<=count&&supported;k++){
        const t=k/count,angle=alpha+axis.angle*t,position={x:center.x+radius*Math.cos(angle),z:center.z+radius*Math.sin(angle)},
          tangent={x:-Math.sin(angle)*sign,z:Math.cos(angle)*sign},y=supportedHeight(position,start.y+(end.y-start.y)*t,panels);
        if(y===undefined){supported=false;break;}
        // Covers the BRZ's 0.89 m half-track and +1.38/-1.22 m axle stations.
        for(const along of [-1.4,0,1.4])for(const side of [-.9,0,.9]){
          const wheel={x:position.x+tangent.x*along-tangent.z*side,z:position.z+tangent.z*along+tangent.x*side};
          if(supportedHeight(wheel,y,panels)===undefined)supported=false;
        }
        arc.push({...position,y});
      }
      const continuation=points.slice(after),roads:[string,string]=[a.road,b.road];
      if(supported&&clear(arc,blocked,roads)&&clear(continuation,blocked,roads))
        fitted={radius,angle:axis.angle,points:arc,incoming,outgoing,panels,continuation,blocked,roads};
    }
    if(fitted)break;
  }
  // Only a handful of declared native sockets qualify; keep the cache bounded.
  if(state.turns.size>=64)state.turns.clear();
  state.turns.set(key,fitted);return fitted;
}

function project(points:LanePoint[],p:Pose,first=0,last=points.length-1) {
  let best={index:first,t:0,gap:gap(p,points[first]),point:points[first]};
  for(let i=first;i<last;i++){
    const a=points[i],b=points[i+1],length=gap(a,b);
    if(length<1e-7)continue;
    const t=clamp(((p.x-a.x)*(b.x-a.x)+(p.z-a.z)*(b.z-a.z))/(length*length)),point=interpolate(a,b,t),error=gap(p,point);
    if(error<best.gap)best={index:i,t,gap:error,point};
  }
  return best;
}

// A short endpoint connector is optional. Keep the exact requested endpoint
// only if the connector is forward at both ends and its wheels remain on this
// socket's connected panels. Otherwise the original partial route stays intact.
function connector(a:LanePoint,b:LanePoint,entry:Pose,exit:Pose,fit:Fit) {
  const length=gap(a,b);
  const tangent=length<1e-7?entry:direction(a,b);
  if(length>fit.radius||dot(tangent,entry)<0||dot(tangent,exit)<0)return;
  const count=Math.max(1,Math.ceil(length/.25)),points:LanePoint[]=[];
  for(let i=0;i<=count;i++){
    const p=interpolate(a,b,i/count),y=supportedHeight(p,p.y,fit.panels);
    if(y===undefined||Math.abs(y-p.y)>.03)return;
    for(const along of [-1.4,0,1.4])for(const side of [-.9,0,.9]){
      const wheel={x:p.x+tangent.x*along-tangent.z*side,z:p.z+tangent.z*along+tangent.x*side};
      if(supportedHeight(wheel,y,fit.panels)===undefined)return;
    }
    points.push(i===0?a:i===count?b:{...p,y});
  }
  return clear(points,fit.blocked,fit.roads)?points:undefined;
}

function outgoingFits(map:DrivingMap,first:number) {
  const road=map.lanes[first].road;
  if(road!==otayRamp&&!southBayNavigationSection(road)?.legacyApproach)return [];
  const state=cache(map);
  let fits=state.approaches.get(first);
  if(fits)return fits;
  fits=[];
  const approach=extend(map,first,true,state.previous);
  for(const to of approach)for(const from of state.previous[to]){
    const fit=offsetSocketFillet(map,from,to);
    if(fit&&fit.outgoing.includes(first))fits.push(fit);
  }
  if(state.approaches.size>=64)state.approaches.clear();
  state.approaches.set(first,fits);return fits;
}

function forwardSuffix(path:number[],fit:Fit) {
  const first=fit.outgoing.indexOf(path[0]);
  return first>=0&&path.slice(0,fit.outgoing.length-first)
    .every((id,i)=>id===fit.outgoing[first+i]);
}

function closestFit(fits:Fit[],path:number[],pose:Pose) {
  return fits.filter(fit=>forwardSuffix(path,fit))
    .map(fit=>({fit,position:project(fit.points,pose)}))
    .filter(({position})=>pose.y===undefined||Math.abs(pose.y-position.point.y)<2)
    .sort((a,b)=>a.position.gap-b.position.gap)[0]?.fit;
}

function siblingFits(map:DrivingMap,from:number,to:number) {
  const a=map.lanes[from];
  if(!offsetSocket(a,map.lanes[to]))return [];
  return cache(map).previous[to]
    .filter(id=>map.lanes[id].road===a.road&&map.lanes[id].to===a.to)
    .map(id=>offsetSocketFillet(map,id,to)).filter((fit):fit is Fit=>!!fit);
}

type Projection = ReturnType<typeof project>;
function onArc(fit:Fit,pose:Pose,raw:LanePoint[],last:number) {
  const moving=project(fit.points,pose),station=moving.index+moving.t;
  return station>.001&&station<fit.points.length-1-.001
    &&moving.gap<fit.radius&&moving.gap<=project(raw,pose,0,last).gap+.03
    &&(pose.y===undefined||Math.abs(pose.y-moving.point.y)<2)?moving:undefined;
}

function clip(map:DrivingMap,points:LanePoint[],fit:Fit,before:number,after:number,
  from:number,to:number,moving?:Projection) {
  const arc=fit.points,start=project(points,arc[0],0,before),end=project(points,arc.at(-1)!,after);
  let recovered:LanePoint[]|undefined;
  if(moving&&end.gap>.03){
    // A short outgoing lane can start beyond the arc exit after its generic
    // junction trim. Reuse only the cached forward continuation to that start;
    // never restore any incoming approach or draw an unchecked straight chord.
    const exit=project(fit.continuation,arc.at(-1)!),next=project(fit.continuation,points[0]);
    if(exit.gap<.03&&next.gap<.03&&next.index+next.t>exit.index+exit.t){
      const bridge=fit.continuation.slice(exit.index+1,next.index+1);
      if(clear([arc.at(-1)!,...bridge,points[0]],fit.blocked,fit.roads))recovered=[...bridge,...points];
    }
  }
  const startMissing=start.gap>.03,endMissing=end.gap>.03&&!recovered;
  const first=moving??(startMissing?project(arc,points[0]):undefined),
    last=endMissing?project(arc,points.at(-1)!):undefined;
  const firstStation=first?first.index+first.t:0,lastStation=last?last.index+last.t:arc.length-1;
  if(lastStation<=firstStation)return;
  const tangent=(p:Projection)=>direction(arc[p.index],arc[Math.min(p.index+1,arc.length-1)]);
  let prefix:LanePoint[],suffix:LanePoint[];
  if(moving)prefix=[];
  else if(startMissing){
    const lead=connector(points[0],first!.point,direction(map.lanes[from].start,map.lanes[from].end),tangent(first!),fit);
    if(!lead)return;
    prefix=lead.slice(0,-1);
  }else prefix=points.slice(0,start.index+1);
  if(last){
    const tail=connector(last.point,points.at(-1)!,tangent(last),direction(map.lanes[to].start,map.lanes[to].end),fit);
    if(!tail)return;
    suffix=tail.slice(1);
  }else suffix=recovered??points.slice(end.index+1);
  const curve=[first?.point??arc[0],...arc.slice(Math.floor(firstStation)+1,Math.ceil(lastStation)),last?.point??arc.at(-1)!];
  return [...prefix,...curve,...suffix];
}

/** Trim the cached correction to this requested route. A live pose can already
 * be on the turn while the generic nearest-lane projection is still clamped to
 * an approach endpoint; crop the arc forward instead of restoring passed spans. */
export function filletOffsetSockets(map:DrivingMap,path:number[],raw:LanePoint[],joins:OffsetSocketJoin[],pose?:Pose) {
  let points=raw;
  for(const join of [...joins].reverse()){
    // A live locator may select a sibling lane while the car is already on the
    // turn. Every candidate still uses this exact directed owner/socket and
    // the same legal outgoing suffix. Progress is local to this invocation.
    const choices=pose?siblingFits(map,join.from,join.to):[];
    const live=pose&&choices.length?closestFit(choices,path.slice(join.pathIndex+1),pose):undefined;
    const moving=live&&pose?onArc(live,pose,points,join.after):undefined;
    if(live&&moving){
      const result=clip(map,points,live,join.before,join.after,live.incoming.at(-1)!,join.to,moving);
      // Earlier raw join indices no longer exist after a live prefix is cropped.
      if(result)return result;
    }
    const fit=offsetSocketFillet(map,join.from,join.to);
    if(!fit)continue;
    const result=clip(map,points,fit,join.before,join.after,join.from,join.to);
    if(result)points=result;
  }
  // Nearest-lane selection can switch to the outgoing approach while the car
  // is still on the curve. Recover only a legal socket with the same directed
  // outgoing suffix; proximity alone never authorizes a new movement.
  if(pose&&path.length){
    const fit=closestFit(outgoingFits(map,path[0]),path,pose);
    if(!fit)return points;
    const moving=onArc(fit,pose,points,points.length-1);
    if(!moving)return points;
    const result=clip(map,points,fit,0,0,fit.incoming.at(-1)!,fit.outgoing[0],moving);
    if(result)return result;
  }
  return points;
}
