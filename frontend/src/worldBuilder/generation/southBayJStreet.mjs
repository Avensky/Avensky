// J Street / Marina Parkway under I-5 in the compressed binational practice frame.
// Caltrans bridge 57-0710 carries I-5 above J Street. The secondary roads here
// connect to the available H Street surface network; Exit 7B's separate ramps
// require their own surveyed gores. All elevations are authored game metres.

// Colorado-side local tie on the existing east approach to H. Split both
// directed edges at the same pavement row to keep the Blue Line crossing on J.
function splitHApproach(source) {
  const original=source.roads.find(road=>road.id==='street-3'), k=17;
  const station=original.rows[k][5], level=original.rows[k][1], node='h-street:j-local';
  const tailId='street-3-east-of-j-local';
  const rows=original.rows.map(row=>{
    const distance=Math.abs(row[5]-station),t=Math.max(0,Math.min(1,(distance-13)/16));
    if(t>=1)return row;
    const result=row.slice(); result[1]=level+t*t*(3-2*t)*(row[1]-level); return result;
  });
  function cap(a,b,amount){
    const t=amount/(b[5]-a[5]);
    return a.map((x,d)=>x+(b[d]-x)*t);
  }
  const first=[...rows.slice(0,k+1),cap(rows[k],rows[k+1],1.25)];
  const tail=[cap(rows[k],rows[k-1],-1.25),...rows.slice(k)].map(row=>{
    const r=row.slice();r[5]-=station;return r;
  });
  const head={...original,to:node,rows:first,points:first.slice(1,-1).map(r=>r.slice(0,3)),length:station};
  const last={...original,id:tailId,from:node,rows:tail,points:tail.slice(1,-1).map(r=>r.slice(0,3)),length:original.length-station};
  const forward=original.id+':forward',reverse=original.id+':reverse';
  const afterForward=tailId+':forward',afterReverse=tailId+':reverse';
  const edges=source.edges.flatMap(edge=>{
    if(edge.roadId!==original.id)return [edge];
    const f=edge.id===forward, pts=(f?edge.points:edge.points.slice().reverse()).map(([x,,z],i)=>{
      const row=rows[i+1],w=Math.max(0,1-Math.abs(row[5]-station)/18);
      return [x+w*(row[0]-x),row[1],z+w*(row[2]-z)];
    });
    const at=k-1, p=pts.slice(0,at+1), q=pts.slice(at);
    return [{...edge,from:f?head.from:node,to:f?node:head.from,points:f?p:p.reverse(),length:head.length},
      {...edge,id:f?afterForward:afterReverse,roadId:tailId,from:f?node:last.to,to:f?last.to:node,points:f?q:q.reverse(),length:last.length}];
  });
  const newEdgeFor=id=>id===forward?afterForward:id===reverse?afterReverse:id;
  const connections=source.connections.map(link=>link.via!==original.to?link:{...link,
    from:link.from===original.id?tailId:link.from,to:link.to===original.id?tailId:link.to,
    fromEdge:newEdgeFor(link.fromEdge),toEdge:newEdgeFor(link.toEdge)});
  connections.push({from:head.id,to:tailId,fromEdge:forward,toEdge:afterForward,via:node,kind:'continuation'},
    {from:tailId,to:head.id,fromEdge:afterReverse,toEdge:reverse,via:node,kind:'continuation'});
  const roads=source.roads.flatMap(road=>road===original?[head,last]:[road]);
  const edgeMap=new Map(edges.map(e=>[e.id,e])), byId=new Map(roads.map(r=>[r.id,r]));
  const routes=source.routes.map(route=>{
    if(!route.edgeIds.some(id=>id===forward||id===reverse))return route;
    const edgeIds=route.edgeIds.flatMap(id=>id===forward?[forward,afterForward]:id===reverse?[afterReverse,reverse]:[id]);
    let length=0;const steps=edgeIds.map(id=>{
      const e=edgeMap.get(id),s=length;length+=e.length;return {s,roadId:e.roadId,text:byId.get(e.roadId).name};
    });
    return {...route,edgeIds,roadIds:steps.map(s=>s.roadId),steps,length};
  });
  const nodes=[...source.nodes,{id:node,position:rows[k].slice(0,3),kind:'surface-junction'}];
  const changedRows=rows.flatMap((r,i)=>Math.abs(r[1]-original.rows[i][1])>1e-8?[i]:[]);
  const jStreetLocalTie={roadId:original.id,tailId,splitRow:k,station,level,changedRows};
  return {...source,roads,edges,connections,routes,nodes,jStreetLocalTie};
}
function newRoad(id,name,from,to,path,width){
  const rows=[];let span=0;
  for(let i=0;i<path.length;i++){
    const p=path[i],a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)],d=Math.hypot(b[0]-a[0],b[2]-a[2]);
    if(i)span+=Math.hypot(p[0]-path[i-1][0],p[2]-path[i-1][2]);
    rows.push([...p,-(b[2]-a[2])/d,(b[0]-a[0])/d,span,width/2,width/2]);
  }
  const cap=(r,k,other)=>{const d=1.25*k;const c=r.slice();c[0]+=r[4]*d;c[2]-=r[3]*d;c[5]+=d;c[1]+=d*(other[1]-r[1])/(other[5]-r[5]);return c};
  return {id,name,from,to,points:path,rows:[cap(rows[0],-1,rows[1]),...rows,cap(rows.at(-1),1,rows.at(-2))],width,
    length:span,kind:'street',oneWay:false,speed:35,lanes:{forward:width>12?2:1,backward:width>12?2:1}};
}
export function applyJStreetCrossing(source){
  if(source.jStreetProfile)return source;
  if(!source.roads.some(r=>r.id==='e-street-bridge'))throw Error('J Street requires the H and E street profiles');
  source=splitHApproach(source);
  const windows = {
    'i5-south-4': [236,315,343,387,2],
    'i5-north-2': [76,110,130,212,2],
    'ramp-h-i5-on-s': [18,89,125,178,2],
    'ramp-h-i5-off-n': [72,107,131,185,3]
  };
  function ease(s,a,b,q){
    const d=Math.min(b-a,Math.max(0,s-a));
    if(d<q)return d*d/(2*q*(b-a-q));
    if(d>b-a-q)return 1-(b-a-d)**2/(2*q*(b-a-q));
    return(d-q*.5)/(b-a-q);
  }
  const revised=new Map();
  const roads=source.roads.map(road=>{
    const interval=windows[road.id];if(!interval)return road;
    const [a,b,e,f,q]=interval;
    function oldHeight(station){
      const i=road.rows.findIndex(row=>row[5]>=station),l=road.rows[i-1],r=road.rows[i];
      return l[1]+(r[1]-l[1])*(station-l[5])/(r[5]-l[5]);
    }
    const start=oldHeight(a),end=oldHeight(f);
    const rows=road.rows.map(row=>{
      const s=row[5];if(s<a||s>f)return row;
      const copy=row.slice();copy[1]=start+(6.7-start)*ease(s,a,b,q)+(end-6.7)*ease(s,e,f,q);return copy;
    });
    const result={...road,rows,points:rows.slice(1,-1).map(row=>row.slice(0,3))};revised.set(road.id,result);return result;
  });
  const w=source.roads.find(r=>r.id==='street-0').points.at(-1);
  const h=source.roads.find(r=>r.id==='street-3').points.at(-1);
  const jz=x=>1506-(x-415)*136.4/235;
  const p=(x,y)=>[x,y,jz(x)];
  const west=newRoad('j-street-west','West local approach to J Street','h-i5-forward-signal','j-street:west',
    [w,[422,w[1],1392],[416,w[1],1404],[400,2.54,1422],[388,1.34,1455],[376,.83,1493],[374,.83,1509],[377,.83,1519],[385,.83,1523],[392,.83,jz(392)],p(402,.83)],8.0);
  // Flat through the entire 10 m Blue Line reserve at its 2 m railhead.
  const bridge=newRoad('j-street','J Street / Marina Parkway','j-street:west','j-street:east',
   [p(402,.83),p(585,.83),p(598,1.75),p(602,2),p(628,2)],14.6);
  const east=newRoad('j-street-east','East local approach to J Street','j-street:east','h-street:j-local',
    [p(628,2),[628,2,1375],[630,2.48,1370],[633,3.80,1358],[632,h[1],1352],[632,h[1],1346],h],8.0);
  
  const newRoads=[west,bridge,east];
  const edges=source.edges.map(edge=>{
    const road=revised.get(edge.roadId);
    if(!road)return edge;
    const forward=edge.from===road.from;
    return {...edge,points:edge.points.map(([x,,z],i)=>[x,road.rows[forward?i+1:road.rows.length-2-i][1],z])};
  });
  for(const road of newRoads){
    edges.push({id:road.id+':forward',roadId:road.id,from:road.from,to:road.to,points:road.points,length:road.length});
    edges.push({id:road.id+':reverse',roadId:road.id,from:road.to,to:road.from,points:road.points.slice().reverse(),length:road.length});
  }
  const nodes=[...source.nodes,{id:bridge.from,position:bridge.points[0],kind:'surface-junction'},
    {id:bridge.to,position:bridge.points.at(-1),kind:'surface-junction'}];
  const connections=source.connections.slice();
  const ids=new Set(newRoads.map(r=>r.id));
  for(const node of [west.from,west.to,east.from,east.to]){
    for(const incoming of edges.filter(e=>e.to===node))for(const outgoing of edges.filter(e=>e.from===node)){
      if(incoming.roadId===outgoing.roadId || !ids.has(incoming.roadId)&&!ids.has(outgoing.roadId))continue;
      connections.push({from:incoming.roadId,to:outgoing.roadId,fromEdge:incoming.id,toEdge:outgoing.id,via:node,kind:'surface-turn'});
    }
  }
  const supports=source.supports.slice();
  const pierStations={'i5-south-4':[314,349],'i5-north-2':[103,138],'ramp-h-i5-on-s':[88,127],'ramp-h-i5-off-n':[100,138]};
  for(const [roadId,stations] of Object.entries(pierStations)){
    const road=revised.get(roadId);
    for(const station of stations){
      const i=road.rows.findIndex(row=>row[5]>=station),a=road.rows[i-1],b=road.rows[i],t=(station-a[5])/(b[5]-a[5]);
      const at=k=>a[k]+t*(b[k]-a[k]),bottom=-4,top=at(1)-.24;
      supports.push({id:'pier-j-'+roadId+'-'+station,roadId,position:[at(0),bottom,at(2)],
        size:[road.kind==='freeway'?7:2.6,top-bottom,1.4],
        yaw:Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI,foundationInset:.08});
    }
  }
  const route={id:'j-street-under-i5',label:'J Street under I-5',from:west.from,to:east.to,
    roadIds:newRoads.map(r=>r.id),edgeIds:newRoads.map(r=>r.id+':forward'),
    steps:newRoads.map((r,i)=>({s:newRoads.slice(0,i).reduce((sum,t)=>sum+t.length,0),roadId:r.id,text:r.name})),
    length:newRoads.reduce((sum,r)=>sum+r.length,0)};
  const jStreetProfile=Array.from(revised,([roadId,road])=>{
    const old=source.roads.find(r=>r.id===roadId);
    const changedRows=road.rows.flatMap((r,i)=>Math.abs(r[1]-old.rows[i][1])>1e-8?[i]:[]);
    return {roadId,changedRows,maximumHeightChange:Math.max(...changedRows.map(i=>Math.abs(road.rows[i][1]-old.rows[i][1])))};
  });
  return {...source,roads:[...roads,...newRoads],edges,nodes,connections,supports,routes:[...source.routes,route],jStreetProfile};
}
// A rectangular formation follows every straight portion of the three new roads.
// Its top follows the pavement grade; its sheared underside embeds in the native land.
// Native collision implements box.rise along local +X in world-height units.
export function jStreetFoundations(source, ground) {
  const beds=[];
  for (const road of source.roads.filter(r=>['j-street','j-street-west','j-street-east'].includes(r.id))) {
    const rows=road.rows.slice(1,-1);
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1],b=rows[i],run=Math.hypot(b[0]-a[0],b[2]-a[2]);
      const tx=(b[0]-a[0])/run,tz=(b[2]-a[2])/run,grade=(b[1]-a[1])/run;
      const corners=[];
      for(const r of [a,b])for(const side of [-1,1]){
        const offset=side*(road.width/2+.55);
        const x=r[0]+r[3]*offset-a[0],z=r[2]+r[4]*offset-a[2];
        corners.push([tx*x+tz*z,-tz*x+tx*z]);
      }
      const us=corners.map(p=>p[0]),vs=corners.map(p=>p[1]);
      const uMin=Math.min(...us)-.05,uMax=Math.max(...us)+.05;
      const vMin=Math.min(...vs),vMax=Math.max(...vs);
      const u=(uMin+uMax)/2,v=(vMin+vMax)/2;
      const x=a[0]+tx*u-tz*v,z=a[2]+tz*u+tx*v;
      const length=uMax-uMin,width=vMax-vMin,angle=Math.atan2(-tz,tx)*180/Math.PI;
      const top=a[1]+u*grade-.32;
      const footprint=ground.footprint(x,z,length,width,angle);
      if(!footprint)throw Error('J Street bedding is outside native land: '+road.id);
      const rise=grade*length,bottom=Math.min(footprint.low-.24,top-.5)-Math.abs(rise)/2;
      const height=top-bottom;
      beds.push({id:'south-bay-j-fill-'+road.id+'-'+i,name:'J Street · retained earth fill',
        piece:'parcel-foundation',position:[x,bottom,z],size:[length,height,width],yaw:angle,
        color:'#7d7b61',locked:false,solid:true,parts:[{shape:'box',position:[0,.5,0],
        size:[1,1,1],solid:true,...(Math.abs(rise)>1e-8?{rise:rise/height}:{})}]});
    }
  }
  return beds;
}
