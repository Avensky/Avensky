// Sweetwater: these are game metres, in the post-lift South Bay reference frame.
// Positive Z points south. Ramps are independent directed ribbons with a common
// tangent at their own lane pair. Logical freeway nodes stay on the outer guide.
const lane=3.65;
const dist=(a,b)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const offset=(row,m)=>[row[0]+m*row[3],row[1],row[2]+m*row[4]];
const center=(row,m)=>[...offset(row,m),row[3],row[4]];
const along=(row,m)=>[row[0]+m*row[4],row[2]-m*row[3]];
const mix=(a,b,t)=>a+(b-a)*t;
const fade=t=>t<=0?0:t>=1?1:t*t*(3-2*t);

// Ease through flat junction pads, keeping a constant grade in the middle.
function rise(t) {
  const f=.1;
  if(t<=0)return 0;
  if(t>=1)return 1;
  if(t>1-f)return 1-rise(1-t);
  return (t<f ? t*t/(2*f) : t-f/2)/(1-f);
}
const grades=(s,stops)=>{
  for(let i=1;i<stops.length;i++) {
    const [a,ya]=stops[i-1],[b,yb]=stops[i];
    if(s<=b)return mix(ya,yb,rise((s-a)/(b-a)));
  }
  return stops.at(-1)[1];
};

