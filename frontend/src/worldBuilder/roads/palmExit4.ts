import {bendBank} from "./i5BendBank.ts";
import {shoulderGain} from "./freewayShoulder.ts";
import {i5NorthGrade} from "./i5NorthGrade.ts";
import {freewayMedian} from "./freewayMedian.ts";
import {buildCoronadoOverpass,southLoopThroat} from "./coronadoOverpass.ts";
import {buildCoronadoNorth} from "./coronadoNorth.ts";
import trace from "./palmGridTrace.json" with {type:"json"};
import { coronadoCenter, hollisterNorth } from "./centerTurnLane.ts";
import {curbReturn} from "./curbReturn.ts";
import {roundWalkEnd} from "./roundWalkEnd.ts";
import {streetStandards} from "./streetSection.ts";
import {deck} from "./coronadoDeck.ts";
import { gradeStreet } from "./palmStreets.ts";
import { samplePalm } from "../../world/palmAvenue.ts";
import { coronadoExit, ease, exitApproach } from "./exitApproach.ts";

type P=number[];
type Face=P[];
type Paint=[number,P,P,P];
type Cross={z:number;x:number;y:number;scale:number;left:number;right:number};
const round=(x:number)=>Math.round(x*10000)/10000;
const point=(x:number,y:number,z:number)=>[round(x),round(y),round(z)];
const section=(z:number,x:number,y:number)=>[z,x,y,8.95,0];
const sample=(a:Cross,b:Cross,z:number,k:keyof Cross)=>a[k]+(z-a.z)/(b.z-a.z)*(b[k]-a[k]);

