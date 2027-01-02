// Build the western IB road skin from the same triangulated dry ground as the tyres.
// Run from repository root. Only derived road coordinates ship to the client.
import {readFileSync,writeFileSync} from "node:fs";
const world=n=>JSON.parse(readFileSync("avenlab-server/src/world/"+n+".json","utf8"));
const ib=world("ibGround"),legacy=world("streetGround");
const trace=JSON.parse(readFileSync("frontend/src/worldBuilder/roads/palmShoreTrace.json","utf8"));
const {links,routes}=trace;
const palm=world("palmRainbow"),eighth=world("ibEighth").guides[2];
const mouths=["second","third","fourthNorth","fifth"].map(k=>links[k][0][0]);
function sample(line,axis,s){
  const i=line.findIndex(p=>p[axis]>=s);
  if(i<=0)throw Error("Outside road profile: "+s);
  const a=line[i-1],b=line[i],t=(s-a[axis])/(b[axis]-a[axis]);
  return a.map((v,k)=>v+t*(b[k]-v));
}
// Cut four street openings through the old south walk. Both the client
// and the server substitute the same tapered ends for these raised faces.
const openings={remove:[],walk:[]};
for(let i=1;i<palm.beach.length;i++){
  const a=palm.beach[i-1],b=palm.beach[i];
  const x=mouths.find(u=>u+5.5>a[0]&&u-5.5<b[0]);
  if(x===undefined)continue;
  const ids=palm.deck.flatMap((t,j)=>t.every(([u,y,z])=>
    [a,b].some(r=>u===r[0]&&Math.abs(y-r[1]-.13)<.001&&(z===r[3]||z===r[4])))?[j]:[]);
  if(ids.length!==2)throw Error("Palm walk changed at "+a[0]);
  openings.remove.push(...ids);
  const stops=[a[0],...[x-5.5,x-3.65,x+3.65,x+5.5].filter(v=>v>a[0]&&v<b[0]),b[0]];
  function end(u){
    const [,y,,z,w]=sample(palm.beach,0,u);
    const h=y+.13*clamp((Math.abs(u-x)-3.65)/1.85);
    return [[u,h,z],[u,h,w]];
  }
  for(let j=1;j<stops.length;j++){
    if(Math.abs((stops[j]+stops[j-1])/2-x)<3.65)continue;
    const [l,m]=end(stops[j-1]),[r,n]=end(stops[j]);
    openings.walk.push([l,m,n],[l,n,r]);
  }
}
const runs=[];
function strip(name,ring){
  if(cross(...ring)<0)ring.reverse();
  const x=ring.map(p=>p[0]),z=ring.map(p=>p[1]);
  runs.push({name,ring,w:Math.min(...x),e:Math.max(...x),n:Math.min(...z),s:Math.max(...z)});
}
function road(name,points,width){
  const horizontal=Math.abs(points.at(-1)[0]-points[0][0])>Math.abs(points.at(-1)[1]-points[0][1]);
  const edge=([x,z],sign)=>horizontal?[x,z+sign*width(x)]:[x+sign*width(z),z];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    const ring=[edge(a,-1),edge(b,-1),edge(b,1),edge(a,1)];
    if(i===1&&!horizontal&&mouths.includes(a[0])){
      // Tilt the entry line to the actual south edge of Palm.
      for(const p of [ring[0],ring[3]])p[1]=sample(palm.beach,0,p[0])[3]-.002;
    }
    strip(name,ring);
  }
}
function clamp(t){return Math.max(0,Math.min(1,t));}
const local=()=>3.65;
// Maintain the centre lane east of Third. Match the installed west lip at 9th.
road("boulevard",[[4515.635,15462.16],...routes.boulevard.filter(p=>p[0]<4515),[2909.5,15454.95]],
  x=>4+1.82*clamp((x-3300)/30));
