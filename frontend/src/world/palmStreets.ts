import { inSaturnApproach } from "../worldBuilder/roads/saturnApproach.ts";
import { northExits } from "../worldBuilder/roads/lotExit.ts";
import { saturnPanel } from "./palmSaturnPaint.ts";
import { centerPaint } from "./palmCenterLane.ts";
import { turnsAt, type CenterLane } from "../worldBuilder/roads/centerTurnLane.ts";
import { signalLayers } from "./bayColors.ts";
import { approachPlan } from "../worldBuilder/roads/approachPlan.ts";
import { joinPalmWalks, streetLinks, streetEdgeProfile, streetOpening } from "../worldBuilder/roads/sideStreetFit.ts";
import { streetStandards } from "../worldBuilder/roads/streetSection.ts";
import west from "../../../avenlab-server/src/world/palmWest.json" with { type:"json" };
import walks from "../../../avenlab-server/src/world/palmWalks.json" with { type:"json" };
import { stopAssembly } from "./roadSigns.ts";
import plan from "../../../avenlab-server/src/world/palmStreets.json" with { type:"json" };
import { avenueBrush, samplePalm } from "./palmAvenue.ts";
import { gardenBrush } from "./palmGarden.ts";
import { palmStreetSites } from "./palmStreetSites.ts";
import { streetBlockIndex } from "../worldBuilder/roads/streetBlockStream.ts";

type Row = number[];
type Street = typeof plan.roads[number] & {centerLane?:CenterLane};
type Point = [number,number,number];
type Brush = ReturnType<typeof avenueBrush>;
type Garden = ReturnType<typeof gardenBrush>;
type Part = (g:Brush,full:boolean,plants:Garden,instances:boolean)=>void;
type Register = (x:number,z:number,part:Part)=>void;

