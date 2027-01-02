// Build the western IB road skin from the same triangulated dry ground as the tyres.
// Run from repository root. Only derived road coordinates ship to the client.
import {readFileSync,writeFileSync} from "node:fs";
const world=n=>JSON.parse(readFileSync("avenlab-server/src/world/"+n+".json","utf8"));
const ib=world("ibGround"),legacy=world("streetGround");
const trace=JSON.parse(readFileSync("frontend/src/worldBuilder/roads/palmShoreTrace.json","utf8"));
const {links,routes}=trace;
const runs=[];
function road(name,points,width){
  const horizontal=Math.abs(points.at(-1)[0]-points[0][0])>Math.abs(points.at(-1)[1]-points[0][1]);
  const edge=([x,z],sign)=>horizontal?[x,z+sign*width(x)]:[x+sign*width(z),z];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    const ring=[edge(a,-1),edge(b,-1),edge(b,1),edge(a,1)];
    if(cross(...ring)<0)ring.reverse();
    const x=ring.map(p=>p[0]),z=ring.map(p=>p[1]);
    runs.push({name,ring,w:Math.min(...x),e:Math.max(...x),n:Math.min(...z),s:Math.max(...z)});
  }
}
const clamp=t=>Math.max(0,Math.min(1,t));
const local=()=>3.65;
// Maintain the centre lane east of Third. Match the installed west lip at 9th.
road("boulevard",[[4515.635,15462.16],...routes.boulevard.filter(p=>p[0]<4515),[2909.5,15454.95]],
  x=>4+1.82*clamp((x-3300)/30));
road("seacoast",[[2913.31,15451],...routes.seacoast.slice(1,-1),[2914.51,14643.45]],local);
road("palmTie",[[2911,14649],[2925,14649]],()=>5.55);
for(const key of ["second","third","fourthNorth","fourthSouth","fifth","connecticut","delaware","elmBeach","donaxBeach"]){
  const pts=links[key].map(p=>p.slice());
  if(pts[0][1]<14700)pts[0][1]=({second:14650,third:14647,fourthNorth:14652,fifth:14654})[key];
  road(key,pts,local);
}
// Round off the county offset between the two Elm junctions at Seventh.
road("seventh",[[4200.27,14652],...links.seventh.slice(1).filter(p=>p[1]<15005||p[1]>15080)],local);
road("elmWestArm",[...links.elmEast.filter(p=>p[0]<4293),[4293.06,15002.9]],local);
road("elmEastArm",[[4374.06,15002.9],...links.elmEast.filter(p=>p[0]>4375)],local);
road("encinaWest",[...links.encina.filter(p=>p[0]<4333),[4335,15060.4]],local);
road("encinaEast",[[4342,15060.6],...links.encina.filter(p=>p[0]>4344)],local);
road("donaxEast",[...links.donaxEast.filter(p=>p[0]<4500),[4540,14815.387]],local);

