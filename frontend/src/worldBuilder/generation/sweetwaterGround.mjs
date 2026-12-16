import { terrainPatch } from '../document/terrainGrid.ts';
import { terrainFaces, landSurvey } from './landSurvey.ts';
import {southBikePrefix} from './sweetwaterBikeway.mjs';

// Dredging inserts a full row or column even if only one corner needs a
// break in slope. Partition the dense bay tiles into contiguous strips.
// Retain the same normalized vertices, tile frame and streaming coverage.
// Delete a column only if the entire interval is a straight extrusion
// (all old diagonals lie on the same plane as the retained pair).
function compactTile(tile) {
  const {columns,points}=tile.terrain;
  const rows=[];
  for(let i=0;i<points.length;i+=columns)rows.push(points.slice(i,i+columns));
  const tolerance=.00001/tile.size[1];
  const plans=[{cost:0}];
  for(let end=1;end<rows.length;end++){
    for(let start=0;start<end;start++){
      const band=rows.slice(start,end+1),keep=[columns-1];
      for(let j=columns-2;j>0;j--){
        const right=keep.at(-1),a=band[0][j-1],b=band[0][right];
        const dy=b[1]-a[1];
        if(!band.every(row=>{
          const first=row[j-1];
          for(let k=j;k<=right;k++){
            const [x,y,z]=row[k], t=(x-a[0])/(b[0]-a[0]);
            if(z!==first[2]||x!==band[0][k][0]||Math.abs(y-first[1]-dy*t)>tolerance)return false;
          }
          return true;
        }))keep.push(j);
      }
      keep.push(0);
      // Charge each additional stream object the cost of 24 triangles.
      const cost=plans[start].cost+24+2*(end-start)*(keep.length-1);
      if(!plans[end]||cost<plans[end].cost)plans[end]={cost,start,keep:keep.reverse()};
    }
  }
  const strips=[];
  for(let end=rows.length-1;end;){
    const {start,keep}=plans[end];
    const grid=rows.slice(start,end+1).flatMap(row=>keep.map(k=>row[k]));
    strips.unshift({...tile,id:start?tile.id+'-band-'+start:tile.id,
      terrain:{...tile.terrain,columns:keep.length,points:grid}});
    end=start;
  }
  return strips;
}

export function compactBayFloor(objects) {
  for(const id of ['binational-land-8-30','binational-land-10-30','binational-land-12-30','binational-land-12-32']){
    const i=objects.findIndex(o=>o.id===id);
    if(i!==-1 && !objects[i+1]?.id.startsWith(id+'-band-'))objects.splice(i,1,...compactTile(objects[i]));
  }
}

