import {sweetwaterChannel} from './southBayCoast.mjs';

function channelFoot(x,z){
  let best;
  for(let i=1;i<sweetwaterChannel.length;i++){
    const [ax,az]=sweetwaterChannel[i-1],[bx,bz]=sweetwaterChannel[i];
    const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz),t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(length*length)));
    const px=ax+t*dx,pz=az+t*dz,distance=Math.hypot(x-px,z-pz);
    if(!best||distance<best.distance)best={x:px,z:pz,nx:-dz/length,nz:dx/length,distance};
  }
  return best;
}

// The broadened estuary has a flat crest over its fairway. Approach grades are
// propagated along each surveyed carriageway and through its legal merge nodes.
const blend = t => (t=Math.max(0,Math.min(1,t)),t*t*(3-2*t));
export function riverLift(x,z){
  return 6*blend((z-625)/220)*blend((1260-z)/125)*blend((750-x)/230);
}
export function raiseSweetwaterRoadSource(source){
  const liftAt=p=>riverLift(p[0],p[2]);
  const roads=source.roads.map(road=>{
    const heights=road.rows.map(p=>Math.max(p[1]+liftAt(p),7.1-Math.max(0,channelFoot(p[0],p[2]).distance-29)*.055));
    const limit=['freeway','ramp','transition'].includes(road.kind)?.08:.12;
    const steps=road.rows.map((p,i)=>{if(!i)return 0;const q=road.rows[i-1];
      return Math.max(limit*Math.hypot(p[0]-q[0],p[2]-q[2]),Math.abs(p[1]-q[1]));});
    return {road,heights,steps};
  });
  const nodeRise=new Map();
  // A maximum-speed slope envelope is monotone. Traversing all edges once per
  // iteration spreads a corrected merge height into the adjoining ramps.
  for(let round=0;round<=roads.length;round++){
    let change=0;
    for(const {road,heights,steps} of roads){
      const end=heights.length-2,ports=[[road.from,1],[road.to,end]];
      for(const [id,i] of ports)heights[i]=Math.max(heights[i],road.rows[i][1]+(nodeRise.get(id)??0));
      for(let i=1;i<heights.length;i++)heights[i]=Math.max(heights[i],heights[i-1]-steps[i]);
      for(let i=heights.length-2;i>=0;i--)heights[i]=Math.max(heights[i],heights[i+1]-steps[i+1]);
      for(const [id,i] of ports){const value=heights[i]-road.rows[i][1],old=nodeRise.get(id)??0;
        if(value>old){nodeRise.set(id,value);change=Math.max(change,value-old);}}
    }
    if(change<1e-9)break;
    if(round===roads.length)throw Error('Sweetwater approach grades did not converge');
  }
  const byId=new Map(), originals=new Map(source.roads.map(r=>[r.id,r]));
  const nextRoads=roads.map(({road,heights})=>{
    const rows=road.rows.map((r,i)=>{if(Math.abs(r[1]-heights[i])<1e-8)return r;const p=r.slice();p[1]=heights[i];return p;});
    const next={...road,rows,points:road.points.map((p,i)=>[p[0],rows[i+1][1],p[2]])};byId.set(road.id,next);return next;
  });
  const nearest=(road,p)=>{let i=0,dist=Infinity;road.rows.forEach((r,k)=>{const d=Math.hypot(p[0]-r[0],p[2]-r[2]);if(d<dist){dist=d;i=k;}});return i;};
  const raised=p=>[p[0],Math.max(p[1]+liftAt(p),7.1-Math.max(0,channelFoot(p[0],p[2]).distance-29)*.055),p[2]];
  return {...source,roads:nextRoads,
    nodes:source.nodes.map(n=>({...n,position:[n.position[0],n.position[1]+(nodeRise.get(n.id)??liftAt(n.position)),n.position[2]]})),
    edges:source.edges.map(e=>{const r=byId.get(e.roadId);if(!r)return e;
      const original=originals.get(r.id);
      return {...e,points:e.points.map(p=>{const i=nearest(r,p);return [p[0],p[1]+r.rows[i][1]-original.rows[i][1],p[2]];})};}),
    aprons:source.aprons.map(a=>({...a,rows:a.rows.map(row=>row.map(p=>a.node&&nodeRise.has(a.node)?
      [p[0],p[1]+nodeRise.get(a.node),p[2]]:raised(p)))})),
    supports:source.supports.map(s=>{const r=byId.get(s.roadId);if(!r)return s;const i=nearest(r,s.position);
      const original=originals.get(s.roadId);
      return {...s,size:[s.size[0],s.size[1]+r.rows[i][1]-original.rows[i][1],s.size[2]]};})};
}

