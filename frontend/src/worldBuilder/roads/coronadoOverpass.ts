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
const westStop=7391.47,centre=15475.615,bikeCount=2;

// A single storage bay grows out of the divider at each end. Keep the
// cycles on the through side of each entrance after the conflict zone.
export function coronadoProfile(x:number) {
  const west=ease(7488,7443,x),east=ease(7590,7640,x);
  const inside=.20+(w/2-.20)*(west+east);
  const bicycle=2.65-.525*ease(7410,westStop,x);
  const south=ease(7462,7427,x)*ease(westStop,7395,x);
  const north=ease(7629,7667,x)*ease(7708,7702,x);
  const traffic=inside+2*w;
  const edge=(d:number)=>traffic+bicycle+(d<0?south:north)*(14-traffic-bicycle);
  return {inside,traffic,bicycle,west,east,south,north,edge,
    yellow:(x>=7730?1:west-east)*w/2,cycleLanes:bikeCount};
}

export function buildCoronadoOverpass(quad:Quad,arrow:Arrow,motor:Cross[],approach:P[],grade:number) {
  const walls:P[][]=[],walks:P[][]=[],coronadoOverEast:P[]=[],coronadoLoopSouth:P[]=[];
  const level=(x:number)=>grade+(12.35-grade)*ease(7420,7490,x)-1.60*ease(7590,7680,x);
  const at=(x:number,d:number,h=0)=>p(x,level(x)+h,centre+d);
  const face=(a:P,b:P,c:P,d:P)=>{walls.push([a,b,c],[a,c,d]);};
  const xs=[westStop,7395,7400,7406,7412,7418,7420,7427,7443,7462,7488,7490,7590,7629,
    7640,7667,7680,7687,7694,7702,7708,7725,7730,7778];
  for(let x=7430;x<7778;x+=10)if(!xs.includes(x))xs.push(x);
  xs.sort((a,b)=>a-b);
  for(let i=1;i<xs.length;i++){
    const a=xs[i-1],b=xs[i],s=coronadoProfile(a),t=coronadoProfile(b);
    for(const layer of [2,5]){
      const h=(x:number)=>layer===2?0:-.42-.70*ease(7440,7470,x)*ease(7630,7600,x);
      quad(layer,at(a,-s.edge(-1),h(a)),at(a,s.edge(1),h(a)),at(b,t.edge(1),h(b)),at(b,-t.edge(-1),h(b)));
    }
    for(const d of [-1,1]){
      const start=d*s.edge(d),end=d*t.edge(d);
      if(d<0 && (a<7412 || (a>=7702 && b<=7725)) || d>0 && a>=7687 && b<=7725)continue;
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
      for(let k=1;k<bikeCount;k++)
        dash(d*(s.traffic+k*s.bicycle/bikeCount),d*(t.traffic+k*t.bicycle/bikeCount),3,.085,4,1.8);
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
  const arm=[[7715.8,centre-14],[7714.31,15458.02],[7711.31,15450.48],[7707.85,15443.6],
    [7704.39,15438.5],[7702.5,15433.18],[7696.12,15429.07],[7678,15425]];
  for(let j=1;j<arm.length;j++) {
    const end=(k:number,d:number,h=0)=>{
      const [x,z]=arm[k],a=arm[Math.max(0,k-1)],b=arm[Math.min(k+1,arm.length-1)];
      const angle=k?Math.atan2(a[0]-b[0],a[1]-b[1]):0;
      return p(x+d*Math.cos(angle),10.75+h,z-d*Math.sin(angle));
    };
    const band=(layer:number,u:number,v:number,h:number)=>
      quad(layer,end(j-1,u,h),end(j,u,h),end(j,v,h),end(j-1,v,h));
    band(2,-5.5,5.5,0);band(5,-5.5,5.5,-.42);
    for(const d of [-1,1]){
      band(5,d*5.5,d*8,-.055);
      if(j>1)band(4,d*.15-.06,d*.15+.06,.032);
    }
  }
  for(const layer of [2,5]){
    const h=layer===2?0:-.42;
    quad(layer,at(7702,-11.025,h),at(7725,-11.025,h),at(7725,-14,h),at(7702,-14,h));
    quad(layer,at(7702,14,h),at(7708,11.025,h),at(7725,11.025,h),at(7725,14,h));
  }
  mark(7701.58,7702,4.68,4.68,3,11.87);
  mark(7730,7730.42,-4.68,-4.68,3,11.87);
  for(let d=-10.5;d<=10.5;d+=1.16)mark(7725.6,7729,d,d,3,.56);
  for(const [x,n,d] of [[7709.7,11,-12.55],[7695.8,22,12.55]])
    for(let i=0;i<n;i++)mark(x+i*1.13,x+i*1.13+.56,d,d,3,2.68);
  for(const [x,u,d] of [[7702,7710,-1],[7721.6,7727,-1],[7702.3,7711.4,1],[7720.2,7727,1]])
    quad(5,at(x,d*14,-.06),at(x,d*18,-.16),at(u,d*18,-.16),at(u,d*14,-.06));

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
  return {walls,walks,routes:{coronadoOverWest,coronadoOverEast,coronadoUnderSouth,coronadoLoopSouth}};
}

type Row=(offset:number,h?:number)=>P;
// The small turn off the avenue and the larger return are tangent. Clip
// every edge at the lip, then transition to the freeway's Z stations.
function buildSouthLoop(quad:Quad,motor:Cross[],grade:number) {
  const route:P[]=[],rows:Row[]=[];
  const join=motor.find(r=>r.z>=15428)!;
  const r=32.5,x=7431.05,z=15450;
  route.push(p(7412,grade,z+13.45));
  for(let k=0;k<=9;k++)rows.push((u,h=0)=>{
    const radius=13.45-(u>0?1.835+.965*k/9:2.8)*u;
    const t=Math.asin(Math.min(1,11.615/radius))*(1-k/9);
    return p(7412-radius*Math.cos(t),grade+h,z+radius*Math.sin(t));
  });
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
    if(v[2]<15468.3) {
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