// Keep each cross-section in station/offset coordinates. The positive
// offset points east on a street and south on a connecting avenue.
function scheduleStreet(add:Register,street:Street,east:boolean,curb=street) {
  const {rows,lanes,openings}=street;
  const first=rows[0][0], last=rows[rows.length-1][0];
  const at=([s,c,y]:Row,d:number,h:number):Point=>east?[s,y+h,c+d]:[c+d,y+h,s];
  const surface=(r:Row,d:number,h=.036)=>at(r,d,h-r[4]*Math.abs(d));
  const edge=(r:Row,d:number,k:number,h:number)=>at(r,d*(r[3]+k),h-r[4]*r[3]);
  const span=(g:Brush,layer:number,a:Point,b:Point,c:Point,d:Point)=>{
    // Winding differs by axis, but the native triangle diagonal is a-c.
    if((b[2]-a[2])*(c[0]-a[0])>(b[0]-a[0])*(c[2]-a[2])) g.quad(layer,a,b,c,d);
    else g.quad(layer,a,d,c,b);
  };
  const box=(g:Brush,l:number,[x,y,z]:Point,length:number,h:number,w:number)=>
    g.box(l,x,y,z,east?length:w,h,east?w:length);
  const stripe=(g:Brush,l:number,a:Row,b:Row,x:number,u:number,w:number,h=.037)=>
    span(g,l,surface(a,x-w/2,h),surface(a,x+w/2,h),surface(b,u+w/2,h),surface(b,u-w/2,h));
  const edges=[streetEdgeProfile(street,east,-1),streetEdgeProfile(street,east,1)];
  const fit=(r:Row,d:number)=>edges[d<0?0:1](r);
  const band=street.centerLane;
  const paint=band && centerPaint(band,rows,fit,stripe);
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=rows[i],m=(a[0]+b[0])*.5;
    const center=(a[1]+b[1])*.5;
    add(east?m:center,east?center:m,(g,full)=>{
      const mouth=openings.find(([s,w])=>Math.abs(m-s)<w);
      span(g,5,at(a,-a[3],-.60),at(a,a[3],-.60),at(b,b[3],-.60),at(b,-b[3],-.60));
      for(const d of [-1,1]) {
        const lo=(r:Row)=>surface(r,d<0?-r[3]:0,0),hi=(r:Row)=>surface(r,d>0?r[3]:0,0);
        span(g,2,lo(a),hi(a),hi(b),lo(b));
        span(g,5,edge(a,d,0,-.09),edge(a,d,5,-.38),edge(b,d,5,-.38),edge(b,d,0,-.09));
        if(!full)continue;
        if(street.queue && inSaturnApproach(street.queue,m)) {
          if(d<0) saturnPanel(g,a,b,street.queue);
          continue;
        }
        if(band && paint && m>=band.start && m<=band.end) {
          if(d<0)paint.panel(g,a,b);
          continue;
        }
        const open=streetOpening(curb,m,d);
        const left=fit(a,d), right=fit(b,d);
        const dedicated=left.separate && right.separate;
        if(!open) {
          stripe(g,3,a,b,d*left.outside,d*right.outside,.12);
          if(dedicated) {
            stripe(g,3,a,b,d*left.travel,d*right.travel,.125);
            if(Math.min(left.margin,right.margin)>.17)
              stripe(g,3,a,b,d*(left.travel+left.margin),d*(right.travel+right.margin),.095);
            if(!east && lanes===4 && m>14434 && m<14498)
              stripe(g,18,a,b,d*left.cycle,d*right.cycle,streetStandards.bike-.16,.032);
          } else if(left.separate!==right.separate) {
            // Merge the cycle lane into the shoulder before the road narrows.
            stripe(g,3,a,b,d*(left.separate?left.travel:left.outside),d*(right.separate?right.travel:right.outside),.12);
          }
        }
        if(!mouth) {
          stripe(g,4,a,b,d*left.yellow,d*right.yellow,.14);
          if(!east && lanes===4 && d<0)
            stripe(g,10,a,b,0,0,Math.max(.04,2*Math.min(left.yellow,right.yellow)-.24),.055);
        }
        if(lanes===2 && !mouth) continue;
        // Clip dashes at section boundaries, keeping their phase in world metres.
        const period=mouth?4:10;
        for(let s=Math.floor(a[0]/period)*period;s<b[0];s+=period) {
          const x=Math.max(a[0],s),u=Math.min(b[0],s+(mouth?1.9:3.35));
          if(u<=x) continue;
          const p=samplePalm([a,b],x),q=samplePalm([a,b],u);
          if(mouth) {
            if(open && dedicated)
              stripe(g,18,p,q,d*fit(p,d).cycle,d*fit(q,d).cycle,streetStandards.bike-.16,.047);
          } else if(lanes===3) stripe(g,4,p,q,d*1.49,d*1.49,.13);
          else if(fit(q,d).extra>.04) {
            stripe(g,3,p,q,d*fit(p,d).split,d*fit(q,d).split,.14);
          }
        }
      }
    });
  }

  // White cycle stencils on the measured crown. Add double chevrons in
  // shared lanes and keep symbols outside crossings, driveways and flares.
  for(let s=first+31;s<last-14;s+=64) {
    if(street.queue && inSaturnApproach(street.queue,s+3*street.queue.dir)) continue;
    const row=samplePalm(rows,s);
    add(east?s:row[1],east?row[1]:s,(g,full)=>{
      if(!full)return;
      for(const d of [-1,1]) {
        if(curb.openings.some(([mid,w])=>Math.abs(mid-s)<w+10)) continue;
        const f=fit(row,d), dir=east?d:-d;
        if(f.extra>0 && f.extra<1) continue;
        const cycle=f.separate;
        const offset=cycle?f.cycle:((f.extra?f.split:f.yellow)+f.outside)/2;
        const point=(u:number,v:number)=>surface(samplePalm(rows,s+dir*v),d*(offset+u),.055);
        const stroke=(x:number,y:number,u:number,v:number)=>{
          const n=.046/Math.hypot(u-x,v-y),dx=n*(y-v),dy=n*(u-x);
          span(g,3,point(x-dx,y-dy),point(x+dx,y+dy),point(u+dx,v+dy),point(u-dx,v-dy));
        };
        for(const side of [-1,1]) {
          for(let i=0;i<10;i++) {
            const a=i*Math.PI/5,b=(i+1)*Math.PI/5;
            stroke(side*.37+.21*Math.cos(a),-.21+.21*Math.sin(a),side*.37+.21*Math.cos(b),-.21+.21*Math.sin(b));
          }
          if(!cycle) for(const v of [1.04,1.56]) stroke(side*.53,v,0,v+.34);
        }
        stroke(-.37,-.21,-.14,.15);
        stroke(-.37,-.21,0,-.21);
        stroke(0,-.21,-.18,.28);
        stroke(-.28,.28,-.09,.28);
        stroke(-.14,.15,.21,.15);
        stroke(0,-.21,.21,.15);
        stroke(.37,-.21,.14,.38);
        stroke(.14,.38,.33,.38);
      }
    });
  }
  function signal(g:Brush,s:number,d:number,sign:string,turn=false) {
    const arm=samplePalm(rows,s),side=d*(east?1:-1),w=arm[3];
    const base=edge(arm,side,.75,-.45);
    g.post(8,...base,.134,7.54);
    g.mastLight(base[0],base[1]+7.54,base[2],east?0:-side,east?-side:0,base[1]+.45);
    box(g,8,at(arm,side*(w+.75)/2,6.77),.17,.16,w+.75);
    const f=fit(arm,side),count=f.extra>.75?2:1;
    const width=((f.separate?f.travel:f.outside)-f.yellow)/count;
    for(let j=turn?-1:0;j<count;j++) {
      const u=j<0?0:side*(f.yellow+(j+.5)*width);
      box(g,16,at(arm,u,5.32),.14,1.44,.73);
      const point=(along:number,offset:number,h:number):Point=>{
        const p=at(arm,u+offset,h);
        p[east?0:2]-=d*along;
        return p;
      };
      box(g,15,point(.14,0,5.36),.24,1.36,.65);
      for(let k=0;k<3;k++) {
        const y=5.6+.44*k;
        const rim=(t:number)=>point(.27,.15*Math.sin(t),y+.15*Math.cos(t));
        for(let m=0;m<10;m++) g.tri(j<0?(k===2?signalLayers.red:20):k?20:signalLayers.green,point(.27,0,y),rim(m*.62832),rim((m+1)*.62832));
        g.visor(...point(.27,0,y),east?-d:0,east?0:-d);
      }
    }
    const position=at(arm,side*w*.52,7.33);
    position[east?0:2]-=d*.105;
    g.sign({kind:"street",text:sign,position,yaw:east?-d*Math.PI/2:d>0?Math.PI:0,
      width:Math.min(w-.2,Math.max(2.7,sign.length*.35)),height:.81});
  }
  if(band && paint) {
    add(last,rows.at(-1)![1],(g,full)=>{if(full)paint.terminal(g);});
    band.sites.forEach((site,index)=>{
      const {x,z,north,northHalf,southHalf,name}=site;
      const through={forward:lanes/2,backward:lanes/2};
      const controls=approachPlan({north:1,south:1},through,site.signal?"signal":"minor-stop",true);
      const {west,east}=turnsAt(site);
      add(x,z,(g,full)=>{
        if(!full)return;
        paint.junction(g,index);
        for(const {axis,side,rule} of controls.arms) {
          if(axis==="main") {
            if(rule==="signal")signal(g,side>0?east-1:west+1,-side,name.toUpperCase(),true);
            continue;
          }
          const fromNorth=side<0;
          const arm=fromNorth?north:x,half=fromNorth?northHalf:southHalf;
          const radius=samplePalm(rows,x)[3];
          const road=plan.roads.find(r=>r.name===name+(fromNorth?" access":""))!;
          const line=(v:number,t:number):Point=>{
            const [s,c,h,,fall]=samplePalm(road.rows,z+side*(radius+v));
            return [c+side*t,h-Math.abs(t)*fall+.05,s];
          };
          // Inbound right side faces north on the south leg and south
          // on the north leg. The through road at Nestor has no stop.
          span(g,3,line(5,.2),line(5,half-.35),line(5.4,half-.35),line(5.4,.2));
          if(rule==="stop") {
            const post=line(5.4,half+.65);
            stopAssembly(g.sign,post,fromNorth?Math.PI:0,"CORONADO AVE",name.toUpperCase());
          } else {
            // Red for the side arms while both through movements show
            // green. A far-side post clears the staggered entrances.
            const [, ,y]=samplePalm(rows,x);
            const base=arm+side*(half+1),far=z-side*(radius+.8);
            const head=arm+side*half*.52;
            g.post(8,base,y-.25,far,.13,7.1);
            g.box(8,(base+head)/2,y+6.62,far,Math.abs(base-head)+.28,.16,.18);
            g.box(15,head,y+5.26,far,.7,1.42,.24);
            for(let k=0;k<3;k++) {
              const h=y+5.53+k*.44,f=far+side*.14;
              const rim=(i:number)=>[head+.15*Math.cos(i*Math.PI/6),h+.15*Math.sin(i*Math.PI/6),f];
              for(let i=0;i<12;i++)g.tri(k===2?signalLayers.red:20,[head,h,f],rim(i),rim(i+1));
              g.visor(head,h,f,0,side);
            }
            g.sign({kind:"street",text:"CORONADO AVE",position:[(head+base)/2,y+7.08,far+side*.1],
              yaw:fromNorth?Math.PI:0,width:3.9,height:.74});
          }
        }
      });
    });
  }
  for(const [s,half,,,lights] of openings) {
    if(!lights) continue;
    const label=!east?"SOUTHLAND":s<4600?"9TH ST":s<5500?"13TH ST":s<6300?"THERMAL AVE":"SATURN BLVD";
    const row=samplePalm(rows,s);
    add(east?s:row[1],east?row[1]:s,(g,full)=>{
      if(!full)return;
      for(const d of [-1,1]) {
        if(s-d*(half+6)<first || s-d*(half+6)>last) continue;
        const side=east?d:-d;
        const line=(v:number)=>samplePalm(rows,s-d*(half+v));
        const a=line(1),b=line(3.9);
        for(let k=.35;k<a[3]-.35;k+=1.07) for(const dir of [-1,1])
          stripe(g,3,a,b,dir*k,dir*k,.46,.052);
        stripe(g,3,line(4.8),line(5.25),side*a[3]/2,side*a[3]/2,a[3]-.55,.049);
        signal(g,Math.min(last,Math.max(first,s+d*(half+.91))),d,label);
      }
    });
  }
}