// Railhead elevations use the same crest as the road approaches. Retain the southern
// at-grade reservation and only build the double-track river span between its banks.
const railPlan=[[630,1420],[575,1340],[520,1240],[465,1160],[419,1070],[400,1010],[375,917],[358,840]];
export const riverRailReservation=railPlan.flatMap(([x,z],i)=>{
  if(!i)return [[x,2+riverLift(x,z),z]];
  const [ax,az]=railPlan[i-1],n=Math.ceil(Math.hypot(x-ax,z-az)/12);
  return Array.from({length:n},(_,j)=>{const t=(j+1)/n,px=ax+t*(x-ax),pz=az+t*(z-az);return [px,2+riverLift(px,pz),pz];});
});

const box=(p=[0,.5,0],s=[1,1,1],color,solid=true,rise)=>({shape:'box',position:p,size:s,solid,
  ...(color?{color}:{}),...(rise?{rise}:{})});
function piece(id,name,position,size,yaw,color,parts=[box()],kind='river-structure'){
  return {id:'south-bay-river-'+id,name,piece:kind,position,size,yaw,color,parts,solid:true,locked:false};
}
function addRail(out){
  const points=riverRailReservation.filter(p=>p[2]<=1070 && p[2]>=840);
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    const y=(a[1]+b[1])/2, depth=1.4, width=8.9, rise=(b[1]-a[1])/depth;
    const parts=[box([0,-.42,0],[1,.75,1],'#9a968c',true,rise),
      box([0,-.095,0],[1,.15,.89],'#746f65',true,rise)];
    for(const center of [-2.0,2.0]){
      for(const side of [-.7175,.7175])parts.push(box([0,-.015,(center+side)/width],[1,.03,.011],'#aeb3b3',false,rise));
      for(let j=0;j<8;j++){const f=(j+.5)/8-.5;
        parts.push(box([f,-.038+f*rise,center/width],[.22/length,.027,2.55/width],'#665e52',false));}
    }
    for(const sign of [-1,1])parts.push(box([0,.08,.48*sign],[1,.23,.033],'#aaa79b',true,rise));
    out.push(piece('trolley-'+i,'Blue Line · double-track Sweetwater viaduct',[(a[0]+b[0])/2,y,(a[2]+b[2])/2],
      [length,depth,width],Math.atan2(-dz,dx)*180/Math.PI,'#99968b',parts,'trolley-track'));
    if(i===1||i===points.length-1||i%4===0){
      const p=i===1?a:b,foot=channelFoot(p[0],p[2]);
      if(foot.distance>17)out.push(piece('trolley-bent-'+i,'Blue Line · concrete bent',[p[0],-7,p[2]],[6.9,p[1]-1.1+7,1.55],
        Math.atan2(dx,dz)*180/Math.PI,'#aea99d'));
    }
  }
}
function oldBridge(out){
  const first=[245,894],last=[258,1000],dx=last[0]-first[0],dz=last[1]-first[1],span=Math.hypot(dx,dz);
  const yaw=Math.atan2(-dz,dx)*180/Math.PI,y=7.2,depth=4.5,width=4.5;
  const parts=[box([0,-.07,0],[1,.14,1],'#6d6256')];
  for(const side of [-.46,.46]){
    parts.push(box([0,-.17,side],[1,.16,.07],'#70574a'),box([0,.72,side],[1,.055,.04],'#715c4f'));
    for(let j=0;j<16;j++){const f=(j+.5)/16-.5;
      parts.push(box([j/16-.5,.36,side],[.24/span,.72,.055],'#775949'),
        box([f,.36,side],[1/16,.045,.05],'#76594b',true,j%2?.7:-.7));}
  }
  for(const side of [-.485,.485])parts.push(box([side,.16,0],[.5/span,.34,.88],'#8e7760'));
  out.push(piece('retired-bridge','Abandoned Sweetwater crossing · rusted steel truss',
    [(first[0]+last[0])/2,y,(first[1]+last[1])/2],[span,depth,width],yaw,'#766153',parts));
  for(const t of [.06,.24,.76,.94])out.push(piece('retired-bent-'+Math.round(t*100),'Old crossing · concrete pier',
    [first[0]+t*dx,-7,first[1]+t*dz],[1.5,13.48,4.6],yaw,'#a29484'));
}

