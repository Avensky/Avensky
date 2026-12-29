import layout from "../../../avenlab-server/src/world/palmNorth.json" with { type:"json" };
import { avenueBrush, avenueGrade, samplePalm, glyphs } from "./palmAvenue.ts";

type Brush = ReturnType<typeof avenueBrush>;
type Pt = number[];
const {exit,entry,upper,fillets}=layout;
const white=3, yellow=4, steel=8, dark=15, amber=16, ink=17, green=18;
const clamp=(x:number)=>Math.max(0,Math.min(x,1));
const edge=([z,x,u,y,h]:Pt,side:number)=>side<0?[x,y,z]:[u,h,z];
const at=([z,x,u,y,h]:Pt,px:number,dy=.04)=>[px,y+(h-y)*clamp((px-x)/(u-x))+dy,z];

export function onNorthDeck(x:number,z:number) {
  if(x<7055 || x>7181 || z<14130 || z>14950) return false;
  for(const rows of [exit,entry,upper]) {
    if(z<rows[0][0] || z>rows[rows.length-1][0]) continue;
    const [,l,r]=samplePalm(rows,z);
    if(x>=l && x<=r) return true;
  }
  if(z<14633 || z>14686) return false;
  return fillets.some(([a,b,c])=>{
    const signed=(p:Pt,q:Pt)=>(q[0]-p[0])*(z-p[2])-(q[2]-p[2])*(x-p[0]);
    const u=signed(a,b),v=signed(b,c),w=signed(c,a);
    return Math.min(u,v,w)>=-1e-6 || Math.max(u,v,w)<=1e-6;
  });
}

// A strip has two separate edge levels. Use the same cross diagonal as the
// native surface, particularly at the two tilted junction mouths.
function pavement(g:Brush) {
  for(const [a,b,c] of fillets) g.tri(2,a,b,c);
  for(const rows of [exit,entry,upper]) for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=rows[i];
    g.quad(2,edge(a,-1),edge(a,1),edge(b,1),edge(b,-1));
    for(let z=a[0];z<b[0];z++) {
      const p=samplePalm(rows,z), q=samplePalm(rows,Math.min(z+1,b[0]));
      const dash=Math.floor(z)%10<3;
      const line=(color:number,fn:(r:Pt)=>number,w=.075)=>{
        g.quad(color,at(p,fn(p)-w),at(q,fn(q)-w),at(q,fn(q)+w),at(p,fn(p)+w));
      };
      if(rows===exit) {
        if(z<14685) continue;
        const half=(r:Pt)=>1.825*(1+clamp((14790-r[0])/50));
        const center=(r:Pt)=>(r[1]+r[2])/2;
        if(z<14884) line(yellow,r=>center(r)-half(r));
        if(z<14948) line(white,r=>Math.min(center(r)+half(r),r[2]-.15));
        if(z<14768 && (dash || z<14705)) line(white,center);
      } else if(rows===upper) {
        if(z>=14230) line(yellow,r=>r[1]+Math.min(.58,(r[2]-r[1])*.12));
        if(z>=14440) line(white,r=>r[2]-.42);
        else if(z>=14200 && dash) line(white,r=>r[2]);
      } else {
        if(z>=14633) continue;
        if(z>=14440) line(yellow,r=>r[1]+.53);
        // The last 40 m borrow the mainline shoulder. Continue its 1.65 m
        // inset at the tip rather than ending paint on the asphalt edge.
        line(white,r=>{
          const t=clamp((r[0]-entry[0][0])/(entry[1][0]-entry[0][0]));
          const margin=Math.min(1.23,(r[2]-r[1])*.25);
          return r[2]-margin-(1-t)*(1.65+entry[0][2]-entry[0][1]-margin);
        });
      }
    }
  }
  // Diagonal stripes on the single-lane diverge.
  for(let z=14879;z<=14895;z+=4) {
    const a=samplePalm(exit,z),b=samplePalm(exit,z+1.1);
    g.quad(white,at(a,a[1]+.06),at(b,b[1]+.06),at(b,b[1]+1.17),at(a,a[1]+.42));
  }
}