// Fit the saved two-lane all-way plan to the Donax / 11th opening.
// Gameplay control choice, independent of any real-world signal survey.
function donaxStop(add:Register) {
  const donax=plan.links.find(r=>r.name==="Donax")!;
  const legs=plan.roads.filter(r=>r.name==="11th");
  const mouth=donax.openings.find(([x,,n,s,signal])=>n && s && !signal &&
    legs.some(r=>r.rows.some(row=>row[1]===x)));
  if(!mouth) return;
  const [x,half,north,south]=mouth;
  const [,z,,radius]=samplePalm(donax.rows,x);
  add(x,z,(g,full)=>{
    if(!full)return;
    for(const {axis,side,rule} of approachPlan({north,south},2,"stop").arms) {
      if(rule!=="stop") continue;
      const main=axis==="main",d=main?-side:side;
      const station=main ? x+side*(half+4.2) : z+side*(radius+4.2);
      const street=main?donax:legs.find(r=>station>=r.rows[0][0] && station<=r.rows[r.rows.length-1][0])!;
      const point=(step:number,edge:boolean)=>{
        const [s,c,y,w,fall]=samplePalm(street.rows,station+side*step);
        const offset=d*(edge?w-.36:.35),h=y-fall*Math.abs(offset)+.04;
        return main?[s,h,c+offset]:[c+offset,h,s];
      };
      g.quad(3,point(0,false),point(.4,false),point(.4,true),point(0,true));
      const [s,c,y,w,fall]=samplePalm(street.rows,station+side*.3);
      const curb=c+d*(w+.61),h=y-w*fall;
      if(main) stopAssembly(g.sign,[s,h,curb],side*Math.PI/2,"11TH ST","DONAX AVE");
      else stopAssembly(g.sign,[curb,h,s],side>0?0:Math.PI,"DONAX AVE","11TH ST");
    }
  });
}