road("seacoast",[[2913.31,15451],...routes.seacoast.slice(1,-1),[2914.51,14643.45]],local);
road("palmTie",[[2911,14649],[2925,14649]],()=>5.55);
const elmJoin=[4204,15055.9];
for(const key of ["second","third","fourthNorth","fourthSouth","fifth","connecticut","delaware","elmBeach","donaxBeach"]){
  const pts=links[key].map(p=>p.slice());
  if(mouths.includes(pts[0][0])&&pts[0][1]<14700){
    const x=pts[0][0];
    pts[0][1]=sample(palm.beach,0,x)[3];
    pts.splice(1,0,[x,pts[0][1]+3]);
  }
  if(key==="elmBeach")pts.push(elmJoin);
  road(key,pts,local);
}
// Match each east-facing Seacoast arm to its nearest 2nd, 3rd and 4th
// Street trace vertices. The links between anchors are estimated.
const crossStreets=["Dahlia","Daisy","Date","Evergreen","Elder","Elkwood","Ebony"];
const residential=[links.donaxBeach];
const turns=[];
function corners(line,indices,vertical=[-1,1]){
  for(const i of indices){
    const [x,z]=line[i];
    for(const sx of [-1,1])for(const sz of vertical){
      if(!line[i+sx])continue; // no through movement at a T
      turns.push([x,z,sx,sz]);
    }
  }
}
for(const name of crossStreets){
  const starts=trace.junctions.filter(j=>j.arms.some(([street,dir])=>street===name+" Ave"&&dir==="E")
    &&j.arms.some(([street])=>street==="Seacoast Dr"));
  if(starts.length!==1)throw Error("Check Seacoast junction "+name);
  const start=starts[0].point;
  const anchors=[links.second,links.third].map(line=>{
    const near=line.filter(p=>Math.abs(p[1]-start[1])<4);
    if(near.length!==1)throw Error("Ambiguous street anchor "+name);
    return near[0];
  });
  // Fourth has two distinct legs at Elm. Keep each cross street on
  // its own side of the offset. No extrapolation beyond the last anchor.
  const third=anchors[1],fourth=third[1]<links.fourthNorth.at(-1)[1]
    ?links.fourthNorth:links.fourthSouth;
  const ends=fourth.filter(p=>Math.abs(p[1]-third[1])<3);
  if(ends.length!==1)throw Error("Check Fourth Street tie for "+name);
  const line=[start,...anchors,ends[0]];
  road(name,line,local);
  residential.push(line);
  corners(line,[0,1,2,3]);
}
// Round off the county offset between the two Elm junctions at Seventh.
// Seventh is already paved for 82 m below Palm. Join its actual end
// and ease back to the surveyed centre before Donax.
const bend=Array.from({length:13},(_,i)=>{
  const t=i/12;
  return [4183.635+(4200.4-4183.635)*t*t*(3-2*t),14734.8+56.32*t];
});
// Ease the jog between the two Elm arms. Keep the last 10 m
// straight at the crossing to meet both corner returns tangentially.
road("seventh",[...bend,...links.seventh.filter(p=>p[1]>14792&&p[1]<15005),
  [4200.72,15012.3],[4204,15045.9],elmJoin,[4204,15065.9],
  ...links.seventh.filter(p=>p[1]>15080)],
  z=>6-2.35*clamp((z-14734.8)/30));
road("elmWestArm",[...links.elmEast.filter(p=>p[0]<4293),[4293.06,15002.9]],local);
road("elmEastArm",[[4374.06,15002.9],...links.elmEast.filter(p=>p[0]>4375)],local);
road("encinaWest",[elmJoin,[4214,15055.9],...links.encina.filter(p=>p[0]>4220&&p[0]<4333),[4335,15060.4]],local);
road("encinaEast",[[4342,15060.6],...links.encina.filter(p=>p[0]>4344)],local);
road("donaxEast",[...links.donaxEast.filter(p=>p[0]<4500),[4540,14815.387]],local);

