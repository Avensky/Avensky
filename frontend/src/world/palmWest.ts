import { californiaSignals } from "./californiaSignals.ts";
import { delawareMarkings } from "./delaware.ts";
import { saturnApproaches } from "./palmSaturnSignals.ts";
import west from "../../../avenlab-server/src/world/palmWest.json" with { type:"json" };
import { saturnArm } from "./palmSaturnPaint.ts";
import { stopAssembly } from "./roadSigns.ts";
import { palmJunction } from "../worldBuilder/roads/approachPlan.ts";
import { controlFixture } from "../worldBuilder/roads/roadProfiles.ts";
import { elevation } from "./palmNorthGarden.ts";
import { palmExits, reserveExit } from "../worldBuilder/roads/lotExit.ts";
import { keepsPalmMedian } from "../worldBuilder/roads/palmAccess.ts";
import { palmDivider, palmEarlyBays, palmPocket } from "../worldBuilder/roads/palmMedians.ts";
import { palmStops } from "./palmStops.ts";
import { avenueBrush, glyphs, guide, roadArrow, samplePalm } from "./palmAvenue.ts";
import { forkApproach, palmFork } from "../worldBuilder/roads/palmFork.ts";
import { gardenBrush } from "./palmGarden.ts";
import { westSection } from "./palmWestSurface.ts";
import { palmNinth, palmSection, streetStandards } from "../worldBuilder/roads/streetSection.ts";
import { curbParking } from "../worldBuilder/roads/curbParking.ts";
import { palmTurn, westBayWidth, westHalfWidth, westShift } from "../worldBuilder/roads/palmWest.ts";

type P=number[];
type Brush=ReturnType<typeof avenueBrush>;
const {sections}=west;
const junctions=west.junctions.map(j=>palmJunction({...j,
  california:j.name==="Saturn"?saturnApproaches(j.x):undefined,
}));
const at=(r:P,z:number,h=0)=>[r[0],r[1]-Math.abs(z-r[2])*r[7]+h,z];
const edge=(r:P,d:number)=>d<0?r[3]:r[4];
const move=([x,y,z]:P,dz:number,dy:number)=>[x,y+dy,z+dz];
const point=(x:number,z:number,h=.035)=>at(westSection(x),z,h);

export function onPalmWest(x:number,z:number) {
  if(x<4199 || x>6515.636 || z<14520 || z>14765) return false;
  if(x>=sections[0][0]) {
    const [,,,n,s]=westSection(x);
    if(z>=n && z<=s) return true;
  }
  // Side streets and the one-way beach branch taper independently.
  return west.deck.some(([a,b,c])=>{
    const side=(p:P,q:P)=>(q[2]-p[2])*(x-p[0])-(q[0]-p[0])*(z-p[2]);
    return side(a,b)>=-1e-5 && side(b,c)>=-1e-5 && side(c,a)>=-1e-5;
  });
}

function pavement(g:Brush) {
  for(const [a,b,c] of west.deck) g.tri(2,a,b,c);
  for(const [a,b,c] of west.soil) g.tri(5,a,b,c);
  for(let i=1;i<sections.length;i++) {
    const a=sections[i-1],b=sections[i];
    const center=at(b,b[2]);
    g.tri(2,at(a,a[3]),at(a,a[2]),center);
    let curb=at(a,a[3]);
    for(const p of west.northSplits) if(p[0]>a[0] && p[0]<b[0]) {
      g.tri(2,curb,center,p);
      curb=p;
    }
    g.tri(2,curb,center,at(b,b[3]));
    g.quad(2,at(a,a[2]),at(a,a[4]),at(b,b[4]),center);
    const bed=(r:P,k:number)=>[r[0],r[1]-.65,r[k]];
    g.quad(5,bed(a,3),bed(a,4),bed(b,4),bed(b,3));
    for(const d of [-1,1]) {
      const p=at(a,edge(a,d)),q=at(b,edge(b,d));
      // Keep the same diagonal as the native shoulder on both sides.
      const u=move(p,0,-.09),v=move(q,0,-.09),w=move(q,8*d,-.38),t=move(p,8*d,-.38);
      if(d>0) g.quad(5,u,t,w,v);
      else g.quad(5,u,v,w,t);
    }
  }
}