// Cubic B-spline through tangent control polygons, resampled at road stations.
function curve(start,end,lead,trail,controls,step=7){
  const knots=[along(start,-lead),along(start,0),along(start,lead),...controls,
    along(end,-trail),along(end,0),along(end,trail)];
  const points=[];
  for(let j=0;j<knots.length-3;j++){
    const [a,b,c,d]=knots.slice(j,j+4);
    const count=Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/step);
    for(let i=j?1:0;i<=count;i++){
      const t=i/count,u=1-t;
      const p=a.map((v,k)=>(u*u*u*v+(4-6*t*t+3*t*t*t)*b[k]+(4-6*u*u+3*u*u*u)*c[k]+t*t*t*d[k])/6);
      const [dx,dz]=a.map((v,k)=>(u*u*(b[k]-v)+(1+2*t*u)*(c[k]-b[k])+t*t*(d[k]-c[k]))/2);
      const len=Math.hypot(dx,dz);
      const row=[p[0],0,p[1],-dz/len,dx/len];
      row[5]=points.length?points.at(-1)[5]+dist(points.at(-1),row):0;
      points.push(row);
    }
  }
  return points;
}
function guide(row,count) {
  return offset(row,(count-1)*lane/2);
}
// Small flat caps keep the through lanes continuous without separate overlapping
// aprons. At internal joins only the two outside lanes of I-5 serve the ramps.
function ribbon(original,count,rows,from=original.from,to=original.to,ext={}) {
  const width=rows[0][6]===undefined?count*lane+6:original.width;
  let length=0;
  const inner=rows.map((p,i)=>{
    if(i)length+=dist(p,rows[i-1]);
    return [...p.slice(0,5),length,p[6]??width/2,p[7]??width/2];
  });
  const cap=(r,d)=>{
    const [x,z]=along(r,d);
    return [x,r[1],z,r[3],r[4],r[5]+d,r[6],r[7]];
  };
  return {...original,...ext,from,to,width,length,lanes:{forward:count,backward:0},
    points:inner.map(r=>r.slice(0,3)),rows:[cap(inner[0],-.15),...inner,cap(inner.at(-1),.15)]};
}
export function applySweetwaterSouth(source){
  const byId=new Map(source.roads.map(r=>[r.id,r]));
  const one=byId.get('i5-south-1'),two=byId.get('i5-south-2'),three=byId.get('i5-south-3');
  const west=byId.get('sr54-west-8'),east=byId.get('sr54-east-1');
  const low=byId.get('ramp-i5-sr54-2'),high=byId.get('ramp-i5-sr54-4');
  const approachId='i5-south-approach',aux='i5:forward:54-aux';
  const main=[...one.rows.slice(1,-2),...two.rows.slice(1,-2),...three.rows.slice(1,-1)].map(r=>r.slice());
  const index=z=>main.findIndex(r=>r[2]>=z);
  const widen=index(450),split=index(629),land=index(1108);
  const a=main[split],b=main[land];
  const addE=index(825),forkE=index(920),signal=byId.get('e-street-bridge');
  const addNode='i5:forward:e-aux',forkNode='i5:forward:e-exit';
  const eStart=main[addE],eFork=main[forkE];
  for(const row of main){
    const z=row[2];
    if(z<=main[widen][2]){
      const broad=fade((z-358)/90);
      row[6]+=1.35*broad;row[7]+=(1.35+2*lane)*broad;
    }
    if(z>=a[2]&&z<=699)row[1]=a[1];
    if(z>699&&z<800)row[1]=mix(a[1],7.2,rise((z-699)/101));
    if(z>=800&&z<=972)row[1]=7.2;
    if(z>=738&&z<=eStart[2]){
      const extra=fade((z-738)/(eStart[2]-738));
      row[6]+=1.35*extra;row[7]+=(1.35+2*lane)*extra;
    }
    if(z>=1012&&z<=b[2])row[1]=b[1];
    if(z>972&&z<1012)row[1]=mix(7.25,b[1],rise((z-972)/40));
  }
  const entry=ribbon(one,4,main.slice(0,widen+1),one.from,aux);
  entry.rows[0]=one.rows[0];
  // Each 30 m approach interval leaves at least 15 m after the steering
  // inset. A driver may step one lane across per interval, including the
  // two new auxiliary lanes, without jumping multiple lanes at the fork.
  const lead=main.slice(widen,split+1);
  const sections=Array.from({length:7},(_,i)=>center(lead[Math.round(i*(lead.length-1)/6)],lane));
  const approach=ribbon(one,6,sections,aux,one.to,{id:approachId});
  // Exit 8B is a second split. Carry the right pair under the eastbound
  // flyover, then climb over the descending return to the west signal.
  const through=ribbon(two,4,main.slice(split,addE+1),two.from,addNode);
  // Five-metre source spacing with a duplicate sample near the fork.
  // Three full intervals permit two successive changes from lane 4 to 6.
  const eLead=[addE,addE+7,addE+13,forkE].map(i=>center(main[i],lane));
  const eApproach=ribbon(two,6,eLead,addNode,forkNode,{id:'i5-south-e-approach'});
  const braid=ribbon(two,4,main.slice(forkE,land+1),forkNode,two.to,{id:'i5-south-braid'});
  const target=signal.rows[1].slice(0,3);
  const exitRows=curve(center(eFork,3*lane),[...target,-1,0],20,22,
    [[305,983],[318,1052],[337,1133],[376,1175]],6);
  const end=exitRows.at(-1)[5];
  for(const p of exitRows)p[1]=grades(p[5],[[0,eFork[1]],[6,eFork[1]],[115,14.75],[169,14.75],[end-94,target[1]],[end,target[1]]]);
  const exit=ribbon(low,2,exitRows,forkNode,signal.from,{id:'ramp-i5-e-street',
    name:'I-5 south exit 8B to E Street',interchange:'e-i5',speed:55});
  // The two carriageways share an edge at the gore. Open the adjacent
  // shoulders only after their paths diverge, before building the girders.
  for(const p of braid.rows)p[7]=2*lane+1.65*fade((p[5]-18)/40);
  for(const p of exit.rows)p[6]=lane+3*fade((p[5]-18)/40);
  const downstream=ribbon(three,4,main.slice(land));
  const tail=three.rows.at(-1).slice();
  tail[5]=downstream.length+tail[5]-three.length;
  downstream.rows[downstream.rows.length-1]=tail;
  // The high return sweeps over the entrance bridge and rejoins after the exit.
  const norm=Math.hypot(.796,.605),nx=.605/norm,nz=.796/norm;
  const westPort=center([476,21.55,802,-nx,-nz],-lane*1.5);
  const eastPort=center([547,19.8,895,nx,nz],-lane*1.5);
  const highEnd=center(b,lane),lowStart=center(a,3*lane);
  const hi=curve(center(westPort,-lane),highEnd,48,38,
    [[384,843],[314,803],[233,826],[192,905],[228,1005],[312,1041]]);
  const hn=hi.at(-1)[5];
  const lo=curve(lowStart,center(eastPort,-lane),28,45,
    [[248,713],[253,815],[251,899],[330,969],[419,950],[466,927]]);
  const ln=lo.at(-1)[5];
  for(const p of hi)p[1]=grades(p[5],[[0,westPort[1]],[105,22.6],[hn-310,22.6],[hn-92,b[1]],[hn,b[1]]]);
  for(const p of lo)p[1]=grades(p[5],[[0,a[1]],[56,a[1]],[270,15.23],[350,15.23],[451,18.8],[532,eastPort[1]],[ln,eastPort[1]]]);
  const splitHi=hi.findIndex(p=>p[5]>90),splitLo=lo.findIndex(p=>p[5]>300);
  const highRamp=ribbon(high,2,hi.slice(splitHi),high.from,three.from);
  const lowRamp=ribbon(low,2,lo.slice(0,splitLo+1),one.to,low.to);
  // Westbound lane 4 merges into 3, then 3 into 2. Each change has
  // a separate node. Continue the disappearing pavement as a shoulder taper.
  const taperId='sr54-west-taper',taperNode='sr54:reverse:5-taper';
  const pinch=hi.findIndex(p=>p[5]>=48);
  const westRoad=ribbon(west,4,hi.slice(0,pinch+1).map(p=>center(p,lane)),west.from,taperNode);
  const taper=ribbon(west,3,hi.slice(pinch,splitHi+1).map(p=>center(p,lane/2)),taperNode,west.to,{id:taperId});
  for(const road of [taper,highRamp])for(const row of road.rows)row[7]+=lane*(1-fade(row[5]/Math.min(road.length,45)));
  // Preserve lane-change windows on the straighter eastbound approach to
  // the I-805 fork. The inside pair can work across to the outer lanes.
  const eastRows=lo.slice(splitLo).map(p=>center(p,lane));
  const eastRoad=ribbon(east,4,eastRows.filter((_,i)=>i<=17||i>=42||(i-17)%5===0));
  const roads=[entry,approach,through,eApproach,braid,exit,downstream,westRoad,taper,eastRoad,highRamp,lowRamp];
  const replaced=new Map(roads.map(r=>[r.id,r]));
  const nextRoads=source.roads.flatMap(r=>r.id===one.id?[entry,approach]:r.id===two.id?[through,eApproach,braid,exit]:r.id===west.id?[westRoad,taper]:[replaced.get(r.id)??r]);
  // Freeway guides follow the outer lane. Ramps have their own centerline.
  // The graph binds their logical endpoints separately from their physical axis.
  const edgeFor=(road,old)=>{
    const points=road.rows.slice(1,-1).map(r=>road.kind==='freeway'?guide(r,road.lanes.forward):r.slice(0,3));
    const length=points.slice(1).reduce((s,p,i)=>s+dist(p,points[i]),0);
    return {...old,id:road.id,roadId:road.id,from:road.from,to:road.to,points,length};
  };
  const edges=source.edges.flatMap(e=>e.id===one.id
    ?[edgeFor(entry,e),edgeFor(approach,e)]
    :e.id===two.id?[edgeFor(through,e),edgeFor(eApproach,e),edgeFor(braid,e),edgeFor(exit,{movement:true})]
    :e.id===west.id?[edgeFor(westRoad,e),edgeFor(taper,e)]
    :[replaced.has(e.id)?edgeFor(replaced.get(e.id),e):e]);
  const edgeIndex=new Map(edges.map(e=>[e.id,e]));
  const ports=new Map([[one.to,guide(a,4)],[two.to,guide(b,4)],
    [west.from,guide(westRoad.rows[1],4)],[west.to,guide(taper.rows.at(-2),3)],
    [east.from,guide(eastRoad.rows[1],4)],[east.to,guide(eastRoad.rows.at(-2),4)]]);
  const nodes=source.nodes.map(n=>ports.has(n.id)?{...n,position:ports.get(n.id)}:n);
  nodes.push({id:addNode,position:guide(eStart,4),kind:'freeway-socket'});
  nodes.push({id:forkNode,position:guide(eFork,4),kind:'freeway-socket'});
  nodes.push({id:aux,position:guide(main[widen],4),kind:'freeway-socket'});
  nodes.push({id:taperNode,position:guide(westRoad.rows.at(-2),4),kind:'freeway-socket'});
  const connect=(from,to)=>({from:from.id,to:to.id,fromEdge:from.id,toEdge:to.id,
    via:from.to,kind:'declared-ramp-join'});
  const connections=source.connections.flatMap(c=>{
    if(c.from===one.id&&c.to===two.id)return [connect(entry,approach),connect(approach,through)];
    if(c.from===two.id&&c.to===three.id)return [connect(through,eApproach),connect(eApproach,braid),
      connect(braid,downstream),connect(eApproach,exit),
      ...[['e-street-west','reverse'],[signal.id,'forward']].map(([to,dir])=>({
        from:exit.id,fromEdge:exit.id,to,toEdge:to+':'+dir,via:signal.from,kind:'surface-turn'
      }))];
    if(c.from===west.id&&c.to===high.id)return [connect(westRoad,taper),connect(taper,highRamp)];
    if(c.from===two.id&&c.to===low.id)return [connect(approach,lowRamp)];
    if(c.from===high.id&&c.to===two.id)return [connect(highRamp,downstream)];
    return [c];
  });
  const routes=source.routes.map(old=>{
    if(!old.edgeIds.some(id=>replaced.has(id)))return old;
    const edgeIds=old.edgeIds.flatMap((id,i)=>{
      if(id===one.id)return [id,approachId];
      if(id===west.id)return [id,taperId];
      if(id===two.id)return old.edgeIds[i+1]===low.id||old.edgeIds[i-1]===high.id?[]:[id,eApproach.id,braid.id];
      return [id];
    });
    let length=0;
    const roadIds=[],steps=edgeIds.map(id=>{
      const e=edgeIndex.get(id),roadId=e.roadId;
      const step={s:length,roadId,text:(replaced.get(roadId)??byId.get(roadId)).name};
      roadIds.push(roadId);
      length+=e.length;
      return step;
    });
    return {...old,edgeIds,roadIds,steps,length};
  });

  // Keep the H Street turnout intact. All other superseded shoulder aprons
  // and columns must disappear together with the old loops.
  const moved=new Set([one.id,two.id,low.id,high.id,east.id,west.id]);
  const aprons=source.aprons.filter(a=>!moved.has(a.from)&&!moved.has(a.to));
  const supports=source.supports.filter(s=>!moved.has(s.roadId));
  function piers(road,stations) {
    for(const station of stations){
      const p=road.rows.find(row=>row[5]>=station);
      if(!p)throw Error('Missing pier station on '+road.id);
      supports.push({id:'pier-'+road.id+'-'+station,position:[p[0],-7.5,p[2]],
        size:[1.8,p[1]+7.5-.55,2.4],yaw:Math.atan2(p[3],p[4])*180/Math.PI,
        roadId:road.id,foundationInset:.08});
    }
  }
  piers(westRoad,[42]);
  piers(highRamp,[36,137,185,230,290,380,430]);
  piers(lowRamp,[120,188,245]);
  piers(eastRoad,[16,156,215,265]);
  piers(exit,[66,103,164,208,252,292]);
  return {...source,roads:nextRoads,nodes,edges,connections,routes,aprons,supports};
}