// Donax and Elm also cross Second and Third at shared county vertices.
for(const line of [links.donaxBeach,links.elmBeach]){
  const indices=line.flatMap(([x,z],i)=>[links.second,links.third].some(street=>
    street.some(([u,v])=>x===u&&z===v))?[i]:[]);
  if(indices.length!==2)throw Error("Check Donax and Elm intersections");
  corners(line,indices);
}
// Fifth ends at Elm from the north. Connecticut and Delaware start
// south of Elm and Encina. Use only the mapped arm at each junction.
function tee(line,[x,z],side){
  const i=line.findIndex(([u,v])=>x===u&&z===v);
  if(i<1||i>=line.length-1)throw Error("Missing T junction "+[x,z]);
  corners(line,[i],[side]);
}
tee(links.elmBeach,links.fifth.at(-1),-1);
tee(links.elmBeach,links.connecticut[0],1);
tee(links.encina,links.delaware[0],1);
// Donax resumes east of Seventh. Elm East is a separate T, 54 m
// north of the installed Elm to Encina crossing.
corners(links.donaxEast,[0]);
corners(links.elmEast,[0]);
corners([links.elmBeach.at(-1),elmJoin,links.encina[1]],[1]);
// Estimated 5.5 m residential corner returns. Overlap the approach edges
// slightly to absorb local skew. Clip after the main strips so the old
// road surfaces keep priority and only the uncovered wedges are added.
for(const [x,z,sx,sz] of turns){
  const r=5.5,center=local()+r;
  const at=(u,v)=>[x+sx*u,z+sz*v];
  const arc=t=>at(center-r*Math.cos(t),center-r*Math.sin(t));
  for(let i=0;i<6;i++){
    const a=arc(i*Math.PI/12),b=arc((i+1)*Math.PI/12);
    const base=z+sz*(local()-.4);
    strip("corner",[[a[0],base],[b[0],base],b,a]);
    if(!i)strip("corner",[[x+sx*(local()-.4),base],[a[0],base],a,[x+sx*(local()-.4),a[1]]]);
  }
}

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
function cook(concrete){
  const vertices=[],faces=[],ids=new Map();
  function vertex([x,z,h]){
    let y=h+.032;
    if(z<14680&&mouths.some(u=>Math.abs(x-u)<4)){
      const [,lip,,south]=sample(palm.beach,0,x);
      y+=(lip-y)*clamp(1-(z-south)/12);
    }
    if(x>4175&&x<4195&&Math.abs(z-14734.8)<10)
      y+=(6.21-y)*clamp(1-(z-14734.8)/10);
    if(Math.abs(z-15060.43)<5&&Math.abs(x-4338.81)<18){
      const [cx,level]=sample(eighth,2,z);
      y+=(level-y)*clamp((18-Math.abs(x-cx))/12);
    }
    // The existing east approach has a camber of 2.1 percent.
    if(x>4490&&z>15445)y+=(2.86-.021*Math.abs(z-15462.16)-y)*clamp((x-4490)/25.635);
    if(x>4510&&Math.abs(z-14815)<15)y+=(4.36-y)*clamp((x-4510)/30);
    if(x>2917&&x<2930&&z<14660)y+=(2-y)*clamp((x-2917)/8);
    // Never let the blend to an older curb push pavement below a local
    // high point in the fitted dirt, even after millimetre quantization.
    y=Math.max(y,h+.025);
    // Blend the outer driveway to a 4 mm lip over the 4.55 m apron.
    // Preserve the full 32 mm clearance along the walking path.
    if(concrete)for(const {line,center} of driveways){
      if(Math.abs(x-center)>3.01)continue;
      const d=Math.abs(z-sample(line,0,x)[1]);
      if(d>5.45&&d<10.01)y=h+.032-.028*clamp((d-5.45)/4.55);
    }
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
      // Recheck after conversion to the engine's float coordinates.
      const [r,s,t]=[a,b,c].map(k=>vertices[k].map(n=>Math.fround(n/1000)));
      const e=s.map((n,j)=>n-r[j]),f=t.map((n,j)=>n-r[j]);
      const det=e[0]*f[2]-e[2]*f[0];
      if(det*Math.sign(area)<=1e-7 || Math.hypot(e[1]*f[2]-e[2]*f[1],e[0]*f[1]-e[1]*f[0])>.18*Math.abs(det))continue;
      faces.push(area<0?[a,b,c]:[a,c,b]);
    }
  }
  // A later clipped strip can end partway along an earlier edge. Split
  // that edge at the same point before rounding so both faces share the
  // exact same millimetre boundary, including at the curved returns.
  function stitch(poly,points){
    const ring=[];
    for(const [i,u] of poly.entries()){
      const v=poly[(i+1)%poly.length];
      const along=p=>(p[0]-u[0])**2+(p[1]-u[1])**2;
      ring.push(u,...points.filter(p=>Math.abs(cross(u,v,p))<1e-9 &&
        (p[0]-u[0])*(p[0]-v[0])+(p[1]-u[1])*(p[1]-v[1]) < -1e-8)
        .sort((a,b)=>along(a)-along(b)));
    }
    // Peel the widest ears first to avoid long, thin triangles.
    const unique=[...new Map(ring.map(p=>[vertex(p),p])).values()];
    while(unique.length>=3){
      let best=-1,score=0;
      for(const [i,b] of unique.entries()){
        const a=unique.at(i-1),c=unique[(i+1)%unique.length];
        const area=Math.abs(cross(a,b,c));
        // Never bridge over a remaining vertex on the new diagonal.
        if(unique.length>3 && unique.some(p=>p!==a&&p!==b&&p!==c&&Math.abs(cross(a,c,p))<1e-8))continue;
        const quality=area/Math.max(1e-9,(a[0]-c[0])**2+(a[1]-c[1])**2);
        if(quality>score){score=quality;best=i;}
      }
      if(best<0)return;
      emit([unique.at(best-1),unique[best],unique[(best+1)%unique.length]]);
      unique.splice(best,1);
    }
  }
  function pave(tri,near){
    const pieces=[];
    let remaining=[tri];
    for(const {ring,name} of near){
      const next=[];
      for(const poly of remaining){
        let inside=poly;
        const scraps=[];
        for(let k=0;k<4&&inside.length>=3;k++){
          const [keep,rest]=split(inside,ring[k],ring[(k+1)%4]);
          if(rest.length>=3)scraps.push(rest);
          inside=keep;
        }
        if(inside.length>=3){if(!concrete||name==="walk")pieces.push(inside);next.push(...scraps);}
        else next.push(poly);
      }
      remaining=next;
    }
    return pieces;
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
        if(!near.length || (concrete&&!near.some(r=>r.name==="walk")))continue;
        const at=(a,b)=>[x+a*step,z+b*step,rows[j+b][i+a]/(step===5?ib.unitsPerMetre:100)];
        const nw=at(0,0),ne=at(1,0),sw=at(0,1),se=at(1,1);
        if([nw,ne,sw,se].some(v=>v[2]<0))continue;
        const pieces=[...pave([nw,sw,ne],near),...pave([ne,sw,se],near)];
        if(near.some(r=>r.name==="corner")){
          // Both halves need the same breakpoints on the ground diagonal.
          const points=pieces.flat();
          for(const poly of pieces)stitch(poly,points);
        }else pieces.forEach(emit);
      }
    }
  }
  return {vertices,faces};
}
const {vertices,faces}=cook(false);
// Add concrete last. Subtract the entire road union including corner
// returns before emitting flush walks on the same ground triangles.
const driveways=[];
function frontage(line,access){
  for(const center of access)driveways.push({line,center});
  const edge=local()+1.8;
  road("walk",line,()=>edge);
  // Estimated paired lot accesses. Flare to 6 m at the walk and
  // taper to 5 m at the lot. Leave both ends inside the traced block.
  for(const x of access)for(const side of [-1,1]){
    const point=(dx,d)=>[x+dx,sample(line,0,x+dx)[1]+side*d];
    strip("walk",[point(-3,edge),point(3,edge),point(2.5,10),point(-2.5,10)]);
  }
}
const west=[3010,3200,3420];
frontage([...links.elmBeach,elmJoin],[...west,3650,3930,4170]);
for(const line of residential)frontage(line,west);
const walks=cook(true);
// Probe inside, centre and outer wheel paths after conversion to engine
// precision. A missing face or a second asphalt owner is a generation error.
const buckets=new Map();
const flat=vertices.map(([x,,z])=>[Math.fround(x/1000),Math.fround(z/1000)]);
const cell=v=>Math.floor(v/10);
for(const face of faces){
  const tri=face.map(i=>flat[i]);
  const xs=tri.map(p=>cell(p[0])),zs=tri.map(p=>cell(p[1]));
  for(let i=Math.min(...xs);i<=Math.max(...xs);i++)for(let j=Math.min(...zs);j<=Math.max(...zs);j++){
    const id=i+10000*j;
    if(!buckets.has(id))buckets.set(id,[]);
    buckets.get(id).push(tri);
  }
}
for(const [x,z,sx,sz] of turns)for(let i=0;i<=48;i++){
  const c=Math.cos(i*Math.PI/96),s=Math.sin(i*Math.PI/96);
  for(const r of [6.4,6.55,7.35,8.15])for(const a of [-1.32,0,1.32]){
    const p=[x+sx*(9.15-r*c+a*s),z+sz*(9.15-r*s-a*c)];
    const near=buckets.get(cell(p[0])+10000*cell(p[1]))??[];
    const hits=near.filter(t=>t.every((v,j)=>cross(v,t[(j+1)%3],p)<=0));
    if(hits.length!==1)throw Error("Check corner pavement at "+p);
  }
}
// A dry 10 m page boundary between Third and Fourth. The west and
// east sections are cooked independently, retaining the per-deck limit.
const boundaryMM=Math.round((ib.patches[0].x+520)*1000);
// Validate both materials independently against the native deck budget.
const parts=[];
for(const surface of [{vertices,faces},walks]){
  const counts=[0,0];
  for(const face of surface.faces){
    const xs=face.map(i=>surface.vertices[i][0]);
    if(Math.min(...xs)<boundaryMM&&Math.max(...xs)>boundaryMM)throw Error("Road straddles page split");
    counts[Number(Math.max(...xs)>boundaryMM)]++;
  }
  parts.push(...counts);
}
if(parts.some(n=>!n||n>20480))throw Error("Check native deck budget");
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
const data=JSON.stringify({vertices,faces,boundaryMM})+"\n";
const concreteData=JSON.stringify({...walks,boundaryMM,access:driveways.map(({line,center})=>
  [center,sample(line,0,center)[1]])})+"\n";
const concretePath="avenlab-server/src/world/ibShoreWalks.json";
const path="avenlab-server/src/world/ibShoreRoads.json";
const apronPath="avenlab-server/src/world/ibShoreApron.json",apronData=JSON.stringify(patches)+"\n";
const walkPath="avenlab-server/src/world/ibPalmOpenings.json",walkData=JSON.stringify(openings)+"\n";
if(process.argv.includes("--check")){
  if(readFileSync(concretePath,"utf8")!==concreteData)throw Error("IB concrete is stale");
  if(readFileSync(walkPath,"utf8")!==walkData)throw Error("Palm walk openings are stale");
  if(readFileSync(apronPath,"utf8")!==apronData)throw Error("IB dry braking margins are stale");
  if(readFileSync(path,"utf8")!==data)throw Error("IB shore roads are stale");
}else {writeFileSync(concretePath,concreteData);writeFileSync(walkPath,walkData);writeFileSync(path,data);writeFileSync(apronPath,apronData);}