// Clip a ground triangle to the union of street strips. Pass only unused
// pieces to the next strip so junctions never get a second layer of pavement.
function cross(a,b,p){return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);}
function split(poly,a,b){
  const inside=[],outside=[];
  let prev=poly.at(-1),d=cross(a,b,prev);
  for(const p of poly){
    const e=cross(a,b,p);
    if((d<0)!==(e<0)){
      const q=p.map((v,i)=>v+(prev[i]-v)*e/(e-d));
      inside.push(q);outside.push(q);
    }
    (e<0?outside:inside).push(p);
    prev=p;d=e;
  }
  return [inside,outside];
}
const vertices=[],faces=[],ids=new Map();
function vertex([x,z,h]){
  let y=h+.032;
  // The existing east approach has a camber of 2.1 percent.
  if(x>4490&&z>15445)y+=(2.86-.021*Math.abs(z-15462.16)-y)*clamp((x-4490)/25.635);
  if(x>4510&&Math.abs(z-14815)<15)y+=(4.36-y)*clamp((x-4510)/30);
  if(x>2917&&x<2930&&z<14660)y+=(2-y)*clamp((x-2917)/8);
  const point=[x,y,z].map(n=>Math.round(n*1000)),key=point.join();
  if(!ids.has(key))ids.set(key,vertices.push(point)-1);
  return ids.get(key);
}
function emit(poly){
  if(poly.some(p=>p[0]>4490&&p[1]>15445)){
    for(const half of split(poly,[4490,15462.16],[4520,15462.16]))if(half.length>=3)fan(half);
  }else fan(poly);
}
function fan(poly){
  const [a,...rest]=poly.map(vertex);
  for(let i=1;i<rest.length;i++){
    const b=rest[i-1],c=rest[i];
    const area=cross(...[a,b,c].map(k=>[vertices[k][0],vertices[k][2]]));
    // Quantization can turn a sub-millimetre sliver into a steep face.
    // Keep the continuous dirt below it instead of a vertical tyre catch.
    if(Math.abs(area)<=1000)continue;
    const p=vertices[a],u=vertices[b].map((v,j)=>v-p[j]),v=vertices[c].map((n,j)=>n-p[j]);
    if(Math.hypot(u[1]*v[2]-u[2]*v[1],u[0]*v[1]-u[1]*v[0])>.18*Math.abs(area))continue;
    faces.push(area<0?[a,b,c]:[a,c,b]);
  }
}
function pave(tri,near){
  let remaining=[tri];
  for(const {ring} of near){
    const next=[];
    for(const poly of remaining){
      let inside=poly;
      const scraps=[];
      for(let k=0;k<4&&inside.length>=3;k++){
        const [keep,rest]=split(inside,ring[k],ring[(k+1)%4]);
        if(rest.length>=3)scraps.push(rest);
        inside=keep;
      }
      if(inside.length>=3){emit(inside);next.push(...scraps);}
      else next.push(poly);
    }
    remaining=next;
  }
}
for(const p of [...ib.patches,legacy.patches[1]]){
  const {step,rows}=p;
  for(let j=0;j+1<rows.length;j++){
    const z=p.z+j*step;
    const strip=runs.filter(r=>r.s>z&&r.n<z+step);
    if(!strip.length)continue;
    for(let i=0;i+1<rows[j].length;i++){
      const x=p.x+i*step;
      const near=strip.filter(r=>r.e>x&&r.w<x+step);
      if(!near.length)continue;
      const at=(a,b)=>[x+a*step,z+b*step,rows[j+b][i+a]/(step===5?ib.unitsPerMetre:100)];
      const nw=at(0,0),ne=at(1,0),sw=at(0,1),se=at(1,1);
      if([nw,ne,sw,se].some(v=>v[2]<0))continue;
      pave([nw,sw,ne],near);
      pave([ne,sw,se],near);
    }
  }
}
// Keep the shared file inside the existing per-deck work limit.
if(!faces.length||faces.length>20480)throw Error("Check native deck budget");
// The 12 m/s braking horizon extends beyond the west and south curbs.
// Add only dry 10 m pages, using estimated continuation of the last fitted
// edge. Lock all contacts including half-step samples on legacy boundaries.
const edge=new Map();
const key=(x,z)=>x+":"+z;
function pin(x,z,h){
  const k=key(x,z);
  if(edge.has(k)&&edge.get(k)!==h)throw Error("Disjoint ground "+k);
  edge.set(k,h);
}
for(const p of ib.patches.slice(0,4)){
  const x=Math.round(p.x),z=Math.round(p.z);
  p.rows.forEach((row,j)=>row.forEach((h,i)=>{
    if(!i||!j||j===p.rows.length-1||i===row.length-1)pin(x+5*i,z+5*j,h);
  }));
}
const east=legacy.patches[1];
pin(4486,15480,east.rows[128][27]+east.rows[129][27]);
pin(4486,15485,2*east.rows[129][27]);
const patches=[];
function apron(w,n,e,s,west=false){
  const rows=[];
  for(let z=n;z<=s;z+=5){
    const row=[];
    for(let x=w;x<=e;x+=5){
      const u=west?e:x,v=west?z:n;
      let h=edge.get(key(u,v));
      if(!Number.isFinite(h))throw Error("Missing edge "+[u,v]);
      // Ease into a surveyed side edge over the final 20 metres.
      if(!west&&x>=e-20&&edge.has(key(e,z))){
        const delta=edge.get(key(e,z))-edge.get(key(e,n));
        h+=Math.round(delta*(1-(e-x)/20));
      }
      const value=edge.get(key(x,z))??h;
      pin(x,z,value);
      row.push(value);
    }
    rows.push(row);
  }
  patches.push({x:w+ib.patches[0].x-2896,z:n+ib.patches[0].z-14605,step:5,rows});
}
apron(2886,14605,2896,15465,true);
apron(2886,15465,3156,15475);
apron(2886,15475,4486,15485);
const data=JSON.stringify({vertices,faces})+"\n";
const path="avenlab-server/src/world/ibShoreRoads.json";
const apronPath="avenlab-server/src/world/ibShoreApron.json",apronData=JSON.stringify(patches)+"\n";
if(process.argv.includes("--check")){
  if(readFileSync(apronPath,"utf8")!==apronData)throw Error("IB dry braking margins are stale");
  if(readFileSync(path,"utf8")!==data)throw Error("IB shore roads are stale");
}else {writeFileSync(path,data);writeFileSync(apronPath,apronData);}
