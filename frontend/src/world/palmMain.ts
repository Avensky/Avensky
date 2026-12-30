import plan from "../../../avenlab-server/src/world/palmMain.json" with { type:"json" };
import { avenueBrush } from "./palmAvenue.ts";
import { gardenBrush } from "./palmGarden.ts";
import { letters } from "./palmNorth.ts";
import { elevation } from "./palmNorthGarden.ts";
import { mainSection } from "./palmMainSurface.ts";

type Pt=number[];
type Brush=ReturnType<typeof avenueBrush>;
const {rows,deck,soil,bridge,split,nose,slab,tie}=plan;
const start=rows[0][0], end=rows[rows.length-1][0];
const white=3, yellow=4, cement=7, steel=8, black=15, amber=16, ink=17, green=18;
const at=(r:Pt,x:number,h=.037)=>{
  // Sample the two transfer crowns directly from collision geometry.
  const y=x>r[2] ? r[6] : r[0]<start+25 || r[0]>end-20 ? elevation(deck,x,r[0]) : r[3];
  return [x,y+h,r[0]];
};

export function nearPalmMain(x:number,z:number) {
  return x>=6410 && x<=7510 && z>=12700 && z<=14625;
}

function paint(g:Brush) {
  // The fourth through lane and the auxiliary lane share a dashed
  // separator all the way to the exit gore. Preserve Palm's dash phase.
  for(let i=1;i<rows.length;i++) {
    const stop=rows[i][0];
    for(let z=rows[i-1][0]; z<stop;) {
      const phase=Math.floor(z/10)*10;
      const dash=z<phase+3, u=Math.min(stop,phase+(dash?3:10));
      const p=mainSection(z),q=mainSection(u);
      const line=(layer:number,center:(r:Pt)=>number,w=.075)=>{
        const x=center(p),y=center(q);
        g.quad(layer,at(p,x-w),at(q,y-w),at(q,y+w),at(p,x+w));
      };
      line(yellow,r=>r[7]-7.3);
      if(dash) for(const d of [-3.65,0,3.65]) line(white,r=>r[7]+d);
      if(dash || z<split) line(white,r=>r[7]+7.3,z<split ? .095 : .075);
      if(z<split-7) line(z<nose?yellow:white,r=>r[8]-1.825,.09);
      line(white,r=>r[8]+1.825-.075*Math.max(0,Math.min(1,(r[0]-end+110)/110)));
      z=u;
    }
  }
  for(let z=nose+1;z<split-15;z+=4) {
    const a=mainSection(z),b=mainSection(z+1.4);
    g.quad(white,at(a,a[7]+7.34),at(a,a[7]+7.75),at(b,b[8]-1.85),at(b,b[8]-2.12));
  }
  for(const z of [13566,13730]) {
    for(const [word,s] of [["EXIT",z],["ONLY",z+8]] as const) {
      letters(g,word,.085,(u,v)=>{
        const r=mainSection(s-v*7);
        return at(r,r[8]+u,.046);
      },white);
    }
  }
}

function structures(g:Brush) {
  // The existing bridge tiles are narrow slivers with an open channel
  // beneath. Carry all five lanes across on one slab with side barriers.
  for(let i=1;i<rows.length;i++) {
    const a=mainSection(rows[i-1][0]),b=mainSection(rows[i][0]);
    const span=a[0]>=bridge[0] && b[0]<=bridge[1];
    for(const k of [1,5]) {
      const edge=(r:Pt,d:number,h:number)=>at(r,r[k]+(k===1?d:-d),h);
      const foot=(r:Pt)=>{
        const d=Math.max(bridge[0]-r[0],r[0]-bridge[1]);
        if(d<=0) return edge(r,0,-slab);
        if(d>=tie) return edge(r,0,-.1);
        return [r[k],elevation(soil,r[k],r[0]),r[0]];
      };
      g.quad(cement,foot(a),foot(b),edge(b,0,0),edge(a,0,0));
      // Return the short wing walls into the cut without spanning the
      // channel. Use the installed soil mesh for the exact contact line.
      if(span && (b[0]<=bridge[0]+tie || a[0]>=bridge[1]-tie)) {
        const tip=(r:Pt)=>[r[k],elevation(soil,r[k],r[0]),r[0]];
        g.quad(cement,tip(a),tip(b),[b[k],0,b[0]],[a[k],0,a[0]]);
      }
      if(k===5 && !span) continue;
      g.quad(cement,edge(a,0,0),edge(b,0,0),edge(b,.08,.84),edge(a,.08,.84));
      g.quad(cement,edge(a,.47,0),edge(b,.47,0),edge(b,.3,.84),edge(a,.3,.84));
      g.quad(cement,edge(a,.08,.84),edge(b,.08,.84),edge(b,.3,.84),edge(a,.3,.84));
    }
    if(span) g.quad(cement,at(a,a[1],-slab),at(a,a[5],-slab),at(b,b[5],-slab),at(b,b[1],-slab));
  }
  for(const z of bridge) {
    const r=mainSection(z);
    g.quad(cement,at(r,r[1],-slab),at(r,r[5],-slab),at(r,r[5],0),at(r,r[1],0));
    // Close the exposed ends of the bank and retaining walls. Follow
    // the baked breakpoints so a wider shoulder cannot open a daylight gap.
    const toe=z+(z===bridge[0]?tie:-tie);
    for(const face of soil) for(let i=0;i<3;i++) {
      const a=face[i],b=face[(i+1)%3],v=a[2];
      if(v!==b[2] || (v!==z && v!==toe)) continue;
      if(v===z && Math.max(a[0],b[0])>r[1] && Math.min(a[0],b[0])<r[5]) continue;
      g.quad(v===toe?cement:10,a,b,[b[0],0,v],[a[0],0,v]);
    }
  }
  for(const z of [bridge[0]+23,bridge[1]-23]) {
    const r=mainSection(z);
    g.box(cement,r[7]+2,r[3]-1.84,z,19,.75,1.55);
    for(const d of [-5,9]) g.post(cement,r[7]+d,-2,z,.85,r[3]+.25);
  }
}

