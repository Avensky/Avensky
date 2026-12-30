import { approachPlan } from "../worldBuilder/roads/approachPlan.ts";
import { stopAssembly } from "./roadSigns.ts";
import plan from "../../../avenlab-server/src/world/palmStreets.json" with { type:"json" };
import { avenueBrush, samplePalm } from "./palmAvenue.ts";
import { gardenBrush } from "./palmGarden.ts";
import { bajaMouths } from "./bajaTrail.ts";

type Row = number[];
type Street = typeof plan.roads[number];
type Point = [number,number,number];
type Brush = ReturnType<typeof avenueBrush>;
type Garden = ReturnType<typeof gardenBrush>;

// Keep each cross-section in station/offset coordinates. The positive
// offset points east on a street and south on a connecting avenue.
function build(g:Brush, garden:Garden, street:Street, east:boolean, trail=false) {
  const {name,rows,lanes,openings}=street;
  const first=rows[0][0], last=rows[rows.length-1][0];
  const at=([s,c,y]:Row,d:number,h:number):Point=>east?[s,y+h,c+d]:[c+d,y+h,s];
  const surface=(r:Row,d:number,h=.036)=>at(r,d,h-r[4]*Math.abs(d));
  const edge=(r:Row,d:number,k:number,h:number)=>at(r,d*(r[3]+k),h-r[4]*r[3]);
  const span=(layer:number,a:Point,b:Point,c:Point,d:Point)=>{
    // Winding differs by axis, but the native triangle diagonal is a-c.
    if((b[2]-a[2])*(c[0]-a[0])>(b[0]-a[0])*(c[2]-a[2])) g.quad(layer,a,b,c,d);
    else g.quad(layer,a,d,c,b);
  };
  const box=(l:number,[x,y,z]:Point,length:number,h:number,w:number)=>
    g.box(l,x,y,z,east?length:w,h,east?w:length);
  const stripe=(l:number,a:Row,b:Row,x:number,u:number,w:number,h=.037)=>
    span(l,surface(a,x-w/2,h),surface(a,x+w/2,h),surface(b,u+w/2,h),surface(b,u-w/2,h));
  const divider=(r:Row,d:number)=>{
    if(lanes!==4) return 0;
    // The outside lanes taper out independently beyond Southland Plaza.
    const t=east?(r[0]-5335)/260:(r[0]-(d<0?14352:14393))/49;
    return Math.max(0,Math.min(1,t));
  };
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=rows[i],m=(a[0]+b[0])*.5;
    const mouth=openings.find(([s,w])=>Math.abs(m-s)<w);
    span(5,at(a,-a[3],-.60),at(a,a[3],-.60),at(b,b[3],-.60),at(b,-b[3],-.60));
    for(const d of [-1,1]) {
      const lo=(r:Row)=>surface(r,d<0?-r[3]:0,0),hi=(r:Row)=>surface(r,d>0?r[3]:0,0);
      span(2,lo(a),hi(a),hi(b),lo(b));
      span(5,edge(a,d,0,-.09),edge(a,d,5,-.38),edge(b,d,5,-.38),edge(b,d,0,-.09));
      // Both driveway lips align with existing Donax rows. Preserve the
      // north curb, street markings and seeded lamp and tree placement.
      const open=mouth?.[d<0?2:3] || (trail && name==="Donax" && d>0 && bajaMouths.some(([l,r])=>m>l && m<r));
      if(!open) {
        const curb=(r:Row,k:number,h=.115)=>edge(r,d,k,h);
        span(7,curb(a,0),curb(a,1.94),curb(b,1.94),curb(b,0));
        g.quad(7,curb(a,0,-.13),curb(b,0,-.13),curb(b,0),curb(a,0));
        g.quad(7,curb(a,1.94),curb(b,1.94),curb(b,1.94,-.24),curb(a,1.94,-.24));
        stripe(3,a,b,d*(a[3]-.3),d*(b[3]-.3),.12);
      }
      const limit=(r:Row)=>d*(r[3]-Math.min(2.18,r[3]-3.55-3.3*divider(r,d)));
      if(!mouth && (lanes!==2 || name==="13th")) {
        stripe(3,a,b,limit(a),limit(b),.145);
        if(!east && lanes===4 && m>14434 && m<14498) stripe(18,a,b,d*(a[3]-1.21),d*(b[3]-1.21),1.57);
      }
      if(!mouth) {
        const yellow=(r:Row)=>lanes===3?1.79:.15+divider(r,d)*(east?.18:.48);
        stripe(4,a,b,d*yellow(a),d*yellow(b),.14);
        if(!east && lanes===4 && d<0)
          stripe(10,a,b,0,0,Math.max(.04,2*Math.min(yellow(a),yellow(b))-.24),.055);
      }
      if(lanes===2 && !mouth) continue;
      // Clip dashes at section boundaries, keeping their phase in world metres.
      const period=mouth?4:10;
      for(let s=Math.floor(a[0]/period)*period;s<b[0];s+=period) {
        const x=Math.max(a[0],s),u=Math.min(b[0],s+(mouth?1.9:3.35));
        if(u<=x) continue;
        const p=samplePalm([a,b],x),q=samplePalm([a,b],u);
        if(mouth) {
          if(open && lanes!==2) stripe(18,p,q,d*(p[3]-1.2),d*(q[3]-1.2),1.55);
        } else if(lanes===3) stripe(4,p,q,d*1.49,d*1.49,.13);
        else if(divider(q,d)>.04) {
          const offset=(r:Row)=>limit(r)-d*3.4*divider(r,d);
          stripe(3,p,q,offset(p),offset(q),.14);
        }
      }
    }
  }

  function signal(s:number,d:number,sign:string) {
    const arm=samplePalm(rows,s),side=d*(east?1:-1),w=arm[3];
    const base=edge(arm,side,.75,-.45);
    g.post(8,...base,.134,7.54);
    box(8,at(arm,side*(w+.75)/2,6.77),.17,.16,w+.75);
    const count=divider(arm,side)>.75?2:1;
    for(let j=0;j<count;j++) {
      const u=side*(count===1?w*.43:2.32+3.48*j);
      box(16,at(arm,u,5.32),.14,1.44,.73);
      const point=(along:number,offset:number,h:number):Point=>{
        const p=at(arm,u+offset,h);
        p[east?0:2]-=d*along;
        return p;
      };
      box(15,point(.14,0,5.36),.24,1.36,.65);
      for(let k=0;k<3;k++) {
        const y=5.6+.44*k;
        const rim=(t:number)=>point(.27,.15*Math.sin(t),y+.15*Math.cos(t));
        for(let m=0;m<10;m++) g.tri(k?20:18,point(.27,0,y),rim(m*.62832),rim((m+1)*.62832));
        box(15,point(.34,0,y+.155),.24,.037,.4);
      }
    }
    const position=at(arm,side*w*.52,7.33);
    position[east?0:2]-=d*.105;
    g.sign({kind:"street",text:sign,position,yaw:east?-d*Math.PI/2:d>0?Math.PI:0,
      width:Math.min(w-.2,Math.max(2.7,sign.length*.35)),height:.81});
  }
  for(const [s,half,,,lights] of openings) {
    if(!lights) continue;
    const label=!east?"SOUTHLAND":s<4600?"9TH ST":s<5500?"13TH ST":s<6300?"THERMAL AVE":"SATURN BLVD";
    for(const d of [-1,1]) {
      if(s-d*(half+6)<first || s-d*(half+6)>last) continue;
      const side=east?d:-d;
      const line=(v:number)=>samplePalm(rows,s-d*(half+v));
      const a=line(1),b=line(3.9);
      for(let k=.35;k<a[3]-.35;k+=1.07) for(const dir of [-1,1])
        stripe(3,a,b,dir*k,dir*k,.46,.052);
      stripe(3,line(4.8),line(5.25),side*a[3]/2,side*a[3]/2,a[3]-.55,.049);
      signal(Math.min(last,Math.max(first,s+d*(half+.91))),d,label);
    }
  }
  for(let i=0,s=first+14;s<last-11;s+=22+garden.random()*9,i++) {
    if(openings.some(([center,half])=>Math.abs(s-center)<half+9)) continue;
    const r=samplePalm(rows,s),d=i%2?1:-1;
    g.lamp(...edge(r,d,.64,.07),east?0:-d,east?-d:0);
    const tree=edge(r,d,3.76,-.345);
    if((s>14540 || name!=="13th") && (lanes>2 || i%2)) garden.palm(tree,5.55+garden.random()*3.65);
    else garden.tree(tree,3.6+garden.random()*1.8);
    garden.bush(edge(samplePalm(rows,s+2.4),d,3.26,-.31),1.1,i%3!==0);
  }
}

// Fit the saved two-lane all-way plan to the Donax / 11th opening.
// Gameplay control choice, independent of any real-world signal survey.
function donaxStop(g:Brush) {
  const donax=plan.links.find(r=>r.name==="Donax")!;
  const legs=plan.roads.filter(r=>r.name==="11th");
  const mouth=donax.openings.find(([x,,n,s,signal])=>n && s && !signal &&
    legs.some(r=>r.rows.some(row=>row[1]===x)));
  if(!mouth) return;
  const [x,half,north,south]=mouth;
  const [,z,,radius]=samplePalm(donax.rows,x);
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
    const curb=c+d*(w+.61),h=y-w*fall+.115;
    if(main) stopAssembly(g.sign,[s,h,curb],side*Math.PI/2,"11TH ST","DONAX AVE");
    else stopAssembly(g.sign,[curb,h,s],side>0?0:Math.PI,"DONAX AVE","11TH ST");
  }
}

export function palmStreets(trail=false) {
  const g=avenueBrush(),garden=gardenBrush(131675,true);
  for(const r of plan.roads) build(g,garden,r,false);
  for(const r of plan.links) build(g,garden,r,true,trail);
  donaxStop(g);
  return [...g.finish(),...garden.finish()];
}
