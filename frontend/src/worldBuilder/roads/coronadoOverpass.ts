import {bridgeGrade} from "./coronadoGrades.ts";
import {i5NorthGrade} from "./i5NorthGrade.ts";
import {bearingLimits,deck,deckEdge} from "./coronadoDeck.ts";
import {outerCorners,outerJunction as layout} from "./splitRampIntersection.ts";
import {buildStreetCorner} from "./curbReturn.ts";
import {buildOuterRoad} from "./outerRoad.ts";
import {ease} from "./exitApproach.ts";
import {coronadoCenter} from "./centerTurnLane.ts";
import {samplePalm} from "../../world/palmAvenue.ts";

// Eastbound travel increases X and southward offsets increase Z.
type P=number[];
type Cross={z:number;x:number;y:number;scale:number;right:number;left:number};
type Quad=(layer:number,a:P,b:P,c:P,d:P)=>void;
type Arrow=(at:(left:number,forward:number)=>P,move:string)=>void;
const p=(...xyz:number[])=>xyz.map(x=>Math.round(x*10000)/10000);
const w=coronadoCenter().width;
const westStop=7391.47,centre=15475.615;

// A single storage bay grows out of the divider at each end. Keep the
// cycles on the through side of each entrance after the conflict zone.
export function coronadoProfile(x:number) {
  const west=ease(7488,7443,x),east=ease(7590,7640,x);
  const inside=.20+(w/2-.20)*(west+east);
  // One uninterrupted bicycle lane per side. Keep the extra paved width
  // across the span, narrowing to meet the existing Hollister markings.
  const bicycle=2.65-.525*ease(7410,westStop,x);
  const south=ease(7462,7427,x)*ease(westStop,7395,x);
  const north=ease(7629,7667,x)*ease(7708,7702,x);
  const traffic=inside+2*w;
  const edge=(d:number)=>traffic+bicycle+(d<0?south:north)*(14-traffic-bicycle);
  return {inside,traffic,bicycle,west,east,south,north,edge,
    yellow:(x>=7730?1:west-east)*w/2,cycleLanes:1};
}