function signs(g:Brush) {
  function board(x:number,y:number,z:number,w:number,h:number) {
    g.box(steel,x,y,z,w+.12,h+.12,.14);
    g.box(ink,x,y+.06,z+.08,w,h,.035);
    g.box(green,x,y+.11,z+.11,w-.10,h-.10,.05);
    return (u:number,v:number,depth=.16)=>[x+u,y+v,z+depth];
  }
  // Cantilever over the auxiliary lane. Keep the post off both shoulders.
  const [z,,,,,e,y,,x]=mainSection(13542);
  g.post(steel,e+1.35,y-.36,z-.33,.19,9.32);
  for(const dy of [6.17,8.46]) g.box(steel,x+.47,y+dy,z-.33,9.7,.16,.18);
  const p=board(x,y+5.8,z,7.2,3.25);
  letters(g,"EXIT 5B",.068,(u,v)=>p(u+1.92,v+2.79));
  letters(g,"MAIN STREET",.094,(u,v)=>p(u,v+1.81));
  g.box(amber,x,y+5.91,z+.16,7.08,.97,.035);
  letters(g,"EXIT",.086,(u,v)=>p(u-1.77,v+.56,.195),black);
  letters(g,"ONLY",.086,(u,v)=>p(u+1.77,v+.56,.195),black);
  const arrow=(u:number,v:number)=>[x+u,y+v+5.8,z+.21];
  g.quad(black,arrow(-.084,1),arrow(.084,1),arrow(.084,.57),arrow(-.084,.57));
  g.tri(black,arrow(-.31,.6),arrow(.31,.6),arrow(0,.2));

  const [s,,r,h,w]=mainSection(nose-26),cx=(r+w)/2;
  g.post(steel,cx,elevation(soil,cx,s)-.14,s-.1,.09,3.72);
  const q=board(cx,h+1.18,s,2.08,1.93);
  letters(g,"EXIT",.067,(u,v)=>q(u,v+1.38));
  letters(g,"5B",.076,(u,v)=>q(u-.4,v+.53));
  g.quad(ink,q(.19,.27),q(.32,.15),q(.79,.62),q(.66,.74));
  g.tri(ink,q(.84,.83),q(.84,.35),q(.36,.83));

  // Development limit at the future Main Street approach. Leave the
  // entire through carriageway open onto the original signed road.
  const [v,,,,l,b,k]=mainSection(start+1);
  for(const u of [l+.63,b-.63]) g.post(steel,u,k,v,.07,1.42);
  for(const dh of [.46,1]) {
    g.box(ink,(l+b)/2,k+dh,v,b-l,.36,.1);
    for(let u=l+.1;u<b-.65;u+=.67) {
      const pt=(t:number,d:number)=>[u+t,k+dh+d,v+.06];
      g.quad(amber,pt(0,0),pt(.32,0),pt(.61,.36),pt(.29,.36));
    }
  }
}

function roadside() {
  const {tree,bush,random,finish}=gardenBrush(5105,true);
  for(let z=start+12;z<end-10;z+=7+random()*7) {
    if(z>bridge[0]-9 && z<bridge[1]+9) continue;
    const [,,,,,e]=mainSection(z);
    const x=e+6+random()*6, y=elevation(soil,x,z);
    if(z>13900 || (z<13780 && random()<.28)) tree([x,y,z],5+random()*5);
    const u=e+2.8+random()*3;
    bush([u,elevation(soil,u,z),z],.56+random()*1.17,random()<.21);
  }
  return finish();
}

export function palmMain() {
  const g=avenueBrush();
  for(const [a,b,c] of deck) g.tri(2,a,b,c);
  for(const [a,b,c] of soil) g.tri(5,a,b,c);
  paint(g);
  structures(g);
  signs(g);
  return [...g.finish(),...roadside()];
}