function hillside(out){
  const x=292,z=1018,sx=33,sz=41,base=-4.7;
  function hill(u,v){
    const k=Math.min(1,Math.max(0,(1-4*u*u)*(1-4*v*v)));
    return base+k*(9.5-2.7*u+1.1*v);
  }
  const columns=11,rows=13,pts=[];
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    const u=i/(columns-1)-.5,v=j/(rows-1)-.5;pts.push([u,(hill(u,v)-base)/11,v]);
  }
  out.push({...piece('infield','Sweetwater · painted rock embankment',[x,base,z],[sx,11,sz],0,'#b6a487',[],'terrain-grid'),
    terrain:{columns,points:pts,surface:'grass'}});
  // Sample the same triangle diagonal as the real mound to seat each stone on the slope.
  function surface(u,v){
    const col=(u+.5)*(columns-1),row=(v+.5)*(rows-1),i=Math.floor(col),j=Math.floor(row),
      fu=col-i,fv=row-j,k=j*columns+i,y=n=>base+11*pts[n][1];
    return fu+fv<=1?y(k)*(1-fu-fv)+y(k+1)*fu+y(k+columns)*fv:
      y(k+columns+1)*(fu+fv-1)+y(k+1)*(1-fv)+y(k+columns)*(1-fu);
  }
  const stones=[];
  for(let row=0;row<17;row++)for(let col=0;col<18;col++){
    const u=(col-8.5)*.034,v=(row-8)*.033;
    const eye=Math.hypot((u+.10)/.08,(v+.13)/.10);
    const eye2=Math.hypot((u-.13)/.065,(v+.06)/.083);
    const wave=Math.abs(v-.135-.06*Math.sin(14*u));
    if((eye>.68&&eye<1.18)||(eye2>.65&&eye2<1.2)||wave<.021){
      const y=surface(u,v);stones.push(box([u,(y-base+.08)/11,v],[.025,.023,.021],
        wave<.021?'#709698':'#ebe2cc',false));
    }
  }
  out.push({...piece('rock-art','Painted river stones · original tide motif',[x,base,z],[sx,11,sz],0,'#e9dfcc',stones),solid:false});
}