// Two lanes continue onto the Strand. Both westbound lefts cross to Beach.
function markings(g:Brush) {
  const green=18, white=3, yellow=4;
  const ramp=(x:number)=>Math.min(1,Math.max(0,(x-4300)/80));
  for(let i=Math.floor(sections[0][0]/2)*2;i<6497;i+=2) {
    const x=Math.max(sections[0][0],i),u=Math.min(6497,i+2),a=westSection(x),b=westSection(u),m=(x+u)*.5;
    const cross=junctions.find(j=>j.name!=="Delaware" && Math.abs(m-j.x)<j.half+3);
    const fork=m>palmFork.opening[0] && m<palmFork.opening[1];
    function band(layer:number,l:number,r:number,w:number,h=.034) {
      g.quad(layer,at(a,l-w/2,h),at(a,l+w/2,h),at(b,r+w/2,h),at(b,r-w/2,h));
    }
    for(const d of [-1,1]) {
      const shift=(r:P)=>d<0?westShift(r[0]):0;
      const lane=(r:P,k:number)=>r[2]+d*(palmSection.edge(k)+shift(r));
      const mouth=cross && (d>0?cross.south:cross.north);
      // Keep the westbound bike lane against the outer curb through the
      // Strand taper, outside the two continuing lanes.
      const cycle=(r:P)=>d<0 && r[0]<4400?r[3]+palmSection.shoulder:lane(r,2)+d*palmSection.laneWidth*ramp(r[0]);
      const split=d>0 && fork;
      const driveway=palmExits.some(e=>e.side===d && Math.abs(m-e.x)<e.width/2+e.radius);
      const right=palmFork.right;
      if(d<0 && m>right.rejoin && m<right.crossover) {
        // The outer shoulder becomes a right-only slip at Delaware. Break
        // the bike buffer for the crossover and leave the island clear.
        if(m>right.exit) {
          if(m<right.full || x%4===0) band(white,cycle(a),cycle(b),.14);
          if(m>right.full && x%4===0)
            band(green,cycle(a)-1.42,cycle(b)-1.42,streetStandards.bike,.047);
        }
      } else if(!mouth && !split && !driveway) {
        const turn=d>0 && m>=palmTurn.start && m<palmTurn.lip;
        const outside=(r:P)=>d<0 && r[0]>=4400 ? r[2]-shift(r)-palmSection.bikeOutside :
          turn ? r[2]+palmSection.bikeOutside : edge(r,d)-d*.42;
        // Cross the bicycle lane once, where the right-turn lane opens.
        if(turn) {
          band(white,a[4]-.29,b[4]-.29,.12);
          if(m<palmTurn.full && x%4===0)
            band(green,cycle(a)+1.53,cycle(b)+1.53,streetStandards.bike,.047);
        }
        band(white,outside(a),outside(b),.11);
        band(white,cycle(a),cycle(b),.14);
        band(white,cycle(a)+d*palmSection.buffer,cycle(b)+d*palmSection.buffer,.095);
      } else if(x%4===0) band(green,cycle(a)+d*1.42,cycle(b)+d*1.42,streetStandards.bike,.047);
      // Continue the through-lane dashes past a right-in/right-out stop.
      // Keep the normal break at the Thermal signal.
      if(fork || (cross && (!keepsPalmMedian(cross.name) || cross.profile.control==="signal"))) continue;
      if(d<0 && m<palmNinth.crossing) {
        const start=forkApproach(a),end=forkApproach(b);
        if(x%10<3) band(white,start.through,end.through,.14);
        if(m>palmNinth.full) {
          // The merged lane serves the bus and loading pads. Close it
          // gradually as a new left opens on the opposite side of Palm.
          if((m<=palmNinth.merge || x%4===0) && start.outer-cycle(a)>.15)
            band(white,start.outer,end.outer,.14);
          if(m<palmNinth.shift && x%4===0 && lane(b,0)-end.split>.2)
            band(white,start.split,end.split,.14);
        } else if(m>palmFork.opening[1]) {
          band(white,start.split,end.split,.14);
          if(m<palmFork.full) band(white,start.turn,end.turn,.14);
        }
      } else if(x%10<3) {
        band(white,lane(a,1),lane(b,1),.135);
        if(m>4315) band(white,lane(a,2),lane(b,2),.14);
      }
      // The unpainted concrete curb separates traffic. Delineate the
      // auxiliary lane only where there is room beside the through lane.
      if(palmPocket(m,d)>0 && !palmEarlyBays.some(j=>j.dir===d && (j.x-m)*d>=0 && (j.x-m)*d<=j.reach))
        band(white,lane(a,0),lane(b,0),.14);
    }
  }
  // Dash the lane entry and draw a continuous white line from the exact
  // full-width station up to the signal bar or unsignalized median nose.
  for(const {x,dir,reach,taper,half} of palmEarlyBays) {
    const site=junctions.find(j=>j.x===x)!;
    const end=site.profile.control==="signal"?site.half+5.5:half;
    const stripe=(s:number,w:number)=>{
      const u=x-dir*s;
      return point(u,westSection(u)[2]+dir*(palmSection.edge(0)+w),.034);
    };
    const draw=(a:number,b:number)=>g.quad(white,stripe(a,-.07),stripe(b,-.07),stripe(b,.07),stripe(a,.07));
    const full=reach-taper;
    for(let s=full+2;s<reach;s+=4)draw(s,Math.min(s+2,reach));
    for(let s=end;s<full;s+=2)draw(s,Math.min(s+2,full));
  }
  for(const mark of palmFork.arrows) {
    const {lanes}=forkApproach(westSection(mark));
    lanes.forEach(({move},i)=>roadArrow(g,(s,d)=>{
      const x=mark-s;
      return point(x,forkApproach(westSection(x)).lanes[i].center-d,.052);
    },move==="beach"?-1:0));
  }
  // Aim the Ninth merge into the lane to its left before the bus berth.
  roadArrow(g,(s,d)=>{
    const x=palmNinth.merge+4-s;
    return point(x,forkApproach(westSection(x)).curb!.center+.4*s-d,.052);
  },0);
  roadArrow(g,(s,d)=>{
    const x=palmFork.right.arrow-s;
    return point(x,forkApproach(westSection(x)).curb!.center-d,.052);
  },1);
  // Eastbound right-only arrows follow the installed crossfall.
  for(const x of [5883,5910]) {
    const p=(a:number,b:number)=>point(x+a,westSection(x+a)[2]+westHalfWidth+1.65+b,.052);
    g.quad(white,p(-2,-.48),p(-2,-.17),p(1,-.17),p(1,-.48));
    g.quad(white,p(.69,-.17),p(.69,.24),p(1,.24),p(1,-.17));
    g.tri(white,p(.15,.24),p(.845,1.11),p(1.54,.24));
  }
  for(let i=1;i<west.beach.length;i++) {
    const a=west.beach[i-1],b=west.beach[i];
    if(b[0]>4284) break;
    for(const d of [-1,1]) {
      const p=(r:P,j:number)=>[r[0],r[d<0?1:3]+.046,r[d<0?2:4]-d*.47+j];
      g.quad(d<0?4:3,p(a,-.075),p(a,.075),p(b,.075),p(b,-.075));
    }
    // The two lanes share a one-way deck after clearing the grass gore.
    // Do not extend its divider across eastbound Palm.
    if(b[0]<=palmFork.receiving) {
      const p=([x,y,n,h,s]:P,d:number)=>[x,(y+h)/2+.046,(n+s)/2+d];
      for(let x=Math.floor(a[0]/10)*10;x<b[0];x+=10) {
        const lo=Math.max(a[0],x),hi=Math.min(b[0],x+3.35);
        if(hi<=lo) continue;
        const u=samplePalm([a,b],lo),v=samplePalm([a,b],hi);
        g.quad(white,p(u,-.07),p(u,.07),p(v,.07),p(v,-.07));
      }
    }
  }
  for(const {name,x,z,half,north,south,profile} of junctions) {
    if(name==="Delaware") continue; // The slip, island and fork share a fitted approach.
    for(const dir of [-1,1]) {
      const length=dir>0?south:north;
      if(!length) continue;
      if(name==="Saturn") {
        saturnArm(g,west.deck,x,dir);
        continue;
      }
      const origin=westSection(x),start=edge(origin,dir);
      const lip=at(origin,start)[1], end=name==="9th" && dir>0?14715.387:z+dir*length;
      const last=name==="9th" && dir>0?3.74:origin[1]-.14-.009*length;
      const line=(s:number,k:number)=>[x+k,lip+(last-lip)*s+.043,start+(end-start)*s];
      for(const d of [-1,1]) {
        const k=d*(name==="9th"?1.6:.15);
        g.quad(yellow,line(.19,k-.065),line(.19,k+.065),line(1,k+.065),line(1,k-.065));
      }
    }
    for(const dir of [-1,1]) {
      if(name==="Saturn" && dir<0) continue; // existing westbound station
      const stop=x-dir*(half+5.5),c=westSection(stop)[2];
      const p=(s:number,d:number)=>point(stop+dir*s,c+dir*d,.049);
      const station=stop-dir*9;
      const left=palmPocket(station,dir)===1;
      if(left) {
        // Repeat the arrow in the long queue, once the full bay exists.
        const arrows=[station];
        if(palmPocket(station-dir*44,dir)===1)arrows.push(station-dir*40);
        for(const mark of arrows)roadArrow(g,(s,d)=>{
          const u=mark+dir*s;
          return point(u,westSection(u)[2]+dir*(palmSection.edge(-.5)+d+(dir<0?westShift(u):0)),.05);
        });
      }
      if(profile.control!=="signal") continue;
      const inside=left?palmSection.edge(-1):palmSection.edge(0);
      g.quad(white,p(-.36,inside),p(-.36,14),p(0,14),p(0,inside));
      const clear=keepsPalmMedian(name)?palmSection.edge(0):0;
      for(let k=-15;k<=15;k++) {
        if(k<clear && k+.46 > -clear) continue;
        g.quad(white,p(1,k),p(1,k+.46),p(3.75,k+.46),p(3.75,k));
      }
      if(name==="16th" && dir===1) {
        const outside=westHalfWidth+palmSection.laneWidth;
        g.quad(white,p(-.36,westHalfWidth),p(-.36,outside),p(0,outside),p(0,westHalfWidth));
        for(let k=16;k<=20;k++) g.quad(white,p(1,k),p(1,k+.46),p(3.75,k+.46),p(3.75,k));
      }
    }
  }
}

