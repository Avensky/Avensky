// The imported survey has a common SR-54 median. Locate each carriageway
// by its outside travel lane on the respective Sweetwater levee. Keep the
// interchange IDs, local streets and the cut points at the other freeways.
import {applySweetwaterSouth} from './sweetwaterSouth.mjs';
import {fitSweetwaterEast} from './sweetwaterEast.mjs';
import {fitSweetwater805} from './sweetwater805.mjs';
const lane=3.65;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const direction=(a,b)=>[(b[0]-a[0])/distance(a,b),(b[2]-a[2])/distance(a,b)];
const side=([x,y,z], [dx,dz],d)=>[x-dz*d,y,z+dx*d];
const at=(p,axis,d)=>[p[0]+axis[0]*d,p[1],p[2]+axis[1]*d];
const guide=(p,n)=>side(p,[p[4],-p[3]],(n-1)*lane/2);
const unit=(a,b)=>[a/Math.hypot(a,b),b/Math.hypot(a,b)];
const outside=row=>row.slice(0,3);

// x, deck height, z. The first port of each bank is shared with the two
// stacked connectors. Further east, keep the trail clear from edge to edge.
const eb=[[547,19.8,895],[609,19.8,847],[692,19.5,788],[811,19.8,705],
  [970,16,612],[1150,14,550],[1589,19,529],[1660,22,514]];
const wb=[[1628,22,389],[1570,19,400],[1108,13,426],[915,15,496],
  [758,21.2,586],[637,20.8,669],[550,15.95,748],[476,21.55,802]];