const worldRow=(o,p)=>{
  const ang=o.yaw*Math.PI/180,dx=p[0]*o.size[0],dz=p[2]*o.size[2];
  return [o.position[0]+dx*Math.cos(ang)+dz*Math.sin(ang),o.position[1]+p[1]*o.size[1],
    o.position[2]-dx*Math.sin(ang)+dz*Math.cos(ang)];
};
function bridgeSoffits(objects,out) {
  const bents=new Map();
  for(const o of objects){
    if(!/^south-bay-(?:i5-(?:south|north)|ramp-i5-sr54|ramp-i5-e-street|ramp-sr54-(?:e-street|i5-landing)|ramp-e-street-signal|sr54-(?:west|east)|e-street-to-i5-north)-/.test(o.id)||o.terrain?.columns!==2)continue;
    if(Math.abs(o.position[0]-380)>o.size[0]/2+210||Math.abs(o.position[2]-1000)>o.size[2]/2+254)continue;
    const pts=o.terrain.points.map(p=>worldRow(o,p)),main=/^south-bay-i5-(north|south)-/.exec(o.id);
    for(let i=0;i+3<pts.length;i+=2){
      const [a,b,c,d]=pts.slice(i,i+4),mid=(l,r)=>l.map((v,j)=>(v+r[j])/2);
      const p=mid(a,b),q=mid(c,d),m=mid(p,q),foot=channelFoot(m[0],m[2]);
      // The return also spans the marsh, the I-5 exit and I-5 itself.
      // Carry the rising E Street slab past its last bent on the dry side.
      const flyover=/^south-bay-ramp-i5-sr54-[24]-/.test(o.id)&&m[1]>9 ||
        (o.id.startsWith('south-bay-ramp-sr54-i5-landing-')&&m[2]<1107);
      const exit=/^south-bay-ramp-(?:i5-e-street|sr54-e-street|e-street-signal)-/.test(o.id);
      if(exit && p[2]>1125 && !o.id.startsWith('south-bay-ramp-e-street-signal-'))continue;
      if(o.id.startsWith('south-bay-ramp-sr54-e-street-')&&p[2]<1046)continue;
      if(foot.distance>56&&!flyover&&!exit)continue;
      const length=Math.hypot(q[0]-p[0],q[2]-p[2]);if(length<2.5)continue;
      const width=(Math.hypot(a[0]-b[0],a[2]-b[2])+Math.hypot(c[0]-d[0],c[2]-d[2]))/2;
      const yaw=Math.atan2(p[2]-q[2],q[0]-p[0])*180/Math.PI,h=1.65;
      out.push({...piece('girder-'+o.id.slice(10)+'-'+i,'Cast concrete · river deck girders',
        [m[0],m[1]-.19,m[2]],[length,h,width],yaw,'#aaaca8',[
          // One soffit plate stores the fitted grade for all three visual ribs.
          box([0,-.10,0],[1,.20,.998],'#b6b7b0',false,(q[1]-p[1])/h)
        ]),solid:false});
      if(main&&foot.distance>16&&foot.distance<47){
        const side=(m[0]-foot.x)*foot.nx+(m[2]-foot.z)*foot.nz>0?'north':'south',id=main[1]+'-'+side;
        if(!bents.has(id)||Math.abs(foot.distance-32)<bents.get(id).error)bents.set(id,{m,yaw,error:Math.abs(foot.distance-32)});
      }
    }
  }
  for(const [id,{m,yaw}] of bents){
    const top=m[1]-.72;out.push(piece('i5-bent-'+id,'I-5 · river bent',[m[0],-7,m[2]],[2.1,top+7,9.6],yaw,'#ada79b',
      [box([0,.47,-.27],[.8,.94,.22]),box([0,.47,.27],[.8,.94,.22]),box([0,.97,0],[1,.06,1])]));
  }
}
function clearanceFaces(objects) {
  const faces=[],record=(p,clearance)=>{
    const xs=p.map(v=>v[0]),zs=p.map(v=>v[2]);
    faces.push({p,clearance,x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)});
  };
  for(const o of objects){
    if(o.terrain?.columns!==2||o.terrain.surface!=='firm')continue;
    const points=o.terrain.points.map(p=>worldRow(o,p));
    for(let i=0;i+3<points.length;i+=2){
      record([points[i],points[i+2],points[i+1]],4.6);record([points[i+1],points[i+2],points[i+3]],4.6);
    }
  }
  const rows=riverRailReservation.map(([x,y,z],i,all)=>{
    const a=all[Math.max(0,i-1)],b=all[Math.min(all.length-1,i+1)];
    const dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
    return [-5,5].map(f=>[x+f*dz/length,y,z-f*dx/length]);
  });
  for(let i=1;i<rows.length;i++){
    const [a,b]=rows[i-1],[c,d]=rows[i];record([a,c,b],6);record([b,c,d],6);
  }
  return faces;
}
// Clip a traffic triangle against the rectangular bearing footprint. Its affine
// elevation can enter the vehicle envelope only if its clipped height range overlaps.
function blocked(faces,o){
  const angle=o.yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const [cx,cy,cz]=o.position,[sx,sy,sz]=o.size;
  const hx=(Math.abs(c)*sx+Math.abs(s)*sz)/2,hz=(Math.abs(s)*sx+Math.abs(c)*sz)/2;
  for(const f of faces){
    if(cx+hx<f.x0||cx-hx>f.x1||cz+hz<f.z0||cz-hz>f.z1)continue;
    let poly=f.p.map(([x,y,z])=>[(x-cx)*c-(z-cz)*s,y,(x-cx)*s+(z-cz)*c]);
    for(const [k,sign,half] of [[0,1,sx/2],[0,-1,sx/2],[2,1,sz/2],[2,-1,sz/2]]){
      const next=[];
      for(let i=0;i<poly.length;i++){
        const p=poly[i],q=poly[(i+1)%poly.length],dp=half-sign*p[k],dq=half-sign*q[k];
        if(dp>=0)next.push(p);
        if((dp>=0)!==(dq>=0)){const t=dp/(dp-dq);next.push(p.map((n,j)=>n+t*(q[j]-n)));}
      }
      poly=next;if(!poly.length)break;
    }
    if(poly.length){
      const ys=poly.map(p=>p[1]);
      if(cy+sy>Math.min(...ys)+.035 && cy<Math.max(...ys)+f.clearance)return true;
    }
  }
  return false;
}
function selectPortal(o,foot,top,faces){
  const signDistance=(o.position[0]-foot.x)*foot.nx+(o.position[2]-foot.z)*foot.nz;
  const angle=Math.atan2(-foot.nz,foot.nx)*180/Math.PI,capDepth=.75,base=-7.5;
  const point=(d,level)=>[foot.x+foot.nx*d,level,foot.z+foot.nz*d];
  for(const half of [15.7,19,24,28]){
    // A centered portal gives the broadest support. At adjoining flyovers use
    // a cantilever under the same bearing and put the column on its open side.
    for(const legs of [[-half,half],[signDistance>=0?half:-half],[signDistance>=0?-half:half]]){
      const left=Math.min(signDistance-1.35,...legs.map(v=>v-.9)),right=Math.max(signDistance+1.35,...legs.map(v=>v+.9));
      const cap=piece('cap-'+o.id,'River crossing · crosshead',point((left+right)/2,top-capDepth),[right-left,capDepth,1.9],angle,'#aea99b');
      const columns=legs.map(d=>piece('pier-'+o.id+'-'+(d<0?'a':'b'),'River crossing · reinforced column',
        point(d,base),[1.8,top-capDepth-base,1.8],angle,'#b9af98'));
      if(![cap,...columns].some(p=>blocked(faces,p)))return [cap,...columns];
    }
  }
  // At a dense crossing the next existing bents carry this longer clear span.
  return [];
}

