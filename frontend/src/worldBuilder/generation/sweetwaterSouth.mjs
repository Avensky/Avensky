// Sweetwater: these are game metres, in the post-lift South Bay reference frame.
// Positive Z points south. Ramps are independent directed ribbons with a common
// tangent at their own lane pair. Logical freeway nodes stay on the outer guide.
import {freewaySection,minimumGradeRun,transitionFraction} from './roadScale.mjs';
const lane=freewaySection().laneWidth;
const dist=(a,b)=>Math.hypot(b[0]-a[0],b[2]-a[2]);
const offset=(row,m)=>[row[0]+m*row[3],row[1],row[2]+m*row[4]];
const center=(row,m)=>[...offset(row,m),row[3],row[4]];
const along=(row,m)=>[row[0]+m*row[4],row[2]-m*row[3]];
const mix=(a,b,t)=>a+(b-a)*t;
const fade=t=>t<=0?0:t>=1?1:t*t*(3-2*t);

// Ease through flat junction pads, keeping a constant grade in the middle.
function rise(t) {
  const f=transitionFraction;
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
    const spacing=typeof step==='function'?step(j,knots.length-3):step;
    const count=Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])/spacing);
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
  const width=rows[0][6]===undefined?freewaySection(count).width:original.width;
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
  const widen=index(450),split=index(629);
  const a=main[split],b=main.at(-1);
  b[1]=9.45;
  const four=byId.get('i5-south-4'),h=byId.get('ramp-h-i5-off-s');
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
    if(z>972)row[1]=mix(7.2,b[1],rise((z-972)/(b[2]-987)));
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
  const braid=ribbon(two,4,main.slice(forkE),forkNode,two.to,{id:'i5-south-braid'});
  const target=signal.rows[1].slice(0,3);
  const exitRows=curve(center(eFork,3*lane),[...target,-1,0],20,22,
    [[305,983],[317,1055],[327,1124],[344,1160],[383,1201]],(i,n)=>i>=n-2?1.45:6);
  // The right pair crosses the river level with I-5. Fit the rise to
  // the dry bank and a single crossing, then blend into E Street hill.
  const bank=exitRows.find(p=>p[2]>=975)[5];
  const crest=151,deck=14.05;
  if(crest-bank<minimumGradeRun(deck-eFork[1]))
    throw Error('Exit 8B needs more dry approach before the crossing');
  const meet=exitRows.findIndex(p=>p[2]>=1182);
  const join=exitRows[meet],joinNode='e-street:south-merge';
  for(const p of exitRows)p[1]=grades(p[5],[[0,eFork[1]],[bank,eFork[1]],[crest,deck],[180,deck],[228,target[1]],[join[5],target[1]]]);
  const exit=ribbon(low,2,exitRows.slice(0,meet+1),forkNode,joinNode,{id:'ramp-i5-e-street',
    name:'I-5 south exit 8B to E Street',interchange:'e-i5',speed:55});
  const shared=ribbon(exit,2,exitRows.slice(meet),joinNode,signal.from,{id:'ramp-e-street-signal'});
  // The gore is a single edge until both shoulders have room to open.
  for(const p of braid.rows)p[7]=2*lane+1.65*fade((p[5]-18)/40);
  for(const p of exit.rows)p[6]=lane+3*fade((p[5]-18)/40);

  // Two separate receiving lanes for the return. The outside lane
  // tapers first. Keep the remaining auxiliary lane to the H Street
  // departure beyond E, so an unrelated H Street ramp cannot cut 8B.
  const trunk=four.rows.slice(1,-1).map(p=>p.slice());
  const pin=trunk.findIndex(r=>r[2]>=1194),off=trunk.findIndex(r=>r[2]>=1250);
  // Give an exiting lane two full steering windows per drop. The source
  // grade has 5 m samples, too short to move a car across a lane.
  trunk[0][1]=b[1];
  const run=(first,last,amount)=>[first,Math.round((first+last)/2),last].map(i=>center(trunk[i],amount));
  const taper5='i5:forward:5-taper';
  const downstream=ribbon(three,6,run(0,pin,lane),three.from,taper5);
  const reduce=ribbon(three,5,run(pin,off,lane/2),taper5,three.to,{id:'i5-south-taper'});
  for(const road of [downstream,reduce])for(const p of road.rows)p[6]-=.25;
  for(const r of reduce.rows)r[7]+=lane*(1-fade(r[5]/reduce.length));
  const south=ribbon(four,4,[trunk[off],...trunk.slice(off+5)]);
  const tail=four.rows.at(-1).slice();
  tail[5]=south.length+tail[5]-four.length;
  south.rows[south.rows.length-1]=tail;
  const hEnd=h.rows.at(-2);
  const hRows=curve(center(trunk[off],2.5*lane),hEnd,14,17,[[421,1287],[424,1310],[421,1330],[414,1352]],4);
  for(const p of hRows)p[1]=mix(trunk[off][1],hEnd[1],rise(p[5]/50));
  const hExit=ribbon(h,1,hRows);
  for(const p of south.rows)p[7]=2*lane+1.65*fade((p[5]-25)/23);
  for(const p of hExit.rows)p[6]=lane/2+3*fade((p[5]-25)/23);
  // Paired sweeps use comparable radii, but have independent vertical profiles.
  // Keep the established I-5/E Street ports fixed; the compressed regional
  // frame cannot use an exact reflection of the two alignments.
  const norm=Math.hypot(.796,.605),nx=.605/norm,nz=.796/norm;
  const westPort=center([476,21.55,802,-nx,-nz],-lane*1.5);
  const eastPort=center([547,19.8,895,nx,nz],-lane*1.5);
  const highEnd=center(b,3*lane),lowStart=center(a,3*lane);
  const hi=curve(center(westPort,-lane),highEnd,48,30,
    [[384,843],[319,805],[240,823],[188,899],[218,1003],[280,1058],[326,1091]],5);
  const hn=hi.at(-1)[5];
  const lo=curve(lowStart,center(eastPort,-lane),28,45,
    [[250,713],[251,815],[251,899],[330,969],[419,950],[466,928.2]],i=>i===0?5:7);
  const merge=lo.findIndex(p=>p[0]>=458);
  for(const p of hi)p[1]=grades(p[5],[[0,westPort[1]],[105,22.6],[261,22.6],[444,10.2],[497,10.2],[540,7.2],[hn-43,7.2],[hn-5,b[1]],[hn,b[1]]]);
  for(const p of lo)p[1]=grades(p[5],[[0,a[1]],[56,a[1]],[270,15.23],[350,15.23],[lo[merge][5]-27,eastPort[1]]]);
  const splitHi=hi.findIndex(p=>p[5]>90),splitLo=lo.findIndex(p=>p[5]>300);
  const fork=hi.findIndex(p=>p[2]>=1010),branchNode='sr54:reverse:e-exit';
  const highRamp=ribbon(high,2,hi.slice(splitHi,fork+1),high.from,branchNode);
  const landing=ribbon(high,2,hi.slice(fork),branchNode,three.from,{id:'ramp-sr54-i5-landing'});
  // Align the return with lanes five and six without letting the inside
  // shoulder or a duplicate mainline guide intercept the through lanes.
  for(const p of landing.rows)p[6]=lane+3*fade((landing.length-p[5]-16)/37);
  for(const p of braid.rows)p[7]=Math.min(p[7],2*lane+1.65*fade((braid.length-p[5]-16)/37));
  const diverge=curve(center(hi[fork],lane/2),center(join,lane/2),20,26,[[267,1089],[294,1136],[321,1155]],4);
  const branchEnd=diverge.at(-1)[5];
  for(const p of diverge)p[1]=grades(p[5],[[0,hi[fork][1]],[43,hi[fork][1]],[branchEnd-55,join[1]],[branchEnd,join[1]]]);
  const branch=ribbon(high,1,diverge,branchNode,joinNode,{id:'ramp-sr54-e-street',
    name:'SR-54 west exit 8B to E Street',interchange:'e-i5',speed:55});
  const lowRamp=ribbon(low,2,lo.slice(0,splitLo+1),one.to,low.to);
  // Westbound lane 4 merges into 3, then 3 into 2. Each change has
  // a separate node. Continue the disappearing pavement as a shoulder taper.
  const taperId='sr54-west-taper',taperNode='sr54:reverse:5-taper';
  const pinch=hi.findIndex(p=>p[5]>=48);
  const westRoad=ribbon(west,4,hi.slice(0,pinch+1).map(p=>center(p,lane)),west.from,taperNode);
  const taper=ribbon(west,3,hi.slice(pinch,splitHi+1).map(p=>center(p,lane/2)),taperNode,west.to,{id:taperId});
  for(const road of [taper,highRamp])for(const row of road.rows)row[7]+=lane*(1-fade(row[5]/Math.min(road.length,45)));
  // The two-lane bridge continues around the bend to the south levee.
  // Only there does the northbound pair join, one pair-width to the right.
  const north=byId.get('ramp-i5-sr54-1-after-e-merge'),off805=byId.get('ramp-i805-sr54-6');
  const next=byId.get('sr54-east-2'),beyond=byId.get('sr54-east-3');
  // Two consecutive long steering intervals are needed for the I-805
  // weave. Fair the transverse offsets on both approaches to the chords
  // while pinning the abutment at row 19 and the receiving lane pair.
  const arc=lo.slice(splitLo,merge+1).filter((_,i)=>i<=17||i===22||i>=27);
  for(const [i,d] of [[13,.13],[14,.29],[15,.35],[16,.24],[17,-.08],[18,-.8],[20,.29],[21,.15]])arc[i][2]+=d;
  const eastRoad=ribbon(east,2,arc);
  const nb=curve(north.rows[1],center(lo[merge],2*lane),12,14,[[435,952]],2.65);
  for(const p of nb)p[1]=mix(north.rows[1][1],eastPort[1],rise(p[5]/18));
  const northPair=ribbon(north,2,nb,north.from,east.to);
  // Two independent single-lane feeders join the northbound pair.
  // Follow shared transverse sections from the tip of the gore so their
  // adjoining pavement edges have the same elevation through the taper.
  const turn=byId.get('ramp-i5-sr54-1'),local=byId.get('e-street-to-sr54-east');
  const start=turn.rows.findIndex(p=>p[2]<=1012),mouth=turn.rows[start];
  const toe=turn.rows.at(-2);
  const left=turn.rows.slice(1,start),right=local.rows.slice(1,local.rows.findIndex(p=>p[2]<=1014));
  // Ease the incoming E Street pavement towards the painted gore.
  for(let i=1;i<=6;i++){
    const v=right.at(-i);
    v[0]-=.24*Math.sin(Math.PI*i/7)**2;
  }
  for(const row of turn.rows.slice(start,-1)){
    const t=(row[5]-mouth[5])/(toe[5]-mouth[5]);
    const axis=row===toe?northPair.rows[1]:row;
    const shift=-lane/2*fade(t);
    const inner=lane/2+(turn.width-lane)/2*(1-t)**4;
    const outer=mix(turn.width/2,northPair.width/2-lane/2,fade(t));
    left.push([...center(axis,shift),0,outer,inner]);
    right.push([...center(axis,shift+2*inner),0,inner,outer]);
  }
  const northTurn=ribbon(turn,1,left),localTurn=ribbon(local,1,right);
  // Open the outside recovery shoulder only on the free approach. The
  // original terminal and shared one-lane gore edges remain exact.
  for(const p of northTurn.rows){
    const opening=fade((p[5]-108)/18)*fade((163-p[5])/22);
    p[7]+=1.625*opening;
  }
  northTurn.rows[0]=turn.rows[0];
  localTurn.rows[0]=local.rows[0];
  // Only the facing shoulders narrow where the two decks become one.
  for(const p of eastRoad.rows)p[7]=lane+3*fade((eastRoad.length-p[5])/37);
  for(const p of northPair.rows)p[6]=lane+3*fade((northPair.length-p[5])/37);
  // Three full steering intervals allow lane changes on the four-lane
  // approach. Keep the I-805 exit at its original physical station.
  const crestRows=lo.slice(merge).map(p=>center(p,lane));
  // A 2.1 m bow at each third of the chord forms a quadratic crest.
  // Use its analytic tangent to keep all four lanes the same width.
  const atFraction=t=>{
    const row=[];
    row[1]=eastPort[1];
    const a=crestRows[0],b=crestRows.at(-1),l=dist(a,b);
    const dx=(b[0]-a[0])/l,dz=(b[2]-a[2])/l;
    const bow=9.45*t*(1-t),slope=9.45*(1-2*t)/l;
    row[0]=mix(a[0],b[0],t)-dz*bow;
    row[2]=mix(a[2],b[2],t)+dx*bow;
    row[3]=-dz-dx*slope;
    row[4]=dx-dz*slope;
    const norm=Math.hypot(row[3],row[4]);
    row[3]/=norm;row[4]/=norm;
    return row;
  };
  const merged=ribbon(next,4,[crestRows[0],atFraction(1/3),atFraction(2/3),crestRows.at(-1)]);
  const onward=ribbon(beyond,4,[...next.rows.slice(1,-2),...beyond.rows.slice(1,-1)]);
  const fork805={...off805,from:merged.to};
  const roads=[entry,approach,through,eApproach,braid,exit,shared,downstream,reduce,south,hExit,westRoad,taper,eastRoad,northTurn,localTurn,northPair,merged,onward,fork805,highRamp,landing,branch,lowRamp];
  const replaced=new Map(roads.map(r=>[r.id,r]));
  const nextRoads=source.roads.flatMap(r=>r.id===one.id?[entry,approach]:r.id===two.id?[through,eApproach,braid,exit,shared]:r.id===high.id?[highRamp,landing,branch]:r.id===three.id?[downstream,reduce]:r.id===west.id?[westRoad,taper]:[replaced.get(r.id)??r]);
  // Freeway guides follow the outer lane. Ramps have their own centerline.
  // The graph binds their logical endpoints separately from their physical axis.
  const edgeFor=(road,old)=>{
    const points=road.rows.slice(1,-1).map(r=>road.kind==='freeway'?guide(r,road.lanes.forward):r.slice(0,3));
    const length=points.slice(1).reduce((s,p,i)=>s+dist(p,points[i]),0);
    return {...old,id:road.id,roadId:road.id,from:road.from,to:road.to,points,length};
  };
  const edges=source.edges.flatMap(e=>e.id===one.id
    ?[edgeFor(entry,e),edgeFor(approach,e)]
    :e.id===two.id?[edgeFor(through,e),edgeFor(eApproach,e),edgeFor(braid,e),edgeFor(exit,{movement:true}),edgeFor(shared,{movement:true})]
    :e.id===high.id?[edgeFor(highRamp,e),edgeFor(landing,e),edgeFor(branch,e)]
    :e.id===three.id?[edgeFor(downstream,e),edgeFor(reduce,e)]
    :e.id===west.id?[edgeFor(westRoad,e),edgeFor(taper,e)]
    :[replaced.has(e.id)?edgeFor(replaced.get(e.id),e):e]);
  const edgeIndex=new Map(edges.map(e=>[e.id,e]));
  const ports=new Map([[one.to,guide(a,4)],[two.to,guide(b,4)],[three.to,guide(trunk[off],4)],
    [west.from,guide(westRoad.rows[1],4)],[west.to,guide(taper.rows.at(-2),3)],
    [east.from,guide(eastRoad.rows[1],2)],[east.to,guide(merged.rows[1],4)],
    [merged.to,guide(merged.rows.at(-2),4)]]);
  const nodes=source.nodes.map(n=>ports.has(n.id)?{...n,position:ports.get(n.id)}:n);
  nodes.push({id:taper5,position:guide(trunk[pin],4),kind:'freeway-socket'});
  nodes.push({id:branchNode,position:hi[fork].slice(0,3),kind:'freeway-socket'});
  nodes.push({id:joinNode,position:join.slice(0,3),kind:'freeway-socket'});
  nodes.push({id:addNode,position:guide(eStart,4),kind:'freeway-socket'});
  nodes.push({id:forkNode,position:guide(eFork,4),kind:'freeway-socket'});
  nodes.push({id:aux,position:guide(main[widen],4),kind:'freeway-socket'});
  nodes.push({id:taperNode,position:guide(westRoad.rows.at(-2),4),kind:'freeway-socket'});
  const connect=(from,to)=>({from:from.id,to:to.id,fromEdge:from.id,toEdge:to.id,
    via:from.to,kind:'declared-ramp-join'});
  const connections=source.connections.flatMap(c=>{
    if(c.from===north.id&&c.to===beyond.id)return [connect(northPair,merged)];
    if(c.from===east.id&&c.to===off805.id)return [connect(merged,fork805)];
    if(c.from===one.id&&c.to===two.id)return [connect(entry,approach),connect(approach,through)];
    if(c.from===two.id&&c.to===three.id)return [connect(through,eApproach),connect(eApproach,braid),
      connect(braid,downstream),connect(eApproach,exit),connect(exit,shared),
      ...[['e-street-west','reverse'],[signal.id,'forward']].map(([to,dir])=>({
        from:shared.id,fromEdge:shared.id,to,toEdge:to+':'+dir,via:signal.from,kind:'surface-turn'
      }))];
    if(c.from===west.id&&c.to===high.id)return [connect(westRoad,taper),connect(taper,highRamp)];
    if(c.from===two.id&&c.to===low.id)return [connect(approach,lowRamp)];
    if(c.from===high.id&&c.to===two.id)return [connect(highRamp,landing),
      connect(highRamp,branch),connect(branch,shared),connect(landing,downstream)];
    if(c.from===three.id&&c.to===four.id)return [connect(downstream,reduce),connect(reduce,south)];
    if(c.from===three.id&&c.to===h.id)return [connect(reduce,hExit)];
    return [c];
  });
  const routes=source.routes.map(old=>{
    if(!old.edgeIds.some(id=>replaced.has(id)))return old;
    const edgeIds=old.edgeIds.flatMap((id,i)=>{
      if(id===east.id&&old.edgeIds[i+1]===off805.id)return [id,merged.id];
      if(id===north.id&&old.edgeIds[i+1]===beyond.id)return [id,merged.id];
      if(id===high.id)return [id,landing.id];
      if(id===three.id)return [id,reduce.id];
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

  // The H Street turnout now starts south of E Street. Retain its
  // surface signal and the next mainline join, remove the old gore.
  const moved=new Set([one.id,two.id,three.id,low.id,high.id,east.id,west.id]);
  const aprons=source.aprons.filter(a=>!moved.has(a.from)&&!moved.has(a.to));
  const supports=source.supports.filter(s=>!moved.has(s.roadId)&&s.roadId!==h.id);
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
  piers(highRamp,[36,137,185,230,290,345]);
  piers(landing,[22,62]);
  piers(branch,[25,67,104]);
  // Start the bridge bents just beyond the new dry approach embankment.
  piers(lowRamp,[135,188,245]);
  piers(eastRoad,[16,156]);
  piers(exit,[38,72,104,122,201,244]);
  piers(shared,[24,52]);
  return {...source,roads:nextRoads,nodes,edges,connections,routes,aprons,supports};
}