function letters(g:Brush,label:string,scale:number,p:(x:number,y:number)=>Pt,color=ink) {
  [...label].forEach((c,i)=>{
    glyphs[c].forEach((bits,row)=>{
      for(let a=0;a<5;a++) {
        if(!(bits&(16>>a))) continue;
        let b=a+1;
        while(b<5 && (bits&(16>>b))) b++;
        const x=(6*i+a-(label.length*6-1)/2)*scale,u=x+(b-a)*scale;
        const y=(3-row)*scale;
        g.quad(color,p(x,y),p(u,y),p(u,y+scale),p(x,y+scale));
        a=b-1;
      }
    });
  });
}

// Facing north. Keep the advance destination on the lower overpass.
function signs(g:Brush) {
  function board(x:number,y:number,z:number,w:number,h:number) {
    g.box(steel,x,y-.055,z,w+.11,h+.11,.11);
    g.box(ink,x,y,z+.055,w,h,.018);
    g.box(green,x,y+.045,z+.07,w-.09,h-.09,.026);
    return (u:number,v:number)=>[x+u,y+v,z+.095];
  }
  const x=7091.2, y=10.35, z=14675.95;
  const p=board(x,y,z,6.5,2.7);
  letters(g,"MAIN STREET",.086,(u,v)=>p(u,v+1.43));
  letters(g,"3/4 MILE",.066,(u,v)=>p(u,v+.59));
  letters(g,"EXIT 5B",.052,(u,v)=>p(u+1.89,v+2.23));
  for(const d of [-2.82,-.94,.94,2.82]) {
    g.box(steel,x+d,y-.22,z-.03,.085,.085,1.39);
    g.box(steel,x+d,y-.18,z+.58,.055,.43,.055);
    g.box(steel,x+d,y-.34,z-.45,.08,1.44,.08);
  }
  g.box(steel,x,y-.17,z+.23,6.53,.055,.77);
  g.box(steel,x,y+.21,z+.58,6.53,.045,.044);

  const q=board(7145.35,4.83,14862,2.08,1.98);
  g.post(steel,7145.35,2.32,14861.89,.078,3.1);
  letters(g,"EXIT",.069,(u,v)=>q(u,v+1.36));
  letters(g,"5A",.075,(u,v)=>q(u-.39,v+.46));
  g.quad(ink,q(.19,.26),q(.32,.14),q(.79,.61),q(.66,.73));
  g.tri(ink,q(.84,.82),q(.84,.34),q(.36,.82));

  for(const [word,v] of [["SIGNAL",14838],["AHEAD",14827]] as const) {
    letters(g,word,.064,(u,d)=>{
      const row=samplePalm(exit,v-d*7);
      return at(row,(row[1]+row[2])/2+u,.048);
    },white);
  }

  // The arrows on these diamonds refer to the two successive merges.
  for(const [x,y,z] of [[7093.7,4.4,14332],[7072.8,5.1,14199]]) {
    g.post(steel,x,y-1.5,z,.055,4.11);
    const at=(u:number,v:number)=>[x+u,y+2.26+v,z+.095];
    g.quad(amber,at(0,.98),at(.98,0),at(0,-.98),at(-.98,0));
    const mark=(u:number,v:number)=>[x+u,y+2.26+v,z+.115];
    g.quad(dark,mark(-.21,-.51),mark(-.08,-.51),mark(-.08,.36),mark(-.21,.36));
    g.tri(dark,mark(-.145,.64),mark(-.34,.29),mark(.05,.29));
    g.quad(dark,mark(.25,-.43),mark(.39,-.43),mark(-.12,.24),mark(-.14,.07));
  }
}

