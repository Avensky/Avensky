import plan from "../../../avenlab-server/src/world/bajaTrail.json" with { type:"json" };
import { bajaLayers as paint } from "./bayColors.ts";
import { avenueBrush, glyphs } from "./palmAvenue.ts";
import { westSection } from "./palmWestSurface.ts";

type Point = number[];
type Brush = ReturnType<typeof avenueBrush>;
const {rows,guide,markers}=plan;
export const bajaMouths=[rows[0],rows[rows.length-1]].map(row=>[
  Math.min(row[0][0],row[8][0]),Math.max(row[0][0],row[8][0]),
]);
const navy=15, white=17, steel=8;
const letters:Record<string,number[]>={...glyphs,J:[7,2,2,2,2,18,12]};
const distance=(a:Point,b:Point)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const mix=(a:Point,b:Point,t:number,h=0)=>[
  a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+h,a[2]+(b[2]-a[2])*t,
];
const side=(a:Point,b:Point,x:number,z:number)=>(b[2]-a[2])*(x-a[0])-(b[0]-a[0])*(z-a[2]);

// Exclude the road sign, pennants and the unbuilt gaps along Donax.
// Test the exact shoulder edges, including the slightly skewed return lip.
export function onBajaTrail(x:number,z:number) {
  if(!Number.isFinite(x+z)) return false;
  function inside(a:Point,b:Point,c:Point) {
    if(z<Math.min(a[2],b[2],c[2]) || z>Math.max(a[2],b[2],c[2])) return false;
    const ab=side(a,b,x,z),bc=side(b,c,x,z),ca=side(c,a,x,z);
    return Math.min(ab,bc,ca)>=-1e-5 || Math.max(ab,bc,ca)<=1e-5;
  }
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=rows[i];
    if(z<Math.min(a[0][2],b[0][2],a[8][2],b[8][2]) || z>Math.max(a[0][2],b[0][2],a[8][2],b[8][2])) continue;
    for(let j=0;j<8;j++) {
      if(inside(a[j],b[j],b[j+1]) || inside(a[j],b[j+1],a[j+1])) return true;
    }
  }
  return plan.fill.some(([a,b,c])=>inside(a,b,c));
}

// Split each wheel track where it crosses the native a-c diagonal. A
// single quad here would disappear into the counter-slopes on the dunes.
function tracks(g:Brush,i:number,meters:number,length:number,layer:number) {
  for(const j of [3,4]) {
    const a=rows[i][j],b=rows[i+1][j],c=rows[i+1][j+1],d=rows[i][j+1];
    const lateral=(s:number,e:number,width:number)=>{
      const offset=.98+.18*Math.sin(s*.12)+.07*Math.cos(s*.32);
      const u=Math.min(.98,(offset+e*(.21+.025*Math.sin(s*1.4)))/width);
      return j===3?1-u:u;
    };
    const stripe=(e:number)=>{
      const u=lateral(meters,e,distance(a,d)),v=lateral(meters+length,e,distance(b,c));
      return [mix(a,d,u,.018),mix(a,c,u/(1+u-v),.018),mix(b,c,v,.018)];
    };
    const left=stripe(j===3?1:-1),right=stripe(j===3?-1:1);
    for(let k=0;k<2;k++) g.quad(layer,left[k],left[k+1],right[k+1],right[k]);
  }
}

// Facing travel (fx,fz), driver's right is (-fz,fx). Offset the lettering
// toward the approaching vehicle so it stays visible on the depth buffer.
function board(g:Brush,[x,y,z]:Point,fx:number,fz:number,label:string,turn=false) {
  const scale=label==="BAJA 16TH"?.122:.104;
  const textWidth=(label.length*6-1)*scale;
  const width=(label?textWidth+.68:0)+(turn?1.76:0);
  const at=(u:number,v:number,depth=0)=>[x-u*fz-depth*fx,y+v,z+u*fx-depth*fz];
  const rect=(layer:number,l:number,r:number,b:number,t:number,depth:number)=>
    g.quad(layer,at(l,b,depth),at(r,b,depth),at(r,t,depth),at(l,t,depth));
  rect(paint.orange,-width/2,width/2,0,1.65,0);
  rect(navy,.09-width/2,width/2-.09,.09,1.56,.018);
  if(turn) {
    const p=(u:number,v:number)=>at(.88-width/2+u,.82+v,.04);
    for(const d of [-1,1]) g.quad(paint.orange,p(-.56,0),p(.02,0),p(.55,d*.57),p(-.03,d*.57));
  }
  [...label].forEach((letter,n)=>letters[letter].forEach((bits,j)=>{
    for(let k=0;k<5;k++) {
      if(!(bits&(16>>k))) continue;
      let end=k+1;
      while(end<5 && (bits&(16>>end))) end++;
      const u=width/2-.34-textWidth+6*n*scale;
      rect(white,u+k*scale,u+end*scale,.825+(2.5-j)*scale,.825+(3.5-j)*scale,.04);
      k=end-1;
    }
  }));
}