// Test complete bays on the installed eight-metre parking grid.
export function palmParkingBays() {
  const reserved:[number,number][]=[
    ...palmExits.filter(e=>e.side===-1).map(reserveExit),
    ...junctions.map(({x,half}):[number,number]=>[x-half-8,x+half+8]),
    ...[...palmStops.bus.west,...palmStops.loading.west].map(({x}):[number,number]=>[x-11,x+11]),
  ];
  const full=(x:number)=>{
    const [,,centre,curb]=westSection(x);
    return centre-westShift(x)-westHalfWidth-curb>=westBayWidth-.05;
  };
  const sites=[];
  for(let x=4568;x+8<=6486;x+=8) {
    if(!full(x) || !full(x+8) || reserved.some(([a,b])=>a<x+8 && b>x)) continue;
    const [bay]=curbParking(palmSection.side(-1).mode,1,westHalfWidth,x,x+8,reserved);
    if(bay) sites.push({start:x,end:x+8,station:bay.z});
  }
  return sites;
}
function westParking(g:Brush) {
  const mark=(x:number,t:number)=>{
    const row=westSection(x);
    return at(row,row[3]+t,.044);
  };
  const ends=new Set(palmParkingBays().flatMap(({start,end})=>[start,end]));
  for(const x of ends) {
    const t=westBayWidth-.16;
    g.quad(3,mark(x-.055,.24),mark(x-.055,t),mark(x+.055,t),mark(x+.055,.24));
    g.quad(3,mark(x-.55,t),mark(x-.55,t+.11),mark(x+.55,t+.11),mark(x+.55,t));
  }
}