function ports(points,east) {
  return points.map((point,i)=>{
    let axis=direction(points[Math.max(0,i-1)],points[Math.min(points.length-1,i+1)]);
    if(east?i===0:i===points.length-1)axis=east?unit(.796,-.605):unit(-.796,.605);
    return {point,axis};
  });
}
// Piecewise Hermite plan curves with a common tangent at each shared port.
// A bidirectional grade envelope fixes the endpoints and caps each approach.
function sample(points,first,last,spacing=13){
  const out=[];
  const axes=points.map((p,i)=>i===0?first:i===points.length-1?last:direction(points[i-1],points[i+1]));
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=distance(a,b),steps=Math.max(2,Math.ceil(d/spacing));
    const c=at(a,axes[i-1],d/3),e=at(b,axes[i],-d/3);
    for(let j=i===1?0:1;j<=steps;j++){
      const t=j/steps,u=1-t;
      const p=a.map((v,k)=>v*u**3+3*c[k]*t*u*u+3*e[k]*t*t*u+b[k]*t**3);
      p[1]=a[1]+(b[1]-a[1])*t;
      out.push(p);
    }
  }
  // Blend the changes of gradient over consecutive road stations.
  for(let pass=0;pass<3;pass++){
    const heights=out.map(p=>p[1]);
    for(let i=1;i<out.length-1;i++){
      const t=distance(out[i-1],out[i])/(distance(out[i-1],out[i])+distance(out[i],out[i+1]));
      out[i][1]=(heights[i]+heights[i-1]*(1-t)+heights[i+1]*t)/2;
    }
  }
  return out;
}
function ribbon(road,points,first,last,n){
  const freeway=road.kind==='freeway',width=n*lane+(freeway||n===2?6:2.75);
  const axes=points.map((p,i)=>i===0?first:i===points.length-1?last:direction(points[i-1],points[i+1]));
  const center=points.map((p,i)=>freeway?side(p,axes[i],-(n-1)*lane/2):p);
  const rows=[];let length=0;
  for(let i=0;i<center.length;i++){
    if(i)length+=distance(center[i-1],center[i]);
    const [dx,dz]=axes[i];rows.push([...center[i],-dz,dx,length,width/2,width/2]);
  }
  const reach=rows.map((r,i)=>i?.079*distance(r,rows[i-1]):0);
  const lo=[rows[0][1]],hi=[lo[0]];
  for(let i=1;i<rows.length;i++){lo.push(lo[i-1]-reach[i]);hi.push(hi[i-1]+reach[i]);}
  for(let i=rows.length-1;i>0;i--){
    const y=rows[i][1];
    if(y<lo[i]-1e-6||y>hi[i]+1e-6)throw Error('Infeasible grade on '+road.id);
    rows[i-1][1]=Math.max(y-reach[i],lo[i-1],Math.min(y+reach[i],hi[i-1],rows[i-1][1]));
  }
  const cap=(r,d)=>[...at(r,[r[4],-r[3]],d),r[3],r[4],r[5]+d,r[6],r[7]];
  return {...road,width,lanes:{forward:n,backward:0},length,points:rows.map(outside),
    rows:[cap(rows[0],-.15),...rows,cap(rows.at(-1),.15)]};
}
const connectors={
  'ramp-i5-sr54-1-after-e-merge':[[443,19,965],[494,19.8,943],[561,19.8,888]],
  // Follow the 4% rise of SR-54 west through the shared pavement. A low
  // crest leaves a lip where the outer wheels leave the shared shoulder.
  'ramp-i5-sr54-3':[[506,17.78,764],[460,15.05,764],[424,14.4,767],[363,10.2,766],[328,5.5,735]],
};
function banks(source){
  const byId=new Map(source.roads.map(r=>[r.id,r])),updates=new Map(),junctions=new Map();
  for(const east of [true,false]){
    const ends=ports(east?eb:wb,east);
    for(let i=1;i<ends.length;i++){
      const road=byId.get('sr54-'+(east?'east-'+(i+1):'west-'+i));
      const a=ends[i-1],b=ends[i];
      const knots=i===(east?6:2)?[east?[1308,17.8,531]:[1390,18.1,407],east?[1475,18.5,540]:[1260,17.6,405]]:[];
      const points=sample([a.point,...knots,b.point],a.axis,b.axis,18);
      if(road.id==='sr54-west-7')for(const p of points){
        const s=distance(p,a.point);
        p[1]=a.point[1]+Math.min(b.point[1]-a.point[1],s*.04+Math.max(0,s-30)*.033);
      }
      points.at(-1)[1]=b.point[1];
      updates.set(road.id,ribbon(road,points,a.axis,b.axis,4));
      junctions.set(road.from,a);junctions.set(road.to,b);
    }
  }
  for(const road of source.roads){
    if(road.kind!=='ramp'||(!junctions.has(road.from)&&!junctions.has(road.to)))continue;
    const hill=road.id==='ramp-i5-sr54-3',nb=road.id==='ramp-i5-sr54-1-after-e-merge';
    const old=source.edges.find(e=>e.id===road.id).points;
    const a=junctions.get(road.from)??{point:old[0],axis:direction(old[0],old[1])};
    const b=junctions.get(road.to)??{point:old.at(-1),axis:direction(old.at(-2),old.at(-1))};
    if(road.id.startsWith('ramp-i805-sr54-')){
      updates.set(road.id,fitSweetwater805(road,a,b,sample,ribbon,updates,byId));
      continue;
    }
    const eastRamp=fitSweetwaterEast(road,a,b,{sample,ribbon});
    if(eastRamp){updates.set(road.id,eastRamp);continue;}
    const initial=hill?side(a.point,a.axis,-lane/2):a.point;
    const last=hill?side(b.point,b.axis,1.5*lane):nb?side(b.point,b.axis,-lane/2):b.point;
    const knots=connectors[road.id];
    if(!knots)throw Error('No alignment for relocated SR-54 junction '+road.id);
    const points=sample([initial,...knots,last],a.axis,b.axis,hill?2.48:12);
    if(hill){
      // Follow the common entry grade through the fork. Lower the crest
      // under the I-805 connector, then return to the surveyed descent.
      // ribbon() limits the rate of change across both sides of the crest.
      for(const p of points){
        const weight=Math.max(0,Math.min(1,(522-p[0])/33,(p[0]-440)/49));
        p[1]-=.76*weight;
      }
      const main=byId.get('i5-north-4-after-e-merge').rows;
      // The hill joins at the two outer northbound lanes. Match the main
      // longitudinal grade throughout the shared shoulder, up to the gore.
      for(const p of points)if(p[0]<324){
        const i=main.findIndex(r=>r[2]<=p[2]);
        if(i>0){
          const l=main[i-1],r=main[i];
          p[1]=l[1]+(r[1]-l[1])*(p[2]-l[2])/(r[2]-l[2]);
        }
      }
      points.at(-1)[1]=b.point[1];
    }
    updates.set(road.id,ribbon(road,points,a.axis,b.axis,hill||nb?2:1));
  }
  const roads=source.roads.map(r=>updates.get(r.id)??r);
  const nodes=source.nodes.map(n=>junctions.has(n.id)?{...n,position:junctions.get(n.id).point}:n);
  const edges=source.edges.map(e=>{
    const road=updates.get(e.id);if(!road)return e;
    const points=road.rows.slice(1,-1).map(p=>road.kind==='freeway'?guide(p,4):outside(p));
    return {...e,points,length:points.slice(1).reduce((sum,p,i)=>sum+distance(p,points[i]),0)};
  });
  const aprons=source.aprons.filter(a=>!updates.has(a.from)&&!updates.has(a.to));
  const supports=source.supports.flatMap(p=>{
    if(p.roadId==='ramp-i5-sr54-3')return []; // supported on the north bank
    const r=updates.get(p.roadId);if(!r)return [p];
    const prev=byId.get(p.roadId);
    const fraction=Number(p.id.split('-').at(-1))/prev.length;
    const row=r.rows.find(q=>q[5]>=r.length*fraction);
    if(!row||row[5]<18||row[5]>r.length-18)return [];
    return [{...p,position:[row[0],-7.5,row[2]],size:[p.size[0],row[1]+7.5-.55,p.size[2]],yaw:Math.atan2(row[3],row[4])*180/Math.PI}];
  });
  return {...source,roads,nodes,edges,aprons,supports};
}
// Two receiving lanes join the four I-5 north through lanes. Drop one
// lane at a time on the dry side of the marsh, upstream of Coronado.
function northMerge(source){
  const trunk=source.roads.find(r=>r.id==='i5-north-5');
  const stations=trunk.rows.slice(1,-1),cut=stations.findIndex(p=>p[2]<446),end=stations.findIndex(p=>p[2]<358);
  const merge='i5-north-5-merge',taper='i5-north-5-taper';
  const atCut='i5:reverse:54-merge',atEnd='i5:reverse:54-taper';
  const port=p=>guide(p,4);
  function section(id,start,finish,count,from,to){
    const shift=(count-4)*lane/2,width=count*lane+6;
    const rows=[];let length=0;
    for(let i=start;i<=finish;i++){
      const p=stations[i],axis=[p[4],-p[3]],q=side(p,axis,shift);
      if(rows.length)length+=distance(rows.at(-1),q);
      const d=p[5]-stations[start][5];
      const apron=id===merge?0:lane*Math.max(0,1-d/65);
      const w=id===trunk.id?Math.min(1,d/80):0;
      const left=width/2+w*(p[6]-width/2),right=width/2+apron+w*(p[7]-width/2);
      rows.push([...q,p[3],p[4],length,left,right]);
    }
    const cap=(r,d)=>[...at(r,[r[4],-r[3]],d),r[3],r[4],r[5]+d,r[6],r[7]];
    const tail=cap(rows.at(-1),id===trunk.id?1.25:.15);
    const points=rows.map(outside);
    return {...trunk,id,points,rows:[cap(rows[0],-.15),...rows,tail],length,
      width:id===trunk.id?trunk.width:width,lanes:{forward:count,backward:0},from,to};
  }
  const parts=[section(merge,0,cut,6,trunk.from,atCut),section(taper,cut,end,5,atCut,atEnd),
    section(trunk.id,end,stations.length-1,4,atEnd,trunk.to)];
  const roads=source.roads.flatMap(r=>r.id===trunk.id?parts:[r]);
  const nodes=[...source.nodes,{id:atCut,kind:'freeway-socket',position:port(stations[cut])},
    {id:atEnd,kind:'freeway-socket',position:port(stations[end])}];
  const edges=source.edges.flatMap(e=>e.id!==trunk.id?[e]:parts.map(r=>{
    const points=r.rows.slice(1,-1).map(p=>guide(p,r.lanes.forward));
    return {...e,id:r.id,roadId:r.id,from:r.from,to:r.to,points,length:points.slice(1).reduce((s,p,i)=>s+distance(p,points[i]),0)};
  }));
  const connections=source.connections.map(c=>c.to===trunk.id?{...c,to:merge,toEdge:merge}:c);
  for(let i=1;i<parts.length;i++){
    const a=parts[i-1].id,b=parts[i].id;
    connections.push({from:a,fromEdge:a,to:b,toEdge:b,via:parts[i].from,kind:'continuation'});
  }
  const routes=source.routes.map(r=>{
    if(!r.edgeIds.includes(trunk.id))return r;
    const split=id=>id===trunk.id?[merge,taper,id]:[id];
    return {...r,roadIds:r.roadIds.flatMap(split),edgeIds:r.edgeIds.flatMap(split),
      steps:r.steps.flatMap(step=>split(step.roadId).map(roadId=>({...step,roadId})))};
  });
  const aprons=source.aprons.filter(a=>a.to!==trunk.id&&a.from!==trunk.id);
  return {...source,roads,nodes,edges,connections,routes,aprons};
}
export function installSweetwater(source){
  const fitted=northMerge(applySweetwaterSouth(banks(source)));
  const edges=new Map(fitted.edges.map(edge=>[edge.id,edge]));
  const routes=fitted.routes.map(route=>{
    let length=0;
    const steps=route.steps.map((step,i)=>{
      const s=length;length+=edges.get(route.edgeIds[i]).length;
      return {...step,s};
    });
    return {...route,length,steps};
  });
  return {...fitted,routes};
}