// Approach plates and stop bars belong to their own street block. At
// Palm, paint a right arrow on the inbound lane before the flush apron.
function northStops(add:Register) {
  function stop(r:Street,east:boolean,d:number,across:string,along:string,right=false) {
    const rows=r.rows;
    const s=(d<0?rows[0]:rows.at(-1)!)[0]-d*(right?1:4);
    const side=east?d:-d;
    const [,c,y,w,g]=samplePalm(rows,s);
    add(east?s:c,east?c:s,(brush,full)=>{
      if(!full)return;
      const point=(back:number,lateral:number)=>{
        const [u,v,h,,fall]=samplePalm(rows,s-d*back);
        const a=side*lateral;
        return east?[u,h-Math.abs(a)*fall+.045,v+a]:[v+a,h-Math.abs(a)*fall+.045,u];
      };
      brush.quad(3,point(0,.24),point(.38,.24),point(.38,w-.22),point(0,w-.22));
      const edge=c+side*(w+.67);
      const post=east?[s,y-w*g,edge]:[edge,y-w*g,s];
      stopAssembly(brush.sign,post,east?-d*Math.PI/2:d>0?Math.PI:0,across,along);
      if(right) {
        const p=(u:number,v:number)=>point(u,w/2+v);
        brush.quad(3,p(5,-.6),p(5,-.22),p(2.6,-.22),p(2.6,-.6));
        brush.quad(3,p(2.6,-.6),p(2.6,.45),p(2.21,.45),p(2.21,-.6));
        brush.tri(3,p(3.23,.42),p(2.4,1.42),p(1.57,.42));
      }
    });
  }
  for(const {name,x} of northExits) {
    const arm=plan.roads.find(r=>r.name===name && r.rows.at(-1)![1]===x)!;
    const street=name.toUpperCase()+(name==="Thermal"?" AVE":" ST");
    stop(arm,false,1,"PALM AVE",street,true);
    if(["Alice","Betty","Claire"].includes(name))stop(arm,false,-1,"DORIS ST",street);
  }
  for(const [name,left,right] of [["Carol","THERMAL AVE","SATURN BLVD"],
      ["Calla","FLORENCE ST","13TH ST"],["Cypress","FLORENCE ST","13TH ST"],["Doris","","SATURN BLVD"]]) {
    const link=plan.links.find(r=>r.name===name)!;
    const street=name.toUpperCase()+(name==="Carol" || name==="Doris"?" ST":" AVE");
    if(left)stop(link,true,-1,left,street);
    stop(link,true,1,right,street);
  }
}