function stopText(g:Brush,layer:number,text:string,face:(a:number,b:number)=>P) {
  [...text].forEach((char,i)=>{
    const left=6*i-(6*text.length-1)/2;
    glyphs[char].forEach((bits,row)=>{
      for(let k=0;k<5;k++) if(bits&(16>>k)) {
        const a=left+k;
        while(k<4 && bits&(16>>(k+1))) k++;
        const b=left+k+1;
        g.quad(layer,face(a,row),face(a,row+1),face(b,row+1),face(b,row));
      }
    });
  });
}

// The signs, curb paint and practice controller all use the same stop.
function stopSigns(g:Brush) {
  for(const route of Object.values(palmStops)) for(const stops of Object.values(route)) {
    for(const {x, direction:d, zone} of stops) {
      const bus=zone==="bus", color=bus?18:16, text=bus?"BUS":"LOAD";
      const u=x+4*d, r=westSection(u), z=edge(r,d)+d*1.05, h=at(r,z)[1]+.13;
      g.box(8,u,h,z,.10,2.30,.10);
      g.box(15,u,h+2.25,z,.10,.85,1.54);
      g.quad(color,[u-d*.057,h+2.29,z-.73],[u-d*.057,h+3.06,z-.73],
        [u-d*.057,h+3.06,z+.73],[u-d*.057,h+2.29,z+.73]);
      const scale=.057;
      const face=(a:number,b:number)=>[u-.063*d,h+2.85-b*scale,z+d*a*scale];
      stopText(g,bus?17:15,text,face);
      if(d<0 && forkApproach(westSection(x)).curb?.move==="stop")
        stopText(g,3,text,(col,row)=>{
          const station=x+(row-3.5)*.46;
          return point(station,forkApproach(westSection(station)).curb!.center-col*.12,.052);
        });
      // Follow the sidewalk lip instead of painting over the bike buffer.
      const mark=(row:P,t:number)=>at(row,edge(row,d)+d*t,.15);
      let a=westSection(x-9);
      for(let i=-6;i<=9;i+=3) {
        const b=westSection(x+i);
        g.quad(color,mark(a,0),mark(a,.36),mark(b,.36),mark(b,0));
        a=b;
      }
    }
  }
}