// Offsets widen with heading so a diagonal section keeps its width normal
// to travel. One pavement owns all lanes until the gore.
export function buildPalmExit4(crossing:{south:P[];north:P[]},streets:{links:{rows:P[]}[];routes:{coronadoApproach:P[]}}) {
  const road:Face[]=[], soil:Face[]=[], paint:Paint[]=[], lamps:P[]=[], guide:P[]=[];
  const spec=coronadoExit, fan=exitApproach(spec);
  const [lip,mid,grade,half]=streets.links.at(-1)!.rows.at(-1)!;
  const [cx]=trace.exitCoronadoSB.at(-1)!;
  const stop=round(mid-spec.stopSetback), corner=round(mid-half);
  const [z0,x0]=crossing.south.at(-1)!;
  const split=trace.exitCoronadoSB[2][1], start=trace.exitCoronadoSB[0][1];
  // The paved median and both carriageways share one longitudinal fit.
  // Use the county bend up to the installed skew beneath Coronado.
  const main=gradeStreet([[z0,x0],[14950,7135.43],[15010,7163.2],[start,7176.65],
    [15090,7209.4],[split,7252.55],[15206,7289.89],[15275,7347.5],[15338,7403],
    [15408,7462.3],[15475,7520.19],[15518.31,7556.01],[15592,7616.95]]
      .map(([z,x])=>section(z,x,i5NorthGrade(z))),7);
  // D24 shows a lower outside lane on the southbound return. Carry
  // part of that depression through the skew, preserving the paved
  // median crossfall and the girder clearance over the return.
  for (const r of main)r[2]=i5NorthGrade(r[0])-.32*ease(15380,15450,r[0]);
  function profile(rows:P[],z:number) {
    const [,x,y]=samplePalm(rows,z);
    const a=samplePalm(rows,z-5),b=samplePalm(rows,z+5);
    const scale=Math.hypot(1,(b[1]-a[1])/(b[0]-a[0]));
    return {z,x,y,scale};
  }
  const fork=profile(main,split);
  // Preserve both shoulders when the roads separate. Return to the
  // county terminal after the local fit to Palm's installed deck.
  const ramp=gradeStreet([section(split,fork.x-12.40*fork.scale,fork.y),
    section(15206.25,7272.43,fork.y+.14),section(15274.9,7316.77,8.98),
    section(15332.8,7349.58,9.88),section(15370.5,7362.59,10.48),
    section(15405.43,7372.79,11.18),section(15423.72,7377.75,11.49),
    section(15442.12,cx,grade),section(stop,cx,grade),section(corner,cx,grade)],3);
  const finish=ramp.findIndex(r=>r[0]===stop);
  const remaining=ramp.map(()=>0);
  for(let i=finish-1;i>=0;i--)remaining[i]=remaining[i+1]+Math.hypot(ramp[i][0]-ramp[i+1][0],ramp[i][1]-ramp[i+1][1]);
  const motor:Cross[]=main.map(([z])=>{
    const p=profile(main,z);
    p.scale=1+(p.scale-1)*ease(z0,14942,z);
    const extra=z<=split ? 3.65*ease(14940,start,z)+3.25*ease(start,split,z) : 0;
    // Keep the signed gore and the bridge loop intact. The intervening
    // soil infill uses the same widened edge as the collision pavement.
    const pad=shoulderGain(z,15220,15265,15353,15398);
    return {...p,left:p.x+8.95*p.scale,right:p.x-(8.95+extra+pad)*p.scale};
  });
  // The last 54 cm of a short landing are available for an end fillet.
  const landing=.54;
  const nwRadius=corner-stop-landing;
  const nw=curbReturn([lip+nwRadius,grade,corner],[lip,grade,corner],
    [lip+nwRadius,grade,stop],streetStandards.walk,nwRadius,40).arc;
  const exit:Cross[]=ramp.slice(0,finish+1).map(([z],i)=>{
    const p=profile(ramp,z), width=fan(remaining[i]).width;
    if(!i)p.scale=fork.scale;
    const pad=1.65-1.07*ease(15295,15415,z);
    const bend=ease(stop-9,stop,z);
    return {...p,left:p.x+(width/2+pad)*p.scale,
      right:p.x-(width/2+pad)*p.scale-(cx-lip-nwRadius-width/2-pad)*bend};
  });
  // Follow the very same arc in reverse on the terminal ramp. Keep
  // all striping and driving samples up to the stop bar independent.
  for(const [right,,z] of [...nw].reverse())exit.push({...exit[finish],right,z});
  const gate=motor.findIndex(r=>r.z===split);
  const diverge={...motor[gate],right:exit[0].left};
  motor[gate].right=exit[0].right;
  function triangle(layer:number,a:P,b:P,c:P) {
    const up=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    if(Math.abs(up)<1e-6)return;
    if(up<0)[b,c]=[c,b];
    if(layer===2)road.push([a,b,c]);
    else if(layer===5)soil.push([a,b,c]);
    else paint.push([layer,a,b,c]);
  }
  function quad(layer:number,a:P,b:P,c:P,d:P) {
    triangle(layer,a,b,c);triangle(layer,a,c,d);
  }
  const pos=(r:Cross,x:number,h=0)=>point(x,r.y+h,r.z);
  const span=(layer:number,a:Cross,b:Cross,l:number,r:number,u:number,v:number,h=0)=>
    quad(layer,pos(a,l,h),pos(b,u,h),pos(b,v,h),pos(a,r,h));
  function roadbed(rows:Cross[],isRamp=false) {
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1],b=rows[i];
      span(2,a,b,a.right,a.left,b.right,b.left);
      span(5,a,b,a.right,a.left,b.right,b.left,-.42);
      // The curved landing takes over the entire shoulder. A second
      // taper underneath would end in a millimetre-wide sliver.
      if(isRamp && a.z>=nw.at(-1)![2])continue;
      for(const side of [-1,1]) {
        if(a.z>=split && (isRamp?side===1:side===-1))continue;
        const edge=(r:Cross)=>side<0?r.right:r.left;
        const edgeAt=(r:Cross)=>pos(r,edge(r),-.065);
        const toe=(r:Cross)=>{
          const blend=isRamp?ease(split,split+40,r.z):0;
          const w=isRamp?Math.min(5+2*blend,Math.max(0,corner-r.z)*.32):5;
          return pos(r,edge(r)+side*w,-.065-w*(.12+.2*blend));
        };
        quad(5,edgeAt(a),edgeAt(b),toe(b),toe(a));
      }
    }
  }
  roadbed(motor.slice(0,gate+1));
  roadbed([diverge,...motor.slice(gate+1)]);
  const southEnd=road.length;
  roadbed(exit,true);
  // The bridge begins at the westbound stop line.
  const east=cx+11.5, south=mid+42, edge=mid+half;
  const westCurb=cx-6.9,eastCurb=cx+10.9;
  for(const layer of [2,5]){
    const y=layer===2?grade:grade-.42;
    quad(layer,point(lip,y,corner),point(lip,y,edge),point(east,y,edge),point(east,y,corner));
  }
  // Cast the curb returns, shoulders and backing from the same rows.
  // 21 ft west and 34 ft east of Hollister's narrow separator. The
  // eastern width includes parking. Stop before Flower Avenue.
  // A sidewalk can turn around the mouth even when the adjoining
  // street has no walk. Use the same tangents for pavement and curb.
  const walkRadius=3;
  const flare=(x:number,side:number,width:number,h:number)=>curbReturn(
    [x,h,edge],[x+side*walkRadius,h,edge],[x,h,edge+walkRadius],width,walkRadius,40).arc;
  const sw=flare(westCurb,-1,streetStandards.walk,grade);
  const se=flare(eastCurb,1,deck.walk,grade+streetStandards.rise);
  const sections=sw.map(([west,,z],i)=>({z,west,east:se[i][0]}));
  sections.push({z:south,west:westCurb,east:eastCurb});
  for(let i=1;i<sections.length;i++){
    const a=sections[i-1],b=sections[i];
    const band=(layer:number,h:number,l:number,r:number,u:number,v:number)=>
      quad(layer,point(l,h,a.z),point(u,h,b.z),point(v,h,b.z),point(r,h,a.z));
    band(2,grade,a.west,a.east,b.west,b.east);
    band(5,grade-.42,a.west,a.east,b.west,b.east);
    band(5,grade-.08,lip,a.west,lip,b.west);
    const outer=(z:number)=>z===south?eastCurb+4:east+7;
    band(5,grade-.08,a.east,outer(a.z),b.east,outer(b.z));
  }
  // Join the two inside shoulders with graded dirt. Split at every
  // edge station so there are no open seams in the triangular island.
  const lower=[diverge,...motor.slice(gate+1)];
  const upper=exit;
  const stations=[...new Set([...lower,...upper].map(r=>r.z).filter(z=>z<=15405.43))].sort((a,b)=>a-b);
  function bank(rows:Cross[],z:number,k:"left"|"right") {
    const j=Math.max(1,rows.findIndex(r=>r.z>=z));
    const a=rows[j-1],b=rows[j];
    return point(sample(a,b,z,k),sample(a,b,z,"y")-.065,z);
  }
  const lo=(z:number)=>bank(lower,z,"right");
  const hi=(z:number)=>bank(upper,z,"left");
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i];
    if(lo(b)[0]<hi(b)[0])throw Error("Exit ramp overlaps I-5.");
    quad(5,hi(a),hi(b),lo(b),lo(a));
  }
  for(let i=1;i<upper.length;i++){
    const a=upper[i-1],b=upper[i];
    if(a.z<15405.43)continue;
    quad(5,hi(a.z),hi(b.z),pos(b,b.left+6,-.56),pos(a,a.left+6,-.56));
  }
  function stripe(a:Cross,b:Cross,left:number,right:number,color=3,dashed=false,w=.14) {
    const at=(z:number,d:number)=>point(left+(right-left)*(z-a.z)/(b.z-a.z)+d*w/2,sample(a,b,z,"y")+.032,z);
    const line=(s:number,t:number)=>quad(color,at(s,-1),at(t,-1),at(t,1),at(s,1));
    if(!dashed)line(a.z,b.z);
    else for(let s=Math.floor(a.z/10)*10;s<b.z;s+=10)if(s+3>a.z)line(Math.max(s,a.z),Math.min(s+3,b.z));
  }
  for(let i=1;i<motor.length;i++) {
    const a=i===gate+1?diverge:motor[i-1],b=motor[i];
    for(const d of [-7.3,-3.65,0,3.65,7.3]) stripe(a,b,a.x+d*a.scale,b.x+d*b.scale,d===7.3?4:3,
      Math.abs(d)<7 || (d===-7.3 && ((b.z>14940 && a.z<start)|| a.z>=15468.3)));
    if(a.z>=14940 && b.z<=split)stripe(a,b,a.right+1.65*a.scale,b.right+1.65*b.scale);
    if(a.z>=start && b.z<=split)stripe(a,b,a.right+5.25*a.scale,b.right+5.25*b.scale,4);
  }
  for(let i=1;i<=finish;i++){
    const a=exit[i-1],b=exit[i],m=fan(remaining[i-1]),n=fan(remaining[i]);
    const x=(p:Cross,width:number,d:number)=>p.x+d*width*.5*p.scale;
    for(const d of [-1,1])stripe(a,b,x(a,m.width,d),x(b,n.width,d),d===1?4:3);
    for(let j=1;j<m.count;j++)stripe(a,b,x(a,m.width,-1)+j*spec.laneWidth*a.scale,
      x(b,n.width,-1)+j*spec.laneWidth*b.scale,3,remaining[i]>spec.solid);
  }
  function arrow(at:(left:number,forward:number)=>P,movement:string) {
    const turn=movement==="left"?1:movement==="right"?-1:0;
    const end=turn ? .12 : 1.10;
    quad(3,at(-.14,-2.60),at(.14,-2.60),at(.14,end),at(-.14,end));
    if(turn) {
      const bend=(i:number,w:number)=>{
        const angle=i*Math.PI/16;
        return at(turn*(.72-(.72+w)*Math.cos(angle)),end+(.72+w)*Math.sin(angle));
      };
      for(let k=1;k<=8;k++)quad(3,bend(k-1,-.14),bend(k-1,.14),bend(k,.14),bend(k,-.14));
      triangle(3,at(turn*.61,-.03),at(turn*.61,1.71),at(turn*1.58,.84));
    } else triangle(3,at(-.66,1.02),at(.66,1.02),at(0,2.65));
  }

  // The fifth motor lane changes ownership across the stop. West of
  // the apron the street builder already stamps the eastbound pocket.
  const w=coronadoCenter().width;
  const block=(x:number,z:number,u:number,v:number,layer=3)=>{
    const y=grade+.032;
    quad(layer,point(x,y,z),point(x,y,v),point(u,y,v),point(u,y,z));
  };
  const eastStop=cx+11.5;
  block(eastStop-.42,corner,eastStop,mid+w/2-.35);
  // Green conflict paint on the bike route across the ramp mouth.
  for(let x=lip+.4;x<eastStop-1.5;x+=2.2)
    block(x,corner+.16,x+1.1,mid-2.5*w-.16,18);
  const northStop=edge+4;
  for(const z of [edge+.5,northStop-.8])block(westCurb,z,eastCurb,z+.14);
  const {inside,split:laneSplit,outside}=hollisterNorth;
  block(cx+inside,northStop,cx+outside,northStop+.42);
  for(const d of [-.43,.43])block(cx+d-.07,northStop,cx+d+.07,south,4);
  for(const d of [laneSplit,outside])block(cx+d-.07,northStop+.42,cx+d+.07,south);
  for(let z=northStop+5;z<south-.1;z+=6.5)
    block(cx+outside+.07,z,eastCurb-.12,z+.1);
  arrow((u,v)=>point(cx+(inside+laneSplit)/2-u,grade+.044,northStop+7-v),"left");

  // Stamp in driver coordinates. Left points toward positive X and
  // forward follows the ramp tangent. Each corner lies on the local grade.
  const arrowGroups=spec.arrows.map(distance=>{
    const j=remaining.findIndex(d=>d<=distance);
    if(j<1)throw Error("No room upstream for ramp arrows.");
    const a=exit[j-1],b=exit[j],t=(remaining[j-1]-distance)/(remaining[j-1]-remaining[j]);
    const z=a.z+t*(b.z-a.z),x=sample(a,b,z,"x");
    const length=Math.hypot(b.x-a.x,b.z-a.z),dx=(b.x-a.x)/length,dz=(b.z-a.z)/length;
    const {count}=fan(distance);
    const movements=count===spec.turns.length?spec.turns:Array<string>(count).fill("through");
    const centers=movements.map((movement,i)=>{
      const center=((count-1)*.5-i)*spec.laneWidth;
      const at=(u:number,v:number)=>{
        const s=z+v*dz-(u+center)*dx;
        return point(x+v*dx+(u+center)*dz,samplePalm(ramp,s)[2]+.044,s);
      };
      arrow(at,movement);
      return at(0,0);
    });
    return {distance,movements,centers};
  });
  const end=exit[finish];
  span(3,{...end,z:stop-.48},end,cx-5.4,cx+5.4,cx-5.4,cx+5.4,.036);
  for(const z of [14974,15047,15139,15204,15273,15332,15392,15434]) {
    const r=(z<split?motor:exit).find(k=>k.z>=z)!;
    const bankDrop=.065+.8*(z<split ? .12 : .32);
    const dx=1/r.scale;
    lamps.push([...pos(r,r.right-.8,-bankDrop-.12),round(dx),round(-Math.sqrt(1-dx*dx))]);
  }
  // Begin on the installed Palm southbound outside lane. Use the new
  // deceleration lane and follow the right edge as turn storage opens.
  for(let z=14848;z<z0;z+=6) {
    const [,x,y]=samplePalm(crossing.south,z);
    guide.push(point(x-5.475,y,z));
  }
  for(const r of motor.slice(0,gate))guide.push(pos(r,r.x-r.scale*(5.475+3.65*ease(14965,15062,r.z)+3.275*ease(start,split,r.z))));
  const radius=12,turnZ=streets.routes.coronadoApproach[0][2]-radius;
  for(const [i,r] of exit.entries())if(r.z<turnZ-1)
    guide.push(pos(r,r.x-(fan(remaining[i]).width-spec.laneWidth)*.5*r.scale));
  const turnX=cx-spec.laneWidth-radius;
  for(let i=0;i<=15;i++){
    const a=i*Math.PI/30;
    guide.push(point(turnX+radius*Math.cos(a),grade,turnZ+radius*Math.sin(a)));
  }
  guide.push(...streets.routes.coronadoApproach);
  const bridge=buildCoronadoOverpass(quad,arrow,motor,streets.links.at(-1)!.rows,grade,se[0][0]);
  // Continue the lowered west zebra to tangency. Finish the two short
  // landings before the signal bases, without running a walk down the arm.
  sw.unshift([...point(lip,grade,edge),...point(lip,grade,edge+streetStandards.walk)]);
  const walkEnds=[sw,se,nw].map(rows=>{
    const last=rows.at(-1)!;
    const dir=Math.sign(last[2]-rows[0][2]);
    const tip=last.map((n,k)=>k%3===2?n+dir*landing:n);
    rows.push(...roundWalkEnd(last,tip).map(row=>row.map(round)));
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1].slice(0,3),b=rows[i].slice(0,3),c=rows[i-1].slice(3),d=rows[i].slice(3);
      bridge.walks.push([a,b,c,d]);
      // Match bridgeEdge's diagonal in both directions.
      if((b[0]-a[0])*(c[2]-a[2])>(b[2]-a[2])*(c[0]-a[0]))quad(5,a,c,d,b);
      else quad(5,b,d,c,a);
    }
    const end=rows.at(-1)!;
    return [end.slice(0,3),end.slice(3)];
  });
  northCrossing(quad,bridge.walks,exit.slice(finish),eastStop);
  // Mount the two span poles on the eastbound walk, clear of both bike lanes.
  for(const [x,d] of [[7440,1],[7490,1],[7550,1],[7590,1],[7640,1],[7690,-1],[7750,1]]){
    const [[,y,z]]=bridge.walks.find(([a,,c])=>a[0]===x && Math.sign(c[2]-a[2])===d)!;
    lamps.push([x,round(y-.12),round(z+d*1.3),0,-d]);
  }
  const north=buildCoronadoNorth(bridge.routes.coronadoOverWest,bridge.routes.coronadoOverEast,crossing.north);
  lamps.push(...bridge.outerLamps,...north.lamps);
  // Half-open triangle ranges in the shared road array. Record ownership
  // before appending, keeping the street over the freeway independent.
  const palmFreewayPavement=[[0,southEnd],...north.pavement.map(([start,end])=>
    [road.length+start,road.length+end])];
  road.push(...north.road);soil.push(...north.soil);paint.push(...north.paint);
  const southEdge=[...crossing.south.slice(0,-1).map(([z,x,y])=>point(x+8.95,y,z)),
    ...motor.map(r=>pos(r,r.left))];
  const northEdge=[...crossing.north.slice(0,-1).map(([z,x,y])=>point(x-8.95,y,z)),...north.inside];
  const divider=freewayMedian(southEdge,northEdge,[
    {from:14624,to:14673.8,lead:38,x:z=>7073+.018*(z-14661.4)-.96*ease(14651,14626,z)},
    {from:mid-9,to:mid+9,lead:32,x:z=>7536.5+.87*(z-mid)},
  ],quad,bridge.walls);
  bendBank(soil);
  return {road,soil,paint,palmFreewayPavement,lamps,arrowGroups,walls:bridge.walls,walks:bridge.walks,walkEnds,curbs:bridge.curbs,divider,
    routes:{exit4West:guide,...bridge.routes,...north.routes}};
}