const mix=(p,q,t)=>p.map((v,i)=>v+t*(q[i]-v));
const gap=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2]);
const cross=(a,b,p)=>(b[0]-a[0])*(p[2]-a[2])-(b[2]-a[2])*(p[0]-a[0]);
const bounds=points=>({
  x0:Math.min(...points.map(p=>p[0])),x1:Math.max(...points.map(p=>p[0])),
  z0:Math.min(...points.map(p=>p[2])),z1:Math.max(...points.map(p=>p[2]))
});
export function clearance(objects){
  const planes=[];
  function add(a,b,c){
    const det=cross(a,b,c);
    if(Math.abs(det)<1e-9)return;
    const y=(p)=>a[1]+((b[1]-a[1])*cross(a,p,c)+(c[1]-a[1])*cross(a,b,p))/det;
    planes.push({...bounds([a,b,c]),tri:det>0?[a,b,c]:[c,b,a],y});
  }
  for(const face of terrainFaces(objects.filter(o=>o.terrain?.surface==='firm')))add(...face);
  for(const obj of objects.filter(o=>['trolley-track','parcel-foundation','garage'].includes(o.piece))){
    const [x,y,z]=obj.position,[sx,,sz]=obj.size;
    const c=Math.cos(obj.yaw*Math.PI/180),s=Math.sin(obj.yaw*Math.PI/180);
    const [a,b,d,e]=[[-1,-1],[1,-1],[-1,1],[1,1]].map(([i,j])=>
      [x+c*i*sx/2+s*j*sz/2,y-.25,z-s*i*sx/2+c*j*sz/2]);
    add(a,b,d);add(b,d,e);
  }
  return (a,b)=>{
    const box=bounds([...a,...b]);
    const nearby=planes.filter(q=>q.x1>=box.x0&&q.x0<=box.x1&&q.z1>=box.z0&&q.z0<=box.z1);
    // The extrema of height difference occur on vertices of the clipped polygon.
    function clear(poly){
      if(cross(...poly)<.0001)return false;
      for(const {tri,y} of nearby){
        let pts=poly;
        for(let k=0;k<3&&pts.length;k++){
          const p=tri[k],q=tri[(k+1)%3],next=[];
          let u=pts.at(-1),du=cross(p,q,u);
          for(const v of pts){
            const dv=cross(p,q,v);
            if((dv>=0)!==(du>=0))next.push(mix(u,v,du/(du-dv)));
            if(dv>=0)next.push(v);
            u=v;du=dv;
          }
          pts=next;
        }
        if(pts.some(p=>p[1]>y(p)-.012))return false;
      }
      return true;
    }
    for(let i=1;i<a.length;i++){
      if(!clear([a[i-1],b[i-1],a[i]])||!clear([a[i],b[i-1],b[i]]))return false;
    }
    return true;
  };
}
// Pads at the two approaches, along the divided river banks and beneath
// the two descending landings. Leave the active channel and inlet open.
function gradeZone(id,x,z){
  // Keep the E Street crossing open over the rising northbound exit.
  if(/^ramp-i5-sr54-1-/.test(id))return z>=1050;
  // I-5S to SR-54E climbs on the dry approach first, then stays on its
  // continuous bridge. Never introduce fill in the middle of either flyover.
  if(/^ramp-i5-sr54-2-/.test(id))return z<=775;
  if(/^ramp-i5-sr54-4-/.test(id))return false;
  // The E Street feeder starts on the higher local ridge; keep the
  // undercrossing below it open and only grade its dry terminal approach.
  if(/^e-street-to-sr54-east-/.test(id))return z>=1140;
  if(/^sr54-east-[12]-/.test(id))return false; // Shared embankment at the merge.
  if(id.startsWith('sr54-west-'))return x>=424 && x<=1632;
  if(id.startsWith('sr54-'))return x>=540 && x<=1632;
  if(id.startsWith('i5-north-'))return z>430&&z<865||z>=990&&z<=1220;
  if(id.startsWith('i5-south-'))return z>445&&z<867||z>=1080&&z<=1220;
  return /^(?:ramp-i5-e-street|ramp-sr54-i5-landing|ramp-e-street-signal)-/.test(id)&&z>=1095;
}
// Round the verges without changing the road-facing crest or the seated
// toe. At a cap retain the original plane, so the adjoining terrain still
// shares its exact edge. Extra columns are restricted to the local ramps.
export function roundedGradeRows(rows,clear){
  const section=(p,ease)=>{
    const side=(a,b)=>[0,1/3,2/3,1].map(t=>{
      const q=mix(a,b,t);
      q[1]=a[1]+(b[1]-a[1])*(t+ease*(t*t*(3-2*t)-t));
      return q;
    });
    return [...side(p[0],p[1]),...side(p[3],p[2]).reverse()];
  };
  for(const amount of [1,.5,.25,0]){
    const result=rows.map((row,i)=>section(row,amount*Math.min(1,i,rows.length-1-i)));
    if(result.slice(1).every((row,i)=>clear(result[i],row)))return result;
  }
  return rows;
}