// Read the right pavement edge where the pole will stand. Several
// approaches taper before the first crosswalk, including 9th and Saturn.
function sideFixtures(g:Brush,j:typeof junctions[number],d:-1|1,stop:boolean,text:string) {
  const {x,half}=j;
  const curb=edge(westSection(x+d*half),d),z=curb+d*5.3;
  const lip=west.deck.flatMap(triangle=>triangle.flatMap(([u,,v],i)=>{
    const [p,,q]=triangle[(i+1)%3];
    if(v===q || z<Math.min(v,q) || z>Math.max(v,q)) return [];
    const offset=d*(u+(p-u)*(z-v)/(q-v)-x);
    return offset>0 && offset<half+1 ? [offset] : [];
  }));
  const width=Math.max(...lip);
  if(!Number.isFinite(width)) return;
  const bar=(distance:number,delta:number)=>{
    const u=x+d*distance,v=z+d*delta;
    return [u,elevation(west.deck,u,v)+.042,v];
  };
  const inside=.38,lane=width*.48;
  g.quad(3,bar(inside,-.35),bar(inside,.05),bar(width-.32,.05),bar(width-.32,-.35));
  if(keepsPalmMedian(j.name)) roadArrow(g,(s,right)=>bar(lane+right,6-s),1);

  const yaw=d<0?Math.PI:0;
  const {base}=controlFixture([0,d],2*width,2*(5.3+1),stop?"stop":"signal");
  const u=x+base[0],ground=elevation(west.soil,u,z);
  if(!Number.isFinite(ground)) return;
  if(stop) {
    stopAssembly(g.sign,[u,ground,z],yaw,"PALM AVE",text);
  } else {
    const h=ground+6.95,center=x+d*lane;
    g.post(8,u,ground-.15,z,.12,7.31);
    g.mastLight(u,ground+7.16,z,-d,0,ground);
    g.box(8,(x+u)/2,h,z,Math.abs(x-u),.16,.16);
    g.box(16,center,h-1.52,z,.76,1.55,.12);
    g.box(15,center,h-1.48,z+d*.18,.68,1.47,.26);
    for(let k=0;k<3;k++) {
      const level=h-1.23+.46*k;
      g.visor(center,level,z+d*.32,0,d);
      const p=(i:number)=>[center+.16*Math.cos(i*Math.PI/6),level+.16*Math.sin(i*Math.PI/6),z+d*.32];
      g.lens(x,false,k,layer=>{
        for(let i=0;i<12;i++) g.tri(layer,[center,level,z+d*.32],p(i),p(i+1));
      });
    }
    g.sign({kind:"street",position:[center,h+.44,z+d*.09],yaw,width:3.25,height:.84,text:"PALM AVE"});
  }
}