export function buildCoronadoOverpass(quad:Quad,arrow:Arrow,motor:Cross[],approach:P[],grade:number,hollisterTangent:number) {
  const walls:P[][]=[],walks:P[][]=[],curbs:P[][]=[],coronadoOverEast:P[]=[],coronadoLoopSouth:P[]=[];
  const level=bridgeGrade(grade);
  const at=(x:number,d:number,h=0)=>p(x,level(x)+h,centre+d);
  const face=(a:P,b:P,c:P,d:P)=>{walls.push([a,b,c],[a,c,d]);};
  const corner=layout.entrance.lanes[0]-12;
  const {west,east,off}=outerCorners;
  const xs=[westStop,hollisterTangent,7395,7400,7406,deck.hollisterLanding,7418,7420,7427,7443,7462,7488,7490,7590,7629,
    7640,7667,7680,deck.outerLanding,corner,west.cap,7702,7708,east.cap,off.cap,7730,7778];
  for(let x=7430;x<7778;x+=5)if(!xs.includes(x))xs.push(x);
  xs.sort((a,b)=>a-b);
  // The eastbound sidewalk starts at the tangent of the Hollister flare,
  // 2.4 m beyond the opposite stop bar. Keep this short seam straight.
  const southEdge=(x:number)=>coronadoProfile(x<=hollisterTangent?westStop:x).edge(1);
  for(let i=1;i<xs.length;i++){
    const a=xs[i-1],b=xs[i],s=coronadoProfile(a),t=coronadoProfile(b);
    for(const layer of [2,5]){
      const h=(x:number)=>layer===2?0:-.42-.70*ease(7440,7470,x)*ease(7630,7600,x);
      quad(layer,at(a,-s.edge(-1),h(a)),at(a,southEdge(a),h(a)),at(b,southEdge(b),h(b)),at(b,-t.edge(-1),h(b)));
    }
    for(const d of [-1,1]){
      // A return takes over at the tangent point on the actual road edge.
      if(d<0 && (a<deck.hollisterLanding || (a>=west.cap && b<=east.cap)) || d>0 && a>=corner && b<=off.cap)continue;
      if(d>0 && a<hollisterTangent)continue;
      const start=d>0?southEdge(a):-s.edge(d),end=d>0?southEdge(b):-t.edge(d);
      const side=(u:number,h:number)=>[at(a,start+d*u,h),at(b,end+d*u,h)];
      const widthA=deckEdge(a,d),widthB=deckEdge(b,d);
      const [l,r]=side(0,.13),u=at(a,start+d*widthA,.13),v=at(b,end+d*widthB,.13);
      quad(5,l,u,v,r);
      const panels=widthA===deck.walk && widthB===deck.walk ? walks : curbs;
      panels.push([l,r,u,v]);
      if(a>=deck.start && b<=deck.end) {
        const inset=widthA-deck.parapet;
        const [bottom,top]=side(inset,.12),[cap,endCap]=side(inset,1.16);
        if(d>0)face(bottom,cap,endCap,top);
        else face(top,endCap,cap,bottom);
      } else if(d>0 && b<=7470) {
        const toe=(x:number,z:number)=>at(x,z+6,(i5NorthGrade(centre)-level(x)) * ease(7420,7470,x)-.1);
        quad(5,u,v,toe(b,end),toe(a,start));
      } else if(d<0 && a>=7600 || d>0 && a>=off.cap) {
        quad(5,u,v,at(b,end+d*7,-1.5),at(a,start+d*7,-1.5));
      }
    }
  }
  // Cast the same median supports and skewed abutments as the visual span.
  for(const d of [-7,0,7]){
    const post=(k:number,h:number)=>p(7536.5+d*.87+.82*Math.cos(k*Math.PI/5),h,centre+d+.82*Math.sin(k*Math.PI/5));
    const top=level(7536.5+d*.87)-1.70;
    for(let i=0;i<10;i++)face(post(i,3.83),post(i,top),post(i+1,top),post(i+1,3.83));
  }
  for(const x of [7475,7597]){
    const [a,b]=bearingLimits(x);
    const seat=(z:number,h:number)=>p(x+.87*z,h,centre+z);
    face(seat(a,3),seat(a,level(x+.87*a)-1.06),seat(b,level(x+.87*b)-1.06),seat(b,3));
  }
  function paintAt(x:number,d:number,h=.032) {
    const k=xs.findIndex(t=>t>=x);
    if(k<=0)return at(x,d,h);
    const a=xs[k-1],b=xs[k];
    return p(x,level(a)+(level(b)-level(a))*(x-a)/(b-a)+h,centre+d);
  }
  function mark(a:number,b:number,lo:number,hi:number,layer=3,width=.14) {
    quad(layer,paintAt(a,lo-width/2),paintAt(a,lo+width/2),paintAt(b,hi+width/2),paintAt(b,hi-width/2));
  }
  for(let i=1;i<xs.length;i++){
    const a=xs[i-1],b=xs[i],s=coronadoProfile(a),t=coronadoProfile(b);
    if(a>=7702 && b<=7730)continue;
    const dash=(u:number,v:number,layer=3,width=.14,period=10,len=3)=>{
      const offset=(x:number)=>u+(v-u)*(x-a)/(b-a);
      for(let x=Math.floor((a-westStop-1)/period)*period+westStop+1;x<b;x+=period){
        const l=Math.max(x,a),r=Math.min(x+len,b);
        if(l+.001<r)mark(l,r,offset(l),offset(r),layer,width);
      }
    };
    for(const d of [-1,1]){
      const y=(c:typeof s)=>c.yellow+d*(.10+.24*(c.west+c.east));
      mark(a,b,y(s),y(t),4);
      dash(d*(s.inside+w),d*(t.inside+w));
      const conflict=d<0?a>=7427&&b<=7462:a>=7629&&b<=7667;
      if(conflict)dash(d*s.traffic,d*t.traffic,3,.14,4,2);
      else mark(a,b,d*s.traffic,d*t.traffic);
      if((d<0?s.south+t.south:s.north+t.north)>0){
        const bike=(q:typeof s,k:number)=>d*(q.traffic+k*q.bicycle);
        if(conflict)dash(bike(s,1)-.10*d,bike(t,1)-.10*d,3,.14,4,2);
        else mark(a,b,bike(s,1)-.10*d,bike(t,1)-.10*d);
        dash(bike(s,.5),bike(t,.5),18,Math.min(s.bicycle,t.bicycle)-.22,conflict?4:2.4,conflict?2:2.3);
      }
    }
    if(b<=7470 || a>=7610 && b<=7702 || a>=7730) {
      const d=b<=7470 || a>=7730?-1:1;
      mark(a,b,d*s.inside,d*t.inside);
    }
  }
  for(const [x,d] of [[7399.47,-1],[7430,-1],[7660,1],[7694,1],[7738,-1]])
    arrow((left,f)=>paintAt(x+d*f,-left*d,.044),"left");
  for(const [x,d] of [[7420,-1],[7680,1]])arrow((left,f)=>paintAt(x+d*f,d*(12.28-left),.044),"right");
  // Keep the island between the two south openings, opposite Outer Rd.
  const streetEdge=coronadoProfile(layout.doubles).edge(-1),exitEdge=coronadoProfile(off.x).edge(1);
  const {outerRoadNorth,outerLamps}=buildOuterRoad(quad,walks,centre-14,centre-streetEdge);
  for(const layer of [2,5]){
    const h=layer===2?0:-.42;
    quad(layer,at(7702,14,h),at(7708,exitEdge,h),at(off.x,exitEdge,h),at(off.x,14,h));
  }
  mark(7701.58,7702,4.68,4.68,3,11.87);
  mark(7730,7730.42,-4.68,-4.68,3,11.87);
  for(let d=-10.5;d<=10.5;d+=1.16)mark(7725.6,7729,d,d,3,.56);
  // Keep the bars inside the curb returns, ahead of the raised nose.
  for(const x of layout.streetCrossing)mark(x-.28,x+.28,-15.85,-15.85,3,2.95);
  for(const x of layout.rampCrossing)mark(x-.28,x+.28,12.55,12.55,3,2.68);
  for(const x of layout.entrance.lanes)arrow((left,f)=>at(x+left,26+f,.044),"through");
  const {island,separator,exit}=layout;
  const lip=(x:number,z:number,h:number)=>at(x,14+z,h);
  // Round the end in short panels backed by the sidewalk collider.
  const edge=(i:number,d:number)=>{
    const t=Math.min(i,6)*Math.PI/12;
    return lip(island+d*separator/2*Math.sin(t),i===7?18:1.2-Math.cos(t),.13);
  };
  for(let i=1;i<=7;i++){
    const a=edge(i-1,-1),b=edge(i,-1),c=edge(i-1,1),d=edge(i,1);
    quad(5,a,b,d,c);
    walks.push([a,b,c,d]);
  }
  const l=layout.entrance.max,r=exit.min;
  for(const [a,b] of [[0,1.2],[1.2,18],[18,30.385]]){
    quad(5,lip(l,a,-.055),lip(r,a,-.055),lip(r,b,-.055),lip(l,b,-.055));
  }
  // The walk ends at the off-ramp tangent. Carry only the bank onward
  // to the first raised cross section in buildNorthExit.
  const end=buildStreetCorner(quad,walks,off,level(off.x),centre+exitEdge,6,1.28);
  const bank=(u:number)=>at(off.x+u,15500-centre,-.07+1.35*u/6);
  quad(5,end.curb,end.back,bank(2.1),bank(0));
  quad(5,end.back,end.toe,bank(6),bank(2.1));

  // Cut the sampled ground between the depressed carriageways as well.
  for(let z=15285;z<15635;z+=14){
    const base=(v:number,u:number)=>p(7553+.87*(v-centre)+u,i5NorthGrade(v)-.9,v);
    quad(5,base(z,-58),base(z+14,-58),base(z+14,26),base(z,26));
  }
  // Run the bank under the narrowed curb up to the actual pavement edge.
  // Keep its outside toe on the existing loop, below the bridge approach.
  const bankEnd=centre-coronadoProfile(deck.start).edge(-1);
  quad(5,p(7412,grade-.06,centre-14),p(deck.start,i5NorthGrade(15460)-.4,15460),p(deck.start,level(deck.start)-3,bankEnd),p(7412,grade-.06,15461));
  const guide=(x:number,d:number)=>{
    if(x<approach.at(-1)![0]) {
      const [,z,y]=samplePalm(approach,x);
      return p(x,y,z+d*w);
    }
    return at(x,d*(coronadoProfile(x).inside+.5*w));
  };
  for(let x=7360;x<=7765;x+=5)coronadoOverEast.push(guide(x,1));
  const coronadoOverWest=coronadoOverEast.map(([x])=>guide(x,-1)).reverse();
  const coronadoUnderSouth=motor.filter(r=>r.z>=15280 && r.z<=15583).map(r=>p(r.x-r.scale*1.825,r.y,r.z));
  for(let x=7500;x>7412;x-=4){
    const {inside}=coronadoProfile(x);
    coronadoLoopSouth.push(at(x,-(inside+1.5*w+(12.28-inside-1.5*w)*ease(7460,7420,x))));
  }
  coronadoLoopSouth.push(...buildSouthLoop(quad,motor,grade));
  return {walls,walks,curbs,outerLamps,routes:{outerRoadNorth,coronadoOverWest,coronadoOverEast,coronadoUnderSouth,coronadoLoopSouth}};
}