function palmTurn(g:Brush) {
  // A cantilever between two existing westbound lamps, before the stop line.
  const [x,y,crest,north]=westSection(6012),z=crest-9.4;
  g.post(steel,x,y-.6,north-.85,.16,8.7);
  g.box(steel,x,y+7.65,(north-.85+crest)/2,.22,.18,crest-north+.85);
  board(g,[x+.16,y+6.25,z],-1,0,"BAJA 16TH",true);
}

function pennant(g:Brush,[x,y,z]:Point,fx:number,fz:number,d:number) {
  g.box(white,x,y-.16,z,.075,3.5,.075);
  // Taper the free edge and fold it back once along the prevailing wind.
  const p=(u:number,v:number)=>{
    const bend=.26*Math.sin(Math.PI*u);
    return [x-d*u*fz+fx*bend,y+3.34-u*.21-v*(1.26-.84*u),z+d*u*fx+fz*bend];
  };
  for(const u of [0,.5]) {
    for(const [v,w,color] of [[0,.4,paint.orange],[.4,.62,white],[.62,1,paint.orange]]) {
      g.quad(color,p(u,v),p(u+.5,v),p(u+.5,w),p(u,w));
    }
  }
}

function direction(i:number) {
  const a=guide[Math.max(0,i-1)],b=guide[Math.min(i+1,guide.length-1)];
  const m=distance(a,b);
  return [(b[0]-a[0])/m,(b[2]-a[2])/m];
}

function marker(g:Brush,i:number,label:string) {
  const [fx,fz]=direction(i);
  const [x,y,z]=label==="entry"?rows[1][0]:rows[i][2];
  const px=label==="entry"?x-2.75:x;
  g.post(steel,px,y-.28,z,.082,2.85);
  const text=label==="entry"?"BAJA":label.toUpperCase();
  board(g,[px-.12*fx,y+1.12,z-.12*fz],fx,fz,text,label==="turn" || !label);
}

export function bajaTrail() {
  // Shorter batches give both cameras spatial culling on the 1 km course.
  const parts=[avenueBrush(),avenueBrush(),avenueBrush()];
  const brush=(z:number)=>parts[z<15010?0:z<15200?1:2];
  for(const [a,b,c] of plan.fill) {
    const g=brush(a[2]);
    if(side(a,b,c[0],c[2])>0) g.tri(paint.bank,a,b,c);
    else g.tri(paint.bank,a,c,b);
  }
  let meters=0,nextFlag=19;
  let seed=27;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<rows.length-1;i++) {
    const a=rows[i],b=rows[i+1],g=brush(guide[i][2]);
    const sand=plan.sand.some(([start,end])=>i>=start && i<end);
    const length=distance(guide[i],guide[i+1]);
    for(let j=0;j<8;j++) {
      const lane=j===3 || j===4;
      const shoulder=j===2 || j===5;
      const layer=lane?(sand?paint.sand:paint.dirt):shoulder?paint.shoulder:paint.bank;
      g.quad(layer,a[j],b[j],b[j+1],a[j+1]);
      // Small chips of contrasting aggregate, seated on the first triangle.
      if(shoulder && guide[i][2]>14875) {
        const u=.22+.58*random(),v=.12+.64*random(),r=.015+.035*random();
        const grain=(t:number,k:number)=>mix(a[j],mix(b[j],b[j+1],k),t,.014);
        g.tri(random()>.45?paint.dirtTrack:paint.sandTrack,grain(u-r,v-r),grain(u+r,v),grain(u,v+r));
      }
    }
    tracks(g,i,meters,length,sand?paint.sandTrack:paint.dirtTrack);
    if(meters>=nextFlag && guide[i][2]>14877) {
      const [fx,fz]=direction(i);
      // Follow the bank, outside the line of the warning signs and chevrons.
      for(const d of [-1,1]) pennant(g,mix(a[4-d*2],a[4-d*3],.21),fx,fz,d);
      nextFlag=meters+24;
    }
    meters+=length;
  }
  for(const [index,kind] of markers) {
    let i=Number(index);
    // Warn on the run-up, before a driver reaches the lip.
    if(kind==="jump") while(i>0 && guide[i][2]>guide[Number(index)][2]-32) i--;
    marker(brush(guide[i][2]),i,String(kind));
    if(kind==="turn") for(let n=i+1;n<rows.length-1 && guide[n][2]>guide[i][2];n++) {
      if((n-i)%8===0) marker(brush(guide[n][2]),n,"");
    }
  }
  const sign=avenueBrush();
  palmTurn(sign);
  return [...sign.finish(),...parts.flatMap(g=>g.finish())];
}