export const palmStreetWalks=(links:Street[])=>joinPalmWalks(west,walks,links);

function schedule(trail:boolean,add:Register) {
  for(const r of plan.roads) scheduleStreet(add,r,false);
  const links=streetLinks(trail);
  links.forEach((curb,i)=>scheduleStreet(add,plan.links[i],true,curb));
  const {runs,corners}=trail?walks.side:palmStreetWalks(links);
  function walk(run:Row[],origin?:Row) {
    const low=([x,y,z]:Row)=>[x,y-.51,z];
    for(let i=1;i<run.length;i++) {
      const start=run[i-1],end=run[i];
      add((start[0]+end[0])/2,(start[2]+end[2])/2,g=>{
        const a=run[i-1].slice(0,3),b=run[i].slice(0,3),c=run[i-1].slice(3),d=run[i].slice(3);
        const up=(c[2]-a[2])*(d[0]-a[0])>(c[0]-a[0])*(d[2]-a[2]);
        if(up) g.quad(7,a,c,d,b);
        else g.quad(7,a,b,d,c);
        g.quad(7,c,d,low(d),low(c));
        if(origin) {
          // Flush pedestrian apron on the existing shoulder. Do not add
          // unbacked asphalt or change the installed driveable road edge.
          if(up) g.tri(7,origin,a,b);
          else g.tri(7,origin,b,a);
        } else g.quad(7,a,b,low(b),low(a));
      });
    }
  }
  for(const run of runs) walk(run);
  for(const corner of corners) walk(corner.arc,corner.origin);
  donaxStop(add);
  northStops(add);
  for(const site of palmStreetSites())
    add(site.x,site.z,(g,full,plants,instances)=>{
      if(full || instances)site.draw(g,plants,instances);
    });
}

function draw(parts:Part[],full:boolean,instances:boolean) {
  const g=avenueBrush(),plants=gardenBrush(131675,true);
  for(const emit of parts)emit(g,full,plants,instances);
  const layers=g.finish();
  return [...layers,...plants.finish(layers[0]?.geometry)];
}

// The reference build and the live stream both follow the fitted streets.
export function palmStreets(trail=false) {
  const parts:Part[]=[];
  schedule(trail,(_x,_z,part)=>parts.push(part));
  return draw(parts,true,false);
}

export function palmStreetBlocks(trail=false) {
  const index=streetBlockIndex("palm-streets",draw);
  schedule(trail,index.add);
  return {blocks:index.blocks};
}