function fitRows(rows){
  const out=[rows[0]];
  function fit(i,j){
    let worst=1,split;
    for(let k=i+1;k<j;k++)for(let side=0;side<2;side++){
      const a=rows[i][side],b=rows[j][side],p=rows[k][side];
      const q=mix(a,b,gap(a,p)/gap(a,b));
      const e=Math.max(gap(p,q)/.34,Math.abs(p[1]-q[1])/.018);
      if(e>worst){worst=e;split=k}
    }
    if(split){fit(i,split);fit(split,j)}else out.push(rows[j]);
  }
  fit(0,rows.length-1);
  return out;
}

// Sweep a single bank under both entering lane pairs. The station axis
// follows SR-54 east. Positive cross slope distance points toward E Street.
// Each row pins the river toe outside the fairway and fans the inland toe
// out into the low flats. East of the merge this gives a long climb back
// onto the outside shoulder instead of a wall under the edge of the slab.
function eastLanding(objects,join,clear){
  const station=([x,,z])=>.8*(x-410)-.6*(z-950);
  const lateral=([x,,z])=>.6*(x-410)+.8*(z-950);
  const point=(s,n,y)=>[410+.8*s+.6*n,y,950-.6*s+.8*n];
  const edges=[];
  for(const o of objects){
    if(!/^south-bay-(?:sr54-east-[12]-|ramp-i5-sr54-1-after-e-merge-)/.test(o.id)||!o.terrain?.traffic)continue;
    const pts=o.terrain.points.map(p=>p.map((v,i)=>o.position[i]+o.size[i]*v));
    for(let k=2;k<pts.length;k++)edges.push([pts[k-2],pts[k]]);
  }
  // Station, river toe and inland toe, in metres. The first section
  // seats the abutment just beyond the railway reservation.
  const stations=[
    [0,-20,74],[10,-17,91],[18,-15,105],[29,-13,125],[49,-10,157],
    [65,-9,180],[82,-8,191],[111,-7,197],[126,-7,155],[135,-7,112],
  ];
  const rows=[[point(-10,-20,-5.7),point(-10,-13,-3),point(-10,20,-2),point(-10,34,-.3)]];
  for(const [s,river,inland] of stations){
    const hits=[];
    for(const [a,b] of edges){
      const d=station(b)-station(a);
      if(Math.abs(d)<1e-6)continue;
      const t=(s-station(a))/d;
      if(t>=0&&t<=1)hits.push(mix(a,b,t));
    }
    hits.sort((a,b)=>lateral(a)-lateral(b));
    if(hits.length<2)throw Error('Missing eastbound landing pavement at station '+s);
    // Leave a little more tolerance where the two ramps are still climbing.
    const a=hits[0],b=hits.at(-1),cover=s<20 ? .08 : .048;
    rows.push([point(s,river,-5.7),point(s,lateral(a)-2,a[1]-cover),
      point(s,lateral(b)+1.8,b[1]-cover),point(s,inland,-.3)]);
  }
  // Reserve the low south-bank bikeway before the common embankment is
  // seated. On the compressed inner bank the first few metres of deck
  // become a short cantilever/bridge edge above the trail. The inland
  // crest and the other lane pair remain supported at their original level.
  const bike=[];
  for(const o of objects.filter(o=>o.id.startsWith(southBikePrefix)&&o.terrain?.surface==='firm')){
    const pts=o.terrain.points.map(p=>p.map((v,i)=>o.position[i]+o.size[i]*v));
    for(let k=2;k<pts.length;k++)bike.push([pts[k-2],pts[k]]);
  }
  function reserve(s){
    let edge=-Infinity;
    // A small longitudinal envelope guards the chord between adjacent rows.
    for(const [a,b] of bike){
      const u=station(a),v=station(b);
      if(Math.max(u,v)<s-8||Math.min(u,v)>s+8)continue;
      for(const q of [a,b])edge=Math.max(edge,lateral(q));
    }
    return edge+.55;
  }
  for(let i=0;i<rows.length;i++){
    const row=rows[i],s=station(row[0]),n=reserve(s);
    if(!Number.isFinite(n)||n<=lateral(row[0]))continue;
    const inside=lateral(row[2]);
    if(n+2.5>=inside-1)throw Error('South-bank bikeway would remove the eastbound crest at '+s);
    row[0]=point(s,n,row[0][1]);
    if(lateral(row[1])<n+2.5)row[1]=point(s,n+2.5,row[1][1]);
  }
  rows.push(join);
  for(let i=1;i<rows.length;i++){
    if(!clear(rows[i-1],rows[i]))throw Error('Eastbound landing overlaps a lower road near section '+i);
  }
  return rows;
}