function reroutePiers(objects){
  const faces=clearanceFaces(objects);
  const result=[];
  for(const o of objects){
    if(o.piece!=='bridge-support'){result.push(o);continue;}
    const [x,y,z]=o.position,foot=channelFoot(x,z),top=y+o.size[1];
    // Moving the roads onto opposite levees also moves their support
    // stations. Span over a lower carriageway instead of planting a pier in it.
    if(foot.distance>13.5 && /-pier-(?:sr54-|ramp-i5-e-street-|ramp-sr54-|ramp-e-street-|ramp-(?:i5|i805)-sr54-)/.test(o.id) && blocked(faces,o))continue;
    if(foot.distance>43){result.push(o);continue;}
    if(foot.distance>13.5){
      const bottom=Math.min(-7.5,y);
      result.push({...o,position:[x,bottom,z],size:[o.size[0],top-bottom,o.size[2]]});continue;
    }
    result.push(...selectPortal(o,foot,top,faces));
  }
  return result;
}
export function applySouthBayRiverCrossings(layout){
  // The build owns these pieces: a repeated application keeps every other world layer.
  const objects=layout.objects.filter(o=>!o.id.startsWith('south-bay-river-'));
  if(layout.objects.some(o=>o.id==='south-bay-river-retired-bridge'))return layout;
  const result=reroutePiers(objects);bridgeSoffits(objects,result);addRail(result);oldBridge(result);hillside(result);
  return {...layout,objects:result};
}
