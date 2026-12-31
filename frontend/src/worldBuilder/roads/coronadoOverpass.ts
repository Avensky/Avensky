import {outerJunction as layout} from "./splitRampIntersection.ts";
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

export function buildCoronadoOverpass(quad:Quad,arrow:Arrow,motor:Cross[],approach:P[],grade:number) {
  const walls:P[][]=[],walks:P[][]=[],coronadoOverEast:P[]=[],coronadoLoopSouth:P[]=[];
  const level=(x:number)=>grade+(12.35-grade)*ease(7420,7490,x)-1.60*ease(7590,7680,x);
  const at=(x:number,d:number,h=0)=>p(x,level(x)+h,centre+d);
  const face=(a:P,b:P,c:P,d:P)=>{walls.push([a,b,c],[a,c,d]);};
  const corner=layout.entrance.lanes[0]-12;
  const xs=[westStop,7395,7400,7406,7412,7418,7420,7427,7443,7462,7488,7490,7590,7629,
    7640,7667,7680,corner,7694,7698,7702,7708,7725,7730,7778];
  for(let x=7430;x<7778;x+=10)if(!xs.includes(x))xs.push(x);
  xs.sort((a,b)=>a-b);
  for(let i=1;i<xs.length;i++){
    const a=xs[i-1],b=xs[i],s=coronadoProfile(a),t=coronadoProfile(b);
    for(const layer of [2,5]){
      const h=(x:number)=>layer===2?0:-.42-.70*ease(7440,7470,x)*ease(7630,7600,x);
      quad(layer,at(a,-s.edge(-1),h(a)),at(a,s.edge(1),h(a)),at(b,t.edge(1),h(b)),at(b,-t.edge(-1),h(b)));
    }
    for(const d of [-1,1]){
      // Match the ends of the returns at the two corners. The cap and
      // the bridge sidewalk meet on a single transverse section.
      const sidewalk=(x:number,q:typeof s)=>{
        const extra=d<0?ease(7694,7698,x)*ease(7730,7725,x):x>=7725?ease(7730,7725,x):0;
        return d*(q.edge(d)+(14-q.edge(d))*extra);
      };
      const start=sidewalk(a,s),end=sidewalk(b,t);
      if(d<0 && (b===7698 || a===7725) || d>0 && a===7725) {
        for(const k of [2,5]){
          const h=k===2?0:-.42;
          quad(k,at(a,d*s.edge(d),h),at(a,start,h),at(b,end,h),at(b,d*t.edge(d),h));
        }
      }
      if(d<0 && (a<7412 || (a>=7698 && b<=7725)) || d>0 && a>=corner && b<=7725)continue;
      const side=(u:number,h:number)=>[at(a,start+d*u,h),at(b,end+d*u,h)];
      const [l,r]=side(0,.13),[u,v]=side(2.1,.13);
      quad(5,l,u,v,r);
      walks.push([l,r,u,v]);
      if(a>=7470 && b<=7600) {
        const [bottom,top]=side(1.87,.12),[cap,endCap]=side(1.87,1.16);
        if(d>0)face(bottom,cap,endCap,top);
        else face(top,endCap,cap,bottom);
      } else if(d>0 && b<=7470) {
        const toe=(x:number,z:number)=>at(x,z+6,4.53+(level(x)-4.63)*ease(7470,7420,x)-level(x));
        quad(5,u,v,toe(b,end),toe(a,start));
      } else if(d<0 && a>=7600 || d>0 && a>=7725) {
        quad(5,u,v,at(b,end+d*7,-1.5),at(a,start+d*7,-1.5));
      }
    }
  }
  // Cast the same median supports and skewed abutments as the visual span.
  for(const d of [-7,0,7]){
    const post=(k:number,h:number)=>p(7536.5+d*.87+.82*Math.cos(k*Math.PI/5),h,centre+d+.82*Math.sin(k*Math.PI/5));
    for(let i=0;i<10;i++)face(post(i,3.83),post(i,10.65),post(i+1,10.65),post(i+1,3.83));
  }
  for(const x of [7475,7597]){
    const d=x<7500?11.52:-11.52;
    const seat=(z:number,h:number)=>p(x+.87*z,h,centre+z);
    face(seat(-d,3),seat(-d,11.29),seat(d,11.29),seat(d,3));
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
  const {outerRoadNorth,outerLamps}=buildOuterRoad(quad,walks,centre-14);
  for(const layer of [2,5]){
    const h=layer===2?0:-.42;
    quad(layer,at(7698,-11.025,h),at(7725,-11.025,h),at(7725,-14,h),at(7698,-14,h));
    quad(layer,at(7702,14,h),at(7708,11.025,h),at(7725,11.025,h),at(7725,14,h));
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
  // The right-hand exit movement follows a rounded corner. End the
  // sidewalk at the crossing rather than extending it down the ramp.
  const radius=7725-exit.max;
  const arc=(t:number,w:number,h:number)=>lip(7725-(radius-w)*Math.sin(t),radius-(radius-w)*Math.cos(t),h);
  for(let i=0;i<10;i++){
    const a=i*Math.PI/20,b=(i+1)*Math.PI/20;
    for(const k of [2,5]){
      const h=k===2?0:-.42,root=lip(exit.max,0,h);
      quad(k,root,arc(a,0,h),arc(b,0,h),root);
    }
    const u=arc(a,0,.13),v=arc(b,0,.13),m=arc(a,2.1,.13),n=arc(b,2.1,.13);
    walks.push([u,v,m,n]);
    quad(5,u,v,n,m);
  }
  quad(5,lip(exit.max,radius,-.06),lip(exit.max,11,-.06),lip(7727,11,-.46),lip(7727,radius,-.06));
  quad(5,lip(7725,0,-.06),lip(7725,radius,-.06),lip(7727,radius,-.06),lip(7727,0,-.06));

  // Cut the sampled ground between the depressed carriageways as well.
  for(let z=15285;z<15635;z+=14){
    const base=(v:number,u:number)=>p(7553+.87*(v-centre)+u,3.88,v);
    quad(5,base(z,-58),base(z+14,-58),base(z+14,26),base(z,26));
  }
  // Tie the inside of the loop into the bridge embankment.
  quad(5,p(7412,grade-.06,centre-14),p(7470,7.4,15460),p(7470,8.35,15465),p(7412,grade-.06,15461));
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
  return {walls,walks,outerLamps,routes:{outerRoadNorth,coronadoOverWest,coronadoOverEast,coronadoUnderSouth,coronadoLoopSouth}};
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
  quad(5,fan,end(1,-.065),p(7470,7.4,15460),foot);
  return route;
}