// At a divided approach the inner head hangs from the median, the
// outer head from the sidewalk. Each arm rises and levels at its signal.
function sweptSignal(g:Brush,x:number,y:number,start:number,end:number) {
  const ring=(i:number,k:number)=>{
    const t=i/14,a=k*Math.PI/4,r=.104-.05*t;
    return [x+r*Math.cos(a),y+7.48-2.05*(1-t)**2+r*Math.sin(a),start+(end-start)*t];
  };
  for(let i=0;i<14;i++)for(let j=0;j<8;j++)
    g.quad(8,ring(i,j),ring(i+1,j),ring(i+1,j+1),ring(i,j+1));
}

function streetLife(g:Brush) {
  const garden=gardenBrush(75009,true);
  for(const j of junctions) {
    const {name,x,y,half}=j;
    if(j.rightOnly) {
      const u=x-half-.85,v=westSection(x-half)[3]-6;
      stopAssembly(g.sign,[u,elevation(west.soil,u,v),v],Math.PI,"PALM AVE",name.toUpperCase()+" ST");
      continue;
    }
    if(j.masts) {
      for(const approach of j.masts)californiaSignals(g,x,approach);
      continue;
    }
    const text=name.toUpperCase()+(name==="Thermal"?" AVE":" ST");
    for(const {axis,side,rule} of j.arms) {
      if(axis==="side") {
        sideFixtures(g,j,side,rule==="stop",text);
        continue;
      }
      if(rule!=="signal") continue;
      const d=side===1 ? -1 : 1;
      const divided=name==="16th" && d<0;
      const u=x+d*(half+(divided?10:3.25)),r=westSection(u),z=edge(r,d)+d*.85;
      const pole=(palmDivider(u,r[2],-1)+palmDivider(u,r[2],1))/2;
      if(divided) {
        const floor=at(r,pole,.14)[1];
        g.post(8,u,floor-.04,pole,.124,y+7.66-floor);
        g.mastLight(u,y+7.62,pole,0,-1,floor,true);
        g.post(8,u,y-.5,z,.14,6.15);
        sweptSignal(g,u,y,pole,r[2]-7.3);
        sweptSignal(g,u,y,z,r[2]-12.15);
      } else {
        g.post(8,u,y-.5,z,.14,8.12);
        g.mastLight(u,y+7.62,z,0,-d,at(r,z,0)[1]);
        g.box(8,u,y+7.4,(z+r[2])/2,.18,.18,Math.abs(z-r[2]));
      }
      for(const lane of divided?[7.3,12.15]:[5.1,12.15]) {
        const center=r[2]+d*lane;
        g.box(8,u,y+7.26,center,.09,.23,.1);
        g.box(16,u,y+5.75,center,.15,1.57,.72);
        g.box(15,u-d*.14,y+5.79,center,.23,1.49,.64);
        for(let k=0;k<3;k++) {
          const h=y+6.06+.46*k,at=(t:number)=>[u-d*.27,h+.161*Math.cos(t),center+.161*Math.sin(t)];
          g.visor(u-d*.27,h,center,-d,0);
          g.lens(x,true,k,layer=>{
            for(let j=0;j<10;j++) g.tri(layer,[u-d*.27,h,center],at(j*.62832),at((j+1)*.62832));
          });
        }
      }
      if(divided)guide(g,u+.04,y+4.4,pole,d,3.3,text,0);
      else guide(g,u,y+7.55,r[2]+d*8.4,d,7.5,text,0);
    }
  }
  const sign=westSection(palmFork.gantry);
  g.post(8,sign[0],sign[1]-.6,sign[3]-.65,.17,8.85);
  g.box(8,sign[0],sign[1]+7.93,sign[2]-9.3,.23,.2,18.7);
  const {lanes}=forkApproach(sign);
  for(const i of [0,2]) {
    const a=lanes[i],b=lanes[i+1];
    guide(g,sign[0]+.175,sign[1]+6.22,(a.center+b.center)/2,-1,
      a.width+b.width-.16,a.move==="strand"?"SILVER STRAND":"BEACH",2);
  }
  const stops=Object.values(palmStops).flatMap(route=>[...route.east,...route.west]);
  for(let x=4230,i=0;x<6486;x+=21,i++) {
    const d=i%2?1:-1;
    if(junctions.some(j=>Math.abs(j.x-x)<j.half+7) || (d>0 && x<4328)) continue;
    const clear=(u:number,pad:number)=>!palmExits.some(e=>{
      const [lo,hi]=reserveExit(e);
      return d===e.side && u>=lo-pad && u<=hi+pad;
    });
    const r=westSection(x),z=edge(r,d),h=at(r,z)[1];
    if(clear(x,.4) && Math.abs(x-palmFork.gantry)>3 && !stops.some(stop=>d===stop.direction && Math.abs(x-stop.x-4*d)<3))
      g.lamp(x,h+.085,z+.64*d,0,-d);
    const wet=x>5510 && x<5890;
    if(!wet && clear(x,1)) garden.palm([x,h-.26,z+d*4.9],5.9+garden.random()*3.9);
    for(const u of [-2,1.9,4]) {
      const p:[number,number,number]=[x+u,h-.31,z+d*(3.8+garden.random()*2.45)];
      if(x===4881 && u===4) p[2]+=.32; // Clear the 11th Street landing.
      if(wet || u===4) {
        const size=.72+garden.random()*.51;
        if(clear(x+u,1.4))garden.agave(p,size);
      } else {
        const size=.62+garden.random()*.55;
        if(clear(x+u,1.4))garden.bush(p,size,i%3===1);
      }
    }
  }
  return garden.finish();
}

export function palmWest() {
  const g=avenueBrush();
  pavement(g);
  markings(g);
  delawareMarkings(g);
  westParking(g);
  stopSigns(g);
  const plants=streetLife(g);
  return [...g.finish(),...plants];
}