type Row=(offset:number,h?:number)=>P;
// The small turn off the avenue and the larger return are tangent. Clip
// every edge at the lip, then transition to the freeway's Z stations.
export function southLoopThroat(grade:number) {
  const rows:Row[]=[],z=15450;
  for(let k=0;k<=9;k++)rows.push((u,h=0)=>{
    const radius=13.45-(u>0?1.835+.965*k/9:2.8)*u;
    const t=Math.asin(Math.min(1,11.615/radius))*(1-k/9);
    return p(7412-radius*Math.cos(t),grade+h,z+radius*Math.sin(t));
  });
  // Both curb cuts and the gap in the edge lines use these pavement joints.
  return {rows,z,near:5,far:7};
}
function buildSouthLoop(quad:Quad,motor:Cross[],grade:number) {
  const {rows,z,near,far}=southLoopThroat(grade);
  const join=motor.find(r=>r.z>=15428)!;
  const r=32.5,x=7431.05;
  const route:P[]=[p(7412,grade,z+13.45)];
  for(let k=1;k<=23;k++)rows.push((u,h=0)=>{
    const radius=r-2.8*u;
    const t=(Math.PI-Math.asin((z-join.z)/radius))*k/23;
    return p(x-radius*Math.cos(t),grade+h-(grade-join.y)*ease(0,113,r*2.38*k/23),z-radius*Math.sin(t));
  });
  const fan=p(7429,10.28,15449),foot=p(7412,grade-.065,centre-14);
  const begin=rows.at(-1)!;
  // On a diagonal roadway the section width is larger than the normal
  // width. Fit the gore to the existing shoulder before sharing an edge.
  const firstMerge=rows.length;
  const strip=motor.filter(m=>m.z>join.z);
  for(const m of strip) {
    const t=ease(join.z,15468.3,m.z),fade=ease(15500,15582,m.z);
    const delta=(m.z-join.z)*1.0;
    const outside=m.right-3.65*(1-fade)*m.scale;
    const y=m.y+(begin(0)[1]-join.y)*ease(15461.6,join.z,m.z);
    const offset=(u:number)=>begin(u)[0]+delta;
    const left=offset(-1)*(1-t)+m.right*t;
    const right=offset(1)*(1-t)+outside*t;
    const centre=(left+right)*.5;
    rows.push((u,h=0)=>p(centre+(right-left)*u*.5,y+h,m.z));
  }
  for(let i=0;i<rows.length;i++){
    const b=rows[i],v=b(0);
    if(v[2]<15468.3)route.push(v);
    else if(v[2]<=15582){
      const m=strip[i-firstMerge]!;
      route.push(p(m.x-m.scale*(10.775-5.3*ease(15482,15557,m.z)),m.y,m.z));
    }
    if(!i)continue;
    const a=rows[i-1];
    for(const layer of [2,5]){
      const h=layer===2?0:-.42;
      quad(layer,a(-1,h),b(-1,h),b(1,h),a(1,h));
    }
    if(v[2]<15468.3 && (i<=near || i>far)) {
      for(const u of [-.67,.67])
        quad(u<0?4:3,a(u-.025,.032),b(u-.025,.032),b(u+.025,.032),a(u+.025,.032));
    }
    if(i<=firstMerge || v[2]<=15468.3)quad(5,fan,a(1,-.065),b(1,-.065),fan);
    if(i<firstMerge){
      quad(5,a(-1,-.065),b(-1,-.065),b(-2,-.64),a(-2,-.64));
    } else {
      const m=strip[i-firstMerge],n=i===firstMerge?join:strip[i-firstMerge-1];
      quad(5,a(-1,-.065),b(-1,-.065),p(m.right,m.y-.065,m.z),p(n.right,n.y-.065,n.z));
    }
    if(i>=firstMerge && v[2]>=15468.3){
      const m=strip[i-firstMerge],n=strip[i-firstMerge-1];
      const boundary=(q:Row,k:Cross,d:number)=>p(q(1)[0]+(1.65+d)*k.scale,k.y+.032,k.z);
      quad(3,boundary(a,n,-.07),boundary(b,m,-.07),boundary(b,m,.07),boundary(a,n,.07));
      quad(5,a(1,-.065),b(1,-.065),p(b(1)[0]-5,m.y-.6,m.z),p(a(1)[0]-5,n.y-.6,n.z));
    }
  }
  const end=rows.find(q=>q(0)[2]>=15468.3)!;
  quad(5,fan,end(1,-.065),p(7470,i5NorthGrade(15460)-.4,15460),foot);
  return route;
}
