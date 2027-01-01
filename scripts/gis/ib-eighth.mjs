// Rebuild the Elm and 8th pavement from the same IB infill used by native wheels.
// X east, Z south. The last metres of each open end feather into existing ground.
import {readFileSync,writeFileSync} from "node:fs";
import terrain from "../../avenlab-server/src/world/ibGround.json" with {type:"json"};
import trace from "../../frontend/src/worldBuilder/roads/palmShoreTrace.json" with {type:"json"};
const patch=terrain.patches[2];
function ground(x,z){
  const u=(x-patch.x)/patch.step,v=(z-patch.z)/patch.step;
  const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
  const [nw,ne]=patch.rows[j].slice(i,i+2),[sw,se]=patch.rows[j+1].slice(i,i+2);
  if(![nw,ne,sw,se].every(h=>Number.isFinite(h)&&h!==-32768))throw Error("Missing ground "+[x,z]);
  return (a+b<=1?nw*(1-a-b)+ne*a+sw*b:se*(a+b-1)+ne*(1-b)+sw*(1-a))/terrain.unitsPerMetre;
}
const {elmEast,eighth}=trace.links;
const origin=elmEast.find(p=>Math.abs(p[0]-eighth[0][0])<1);
const [X,Z]=origin;
const vertices=[],index=new Map(),faces=[],lamps=[],guides=[];
const round=v=>+v.toFixed(4);
function vertex(p){
  const v=p.map(round),key=v.join();
  if(!index.has(key))index.set(key,vertices.push(v)-1);
  return index.get(key);
}
function tri(layer,a,b,c){
  const area=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
  if(Math.abs(area)<1e-6)throw Error("Collapsed surface");
  faces.push([layer,vertex(a),vertex(area>0?b:c),vertex(area>0?c:b)]);
}
function quad(layer,a,b,c,d){tri(layer,a,b,c);tri(layer,a,c,d);}
const radius=9.6, mouth=radius*Math.cos(Math.PI/6);
const arms=[[1,0,35],[-1,0,46],[0,1,eighth.at(-1)[1]-Z]];
let level=0;
for(let x=-11;x<=11;x++)for(let z=-11;z<=11;z++)
  if(x*x+z*z<=121)level=Math.max(level,ground(X+x,Z+z)+.085);
function station(s){
  const k=eighth.findIndex(p=>p[1]>=Z+s);
  const a=eighth[k-1]??origin,b=eighth[k]??eighth.at(-1);
  return a[0]+(b[0]-a[0])*(Z+s-a[1])/(b[1]-a[1]);
}
const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};
const runs=arms.map(([dx,dz,length])=>{
  const n=Math.ceil((length-mouth)/2);
  const rows=Array.from({length:n+1},(_,i)=>{
    const s=mouth+(length-mouth)*i/n;
    const x=dz?X+(station(s)-X)*smooth((s-mouth)/10):X+dx*s;
    const z=Z+dz*s;
    const width=3.85+.95*(1-smooth((s-mouth)/9));
    const xy=d=>[x-dz*d,z+dx*d];
    const base=Math.max(...Array.from({length:15},(_,k)=>ground(...xy((k-7)*.8))));
    return {s,xy,width,h:i?base+.15:level};
  });
  // Limit grade both ways before smoothing. Keep a common flat junction.
  for(let i=rows.length-2;i>=0;i--)rows[i].h=Math.max(rows[i].h,rows[i+1].h-.045*(rows[i+1].s-rows[i].s));
  level=Math.max(level,rows[0].h);
  return rows;
});
// Clip the outer circle to three straight chords. Shared endpoint vertices
// prevent a second layer of asphalt under the three merging approaches.
const rim=[];
for(let i=0;i<72;i++){
  const a=i*Math.PI/36,dx=Math.cos(a),dz=Math.sin(a);
  const outer=Math.min(radius,mouth/Math.max(Math.abs(dx),dz));
  const pt=(r,h)=>[X+dx*r,level+h,Z+dz*r];
  rim.push([pt(outer,0),pt(3.8,0),pt(3.58,.14),pt(3.23,.15)]);
}
for(let i=0;i<rim.length;i++){
  const a=rim[i],b=rim[(i+1)%rim.length];
  for(let k=0;k<3;k++)quad([2,7,7][k],a[k],b[k],b[k+1],a[k+1]);
  if(Math.hypot(a[0][0]-b[0][0],a[0][2]-b[0][2])>.01 &&
     Math.abs(Math.hypot(a[0][0]-X,a[0][2]-Z)-radius)<.001 &&
     Math.abs(Math.hypot(b[0][0]-X,b[0][2]-Z)-radius)<.001){
    const bank=([x,,z])=>{
      const u=X+(x-X)*1.1,v=Z+(z-Z)*1.1;
      return [u,ground(u,v)-.035,v];
    };
    quad(5,a[0],b[0],bank(b[0]),bank(a[0]));
  }
  tri(7,a[3],b[3],[X,level+.18,Z]);
}
for(const rows of runs){
  const length=rows.at(-1).s;
  rows[0].h=level;
  for(let i=1;i<rows.length;i++)rows[i].h=Math.max(rows[i].h,rows[i-1].h-.045*(rows[i].s-rows[i-1].s));
  const heights=rows.map(r=>r.h);
  const guide=[];
  for(const [i,r] of rows.entries()){
    const {s,width,xy}=r;
    const h=i?(heights[i-1]+2*heights[i]+(heights[i+1]??heights[i]))/4:level;
    const fade=smooth((length-s)/12),rise=smooth((s-mouth)/6)*fade;
    r.at=(d,extra=0)=>{
      const [x,z]=xy(d);
      const end=ground(x,z)-.018;
      return [x,end+(h-end)*fade+extra*rise,z];
    };
    guide.push(r.at(0).map(round));
    if(i%16===8 && length-s>15 && Math.abs(Z+s-eighth[0][1])>10){
      const side=i%32===8?1:-1;
      const [x,y,z]=r.at(side*(width+.48),.12);
      const [cx,cz]=xy(0);
      lamps.push([x,y,z,cx-x,cz-z].map(round));
    }
    if(!i)continue;
    const prev=rows[i-1];
    quad(2,prev.at(-prev.width),prev.at(prev.width),r.at(width),r.at(-width));
    for(const d of [-1,1]){
      // Drop the walk at Encina and at open ends.
      const lip=q=>.12*smooth((Math.abs(q.s-(eighth[0][1]-Z))-5)/3);
      const edge=(q,k)=>q.at(d*(q.width+k),k?lip(q):0);
      for(const [a,b] of [[0,.18],[.18,1.95]])
        quad(7,edge(prev,a),edge(prev,b),edge(r,b),edge(r,a));
      const bank=q=>{
        const [x,,z]=q.at(d*(q.width+3.05));
        return [x,ground(x,z)-.04,z];
      };
      quad(5,edge(prev,1.95),edge(r,1.95),bank(r),bank(prev));
      if(s>16 && length-s>5 && Math.abs(s-(eighth[0][1]-Z))>5){
        const mark=(q,u)=>{const p=q.at(d*u);p[1]+=.024;return p;};
        quad(4,mark(prev,.075),mark(prev,.18),mark(r,.18),mark(r,.075));
      }
    }
  }
  guides.push(guide);
}
const data=JSON.stringify({vertices,faces,lamps,guides})+"\n";
const file="avenlab-server/src/world/ibEighth.json";
if(process.argv.includes("--check")){
  if(readFileSync(file,"utf8")!==data)throw Error("Rebuild "+file);
}else writeFileSync(file,data);