export function sweetwaterGround(objects){
  compactBayFloor(objects);
  if(objects.some(o=>o.id.startsWith('south-bay-grade-')))return [];
  const clear=clearance(objects);
  const bed=landSurvey(objects.filter(o=>['grass','sand','dirt'].includes(o.terrain?.surface)));
  const banks=[],ends=[],add=[];
  // Grade the two shoulders independently. Where another road narrows the
  // right of way, pull the fill inside the slab or leave a bridge opening.
  const scales=[1,.65,.35,.15,.06,.02];
  function row([a,b],i,j){
    const side=(p,q,n)=>{
      const scale=scales[n];
      const [x,y,z]=p,d=gap(p,q),nx=(x-q[0])/d,nz=(z-q[2])/d;
      const h=(t)=>bed(x+t*nx,z+t*nz,-3);
      // The straight approaches north of the river have open land outside
      // both carriageways. Ease out to a broad return slope on the dry
      // verge. Leave the median and the grade at the bike bridge alone.
      const median=304-.23*(z-546);
      const outer=x>248 && x<370 && (x-median)*nx>12;
      const blend=outer?Math.max(0,Math.min(1,(z-450)/45,(608-z)/40)):0;
      const reach=Math.max(3+14*blend,Math.min(29,(y-h(0))*1.65))*scale;
      const pad=scale>.1 ? .40 : scale>.03 ? 0 : -1.85;
      const w=pad+reach;
      return [[x+w*nx,Math.min(y-.18,h(w)-.18),z+w*nz],[x+pad*nx,y-(pad<0 ? .15 : .048),z+pad*nz]];
    };
    return [...side(a,b,i),...side(b,a,j).reverse()];
  }
  for(const o of objects){
    if(!o.terrain?.traffic||!o.id.startsWith('south-bay-')||o.yaw)continue;
    const id=o.id.slice(10),rows=[];
    const points=o.terrain.points.map(p=>p.map((v,i)=>o.position[i]+o.size[i]*v));
    for(let i=0;i<points.length;i+=2){
      const [a,b]=[points[i],points[i+1]], [x,,z]=mix(a,b,.5);
      if((!i||i===points.length-2)&&gap(a,points[i?i-2:i+2])<2)continue;
      if(gradeZone(id,x,z)&&(!rows.length||gap(a,rows.at(-1)[0])>2))rows.push([a,b]);
    }
    if(rows.length<2)continue;
    const sections=fitRows(rows);
    let strip=[],run=0;
    function flush(){
      if(strip.length>=2&&gap(strip[0][1],strip.at(-1)[1])>6){

        // Embed the feet below the existing ground, including low spots
        // between stations. Surface points next to the pavement are fixed.
        function seat(a,b){
          let error=0;
          for(let i=0,n=Math.ceil(gap(a,b));i<=n;i++){
            const [x,y,z]=mix(a,b,i/n);
            error=Math.max(error,y-bed(x,z,-3)+.12);
          }
          a[1]-=error;b[1]-=error;
        }
        for(let i=1;i<strip.length;i++){
          for(const col of [0,3])seat(strip[i-1][col],strip[i][col]);
        }
        const first=strip[0],last=strip.at(-1);
        for(const a of [first,last])seat(a[0],a[3]);
        const name='south-bay-grade-'+id+'-'+run++;
        banks.push({name,strip});
        ends.push({id:name+'-a',p:first},{id:name+'-b',p:last.slice().reverse()});
      }
      strip=[];
    }
    // A shared row uses the narrower fit of its two adjacent spans. Check
    // the resulting tapered triangles a second time before installing them.
    const fit=sections.map(()=>[0,0]),valid=[];
    for(let k=1;k<sections.length;k++){
      const a=sections[k-1],b=sections[k];
      const usable=(i,j)=>clear(row(a,i,j),row(b,i,j));
      let n=0;
      while(n<scales.length&&!usable(n,n))n++;
      if(n===scales.length)continue;
      const sides=[n,n];
      for(let i=0;i<n;i++)if(usable(i,n)){sides[0]=i;break}
      for(let j=0;j<n;j++)if(usable(sides[0],j)){sides[1]=j;break}
      for(let d=0;d<2;d++){
        for(const p of [fit[k-1],fit[k]])p[d]=Math.max(p[d],sides[d]);
      }
      valid[k]=true;
    }
    for(let k=1;k<sections.length;k++){
      const a=row(sections[k-1],...fit[k-1]),b=row(sections[k],...fit[k]);
      if(!valid[k]||!clear(a,b)){flush();continue}
      if(!strip.length)strip.push(a);
      strip.push(b);
    }
    flush();
  }
  const receiver=banks.find(bank=>bank.name.startsWith('south-bay-grade-sr54-east-3-'));
  if(receiver && objects.some(o=>o.id.startsWith('south-bay-sr54-east-1-'))){
    const name='south-bay-grade-east-landing';
    const strip=eastLanding(objects,receiver.strip[0],clear);
    banks.push({name,strip});
    ends.push({id:name+'-b',p:strip.at(-1).slice().reverse()});
  }
  if(objects.some(o=>o.id.startsWith('south-bay-ramp-e-street-signal-'))){
    // Z, west toe, west and east crests, east toe and crest heights.
    // Taper away from I-5 and leave the fenced bikeway clear.
    const hillside=rows=>rows.map(([z,w,a,b,e,y,h=y])=>
      [[e,-3.5,z],[b,h,z],[a,y,z],[w,-3.5,z]]);
    const branch=hillside([
      [1014,206,222,227,233,-3],
      [1031,212,237,249,259,10.09],
      [1057,218,247,261,268,10.025],
      [1085,224,259,274,291,11.78],
      [1113,238,272,288,295,13.55],
      [1120,245,277,288,297,-3],
    ]);
    const landing=hillside([
      [1147,318,324,333,342,-3],
      [1155,323,330,350,361,16.8],
      [1171,333,341,364,367,16.85],
      [1183,341,349,369,372,16.85],
      [1194,363,364,374,378,16.85],
      [1223,363,371,386,390,16.85],
      [1240,365,380,395,397,16.53,16.85],
      [1278,394,400,410,415,-3],
    ]);
    for(const [id,strip] of [['hill',landing],['branch',branch]]){
      for(let i=1;i<strip.length;i++){
        if(!clear(strip[i-1],strip[i]))throw Error('E Street '+id+' clearance at section '+i);
      }
      banks.push({name:'south-bay-grade-e-street-'+id,strip});
    }
  }
  for(const {id,p} of ends){
    const link=ends.find(other=>other.p!==p&&p.every((a,i)=>gap(a,other.p[3-i])<.001));
    if(link){
      for(const k of [0,3])p[k][1]=link.p[3-k][1]=Math.min(p[k][1],link.p[3-k][1]);
      continue;
    }
    add.push(terrainPatch(id,'Sweetwater · abutment',[[p[0],p[1]],[p[3],p[2]]],
      '#a69379','terrain-grid','dirt'));
  }
  for(const {name,strip} of banks){
    const paired=/^south-bay-grade-(?:ramp-i5-sr54-[12]-|ramp-sr54-i5-landing-|e-street-to-sr54-east-|sr54-west-(?:8|taper)-)/.test(name);
    const smooth=paired?roundedGradeRows(strip,clear):strip;
    add.push(terrainPatch(name,'Sweetwater · graded shoulders',smooth,'#979466','terrain-grid','grass'));
  }
  return add;
}