function junction(g:Brush) {
  const road=(x:number,z:number)=>[x,avenueGrade(x,z)+.047,z];
  const bar=(l:number,x:number,u:number,z:number,v:number)=>g.quad(l,road(x,z),road(u,z),road(u,v),road(x,v));
  for(let x=7142;x<7179;x+=3.7) bar(green,x,x+1.9,14647.96,14649.68);
  for(let z=14648;z<14671;z+=1.05) bar(white,7176.7,7179.9,z,z+.5);
  const p=(x:number,z:number)=>at(samplePalm(exit,z),x,.052);
  g.quad(white,p(7156.16,14676.8),p(7163.86,14676.8),p(7163.86,14677.3),p(7156.16,14677.3));
  // Inside left and shared left/through/right. A dotted arc separates the
  // two left turns, aligned with the westbound lane divider at the tangent.
  const arc=(i:number,r:number)=>road(7143+r*Math.cos(i*Math.PI/40),14670.7-r*Math.sin(i*Math.PI/40));
  for(let i=1;i<20;i+=3) g.quad(white,arc(i,16.93),arc(i,17.07),arc(i+1,17.07),arc(i+1,16.93));
  for(const z of [14684,14709]) for(const x of [7158.175,7161.825]) {
    const mark=(u:number,v:number)=>p(x+u,z-v);
    const shared=x>7160;
    g.quad(white,mark(-.145,-2.42),mark(.145,-2.42),mark(.145,shared?1.8:0),mark(-.145,shared?1.8:0));
    if(shared) g.tri(white,mark(0,2.84),mark(-.59,1.28),mark(.59,1.28));
    for(const sign of shared?[-1,1]:[-1]) {
      const bend=(i:number,r:number)=>mark(sign*(.84-Math.cos(i*Math.PI/12)*r),Math.sin(i*Math.PI/12)*r);
      for(let i=0;i<6;i++) g.quad(white,bend(i,.695),bend(i,.985),bend(i+1,.985),bend(i+1,.695));
      g.tri(white,mark(sign*1.49,.84),mark(sign*.62,.15),mark(sign*.62,1.53));
    }
  }
  const pole=7142.5, h=17.95, z=14644.5;
  g.post(steel,pole,1.4,z,.15,h-1.08);
  g.box(steel,(pole+7165)/2,h,z,7165-pole,.155,.16);
  for(const x of [7157.9,7162.1]) {
    g.box(steel,x,h-.31,z,.09,.7,.09);
    g.box(amber,x,h-1.75,z,.74,1.56,.11);
    g.box(dark,x,h-1.69,z+.14,.62,1.44,.28);
    for(let i=0;i<3;i++) {
      const cy=h-1.42+i*.45;
      g.box(dark,x,cy+.17,z+.392,.39,.046,.29);
      const ring=(t:number)=>[x+.147*Math.cos(t*Math.PI/6),cy+.147*Math.sin(t*Math.PI/6),z+.29];
      for(let j=0;j<12;j++) g.tri(i===0?green:20,[x,cy,z+.29],ring(j),ring(j+1));
    }
  }
  g.box(green,7151.25,h-1.08,z,5.22,1.06,.18);
  letters(g,"PALM AVE",.079,(x,y)=>[7151.25+x,h-.59+y,z+.104]);
  for(const x of [7153.41,7166.69]) {
    const z=14721;
    g.post(steel,x,7.32,z,.054,4.6);
    const pt=(a:number,b:number,d=.115)=>[x+a,11.72+b,z+d];
    g.quad(amber,pt(-.78,0),pt(0,.78),pt(.78,0),pt(0,-.78));
    const mark=(u:number,v:number)=>pt(u,v,.13);
    const rim=(i:number,c:number,r:number)=>mark(c+r*Math.cos(i*Math.PI/8),-.16+r*Math.sin(i*Math.PI/8));
    for(const c of [-.235,.235]) for(let j=0;j<16;j++)
      g.quad(dark,rim(j,c,.104),rim(j,c,.147),rim(j+1,c,.147),rim(j+1,c,.104));
    g.tri(dark,mark(-.26,-.15),mark(.26,-.15),mark(-.08,.19));
    g.tri(dark,mark(-.09,.23),mark(.18,.02),mark(.02,.35));
    g.box(amber,x,10.47,z,1.12,.39,.11);
    letters(g,"AHEAD",.032,(a,b)=>pt(a,b-1.07),dark);
  }
}

export function palmNorth() {
  const g=avenueBrush();
  pavement(g);
  signs(g);
  junction(g);
  return g.finish();
}