// The north walk crosses two independent ramps. Keep the bars on the
// actual deck triangles and leave the straight bike conflict strip clear.
function northCrossing(quad:(layer:number,a:P,b:P,c:P,d:P)=>void,walks:Face[],
                       exit:Cross[],east:number) {
  const {rows,near,far}=southLoopThroat(exit[0].y);
  const {z:corner,y:grade,left}=exit.at(-1)!;
  const start=exit[0].z+.55,finish=corner-.35;
  const at=(x:number,z:number,h=0)=>point(x,grade+h,z);
  const mix=(a:P,b:P,t:number,h=0)=>point(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+h,a[2]+(b[2]-a[2])*t);
  const bars=(a:P,b:P,c:P,d:P,count:number)=>{
    for(let i=0;i<count;i++){
      const l=(i+.25)/count,r=(i+.75)/count;
      quad(3,mix(a,b,l,.032),mix(c,d,l,.032),mix(c,d,r,.032),mix(a,b,r,.032));
    }
  };
  // The same sections support the native surface and both concrete LODs.
  const walk=(a:P,b:P,c:P,d:P)=>{
    quad(5,b,d,c,a);
    walks.push([a,b,c,d]);
  };
  const curve=(a:P,b:P,c:P,t:number)=>mix(mix(a,b,t),mix(b,c,t),t);
  const count=Math.round((left-exit[0].right)/1.12);
  // The entrance flare only adds pavement west of the stop line.
  // Keep the zebra bars straight across the entire mouth.
  const right=exit[0].right;
  bars(at(right,start),at(left,start),at(right,finish),at(left,finish),count);
  for(let i=near;i<far;i++)
    bars(rows[i](-1),rows[i](1),rows[i+1](-1),rows[i+1](1),5);

  // Carry the island around the flare, then follow the inside curb back
  // to the north landing. Split each landing at every ramp edge joint.
  const landing=(side:number,a:P,b:P)=>{
    for(let i=near;i<far;i++){
      const from=mix(a,b,(i-near)/(far-near)),to=mix(a,b,(i+1-near)/(far-near));
      const l=rows[i](side),r=rows[i+1](side);
      if(side<0)walk(from,l,to,r);
      else walk(l,from,r,to);
    }
  };
  // The refuge changes direction twice. Trim equal distances on each
  // tangent at a bend, leaving a straight run between the two curves.
  // Swap the longer reach to the outside edge as the turn reverses.
  const turn=(a:P,b:P,c:P,reach:number,n:number)=>{
    const trim=(p:P)=>mix(b,p,reach/Math.hypot(p[0]-b[0],p[2]-b[2]));
    const from=trim(a),to=trim(c);
    return Array.from({length:n+1},(_,i)=>curve(from,b,to,i/n));
  };
  const edge=(a:P,b:P,c:P,d:P,inset:boolean)=>[
    a,...turn(a,b,c,inset?1:2.55,16),...turn(b,c,d,inset?2.04:1.02,10),
  ];
  const front=edge(at(left,corner),at(east,corner,.13),at(east+3.6,15456.42,.1),rows[near](-1),false);
  const rear=edge(at(left,start),at(east-2.1,start,.1),at(east+1.8,15453.96,.1),rows[far](-1),true);
  for(let i=1;i<front.length;i++)walk(front[i-1],front[i],rear[i-1],rear[i]);
  landing(-1,front.at(-1)!,rear.at(-1)!);
  const inner=(i:number)=>rows[i](1,.13*Math.min(1,(near-i)/2));
  const outer=(i:number)=>{
    const [x,y,z]=inner(i);
    return point(x+i*.27,y,z-2.1);
  };
  landing(1,inner(near-1),outer(near-1));
  for(let i=near-1;i>0;i--)walk(inner(i),inner(i-1),outer(i),outer(i-1));

  // Close the wedge between the exit shoulder, the widening avenue and
  // the outside of the loop below the pedestrian refuge.
  const tip=at(east-2.1,15458.5,-.22);
  const bank=[at(front[1][0],corner,-.045),at(east,corner,-.045),at(7395,rows[0](-1)[2],-.045),
    ...rows.slice(0,far+1).map(row=>row(-1,-.22)),at(east-2.1,15453,-.22)];
  for(let i=1;i<bank.length;i++)quad(5,tip,bank[i-1],bank[i],tip);
}
