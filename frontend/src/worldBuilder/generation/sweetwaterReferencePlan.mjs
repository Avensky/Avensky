// Authored local plan for the Sweetwater interchange. Geometry is vehicle-scale
// game metres, in a turn-aligned local frame (+X inland, +Z south).
// The project-wide geographic projection is unchanged. This local patch needs
// transition/terrain integration before replacing any installed map objects.
const LANE=3.65, SH=3, I5=12, OUTER=I5+3*LANE;
const Q=t=>{t=Math.max(0,Math.min(1,t));return t*t*t*(10+t*(-15+6*t))};
const lerp=(a,b,t)=>a+(b-a)*t;
const hypot=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const grid=(n=1,step=1)=>Array.from({length:Math.ceil(n/step)+1},(_,i)=>Math.min(1,i/Math.ceil(n/step)));
const point=(x,z)=>({x,z});
const merge=(a,b)=>[...a,...b.slice(1)];
// Eased curvature ramp, constant middle curvature and eased exit.
// A normalized integral of curvature: zero curvature at both ends, no
// circular-arc kink at the two tangent joins.
function turnAngle(t,transition=.18){
  const f=transition;
  const h=t<f?t*t/(2*f):t>1-f?1-f-(1-t)**2/(2*f):t-f/2;
  return Math.PI/2*h/(1-f);
}
function quarter(start,d,step=1){
  const n=2048, dt=1/n;let x=0,z=0;
  const unit=[{x:0,z:0}];
  for(let i=0;i<n;i++){
    const a=turnAngle((i+.5)*dt);x+=Math.sin(a)*dt;z+=Math.cos(a)*dt;unit.push({x,z});
  }
  const length=d/x, count=Math.ceil(length/step);
  return Array.from({length:count+1},(_,i)=>{
    const k=i/count*n,j=Math.min(n-1,Math.floor(k)),f=k-j;
    const u=lerp(unit[j].x,unit[j+1].x,f),v=lerp(unit[j].z,unit[j+1].z,f);
    return point(start.x+length*u,start.z+length*v);
  });
}
function line(a,b,step=1){
  return grid(hypot(a,b),step).map(t=>point(lerp(a.x,b.x,t),lerp(a.z,b.z,t)));
}
function offsetLead(x0,x1,z0,z1){
  return grid(Math.abs(z1-z0)).map(t=>point(lerp(x0,x1,Q(t)),lerp(z0,z1,t)));
}
function eastTail(a,x,z){
  return grid(Math.abs(x-a.x)).map(t=>point(lerp(a.x,x,t),lerp(a.z,z,Q(t))));
}
function stations(p){
  let s=0;return p.map((a,i)=>{if(i)s+=hypot(p[i-1],a);return {...a,s}});
}
function profile(s,keys){
  for(let i=1;i<keys.length;i++){
    const [a,l]=keys[i-1],[b,h]=keys[i];
    if(s<=b)return lerp(l,h,Q((s-a)/(b-a)));
  }
  return keys.at(-1)[1];
}
function atIndex(p,predicate){const i=p.findIndex(predicate);return i<0?p.length-1:i}
function makeRibbon(id,name,plan,lanes,heights,options={}){
  const rows=stations(plan);
  const left=lanes*LANE/2+SH,right=left;
  const r=rows.map((p,i)=>{
    const a=rows[Math.max(0,i-1)],b=rows[Math.min(i+1,rows.length-1)];
    const d=hypot(a,b),nx=-(b.z-a.z)/d,nz=(b.x-a.x)/d;
    const shoulders=options.shoulders?options.shoulders(p,i,rows):[SH,SH];
    return [p.x,profile(p.s,heights),p.z,nx,nz,p.s,lanes*LANE/2+shoulders[0],lanes*LANE/2+shoulders[1]];
  });
  return {id,name,lanes:{forward:lanes,backward:0},width:left+right,length:rows.at(-1).s,rows:r,...options.ports,structure:options.structure??[]};
}
function mirror(p){return p.map(a=>point(a.x,-a.z))}
function reverse(p){return p.slice().reverse()}
function section(p,a,b){return p.slice(a,b+1)}
// Access roads use lane centers, not independently guessed pavement edges.
// Shoulder vanishes only at merge seams and grows with physical separation.
export function buildSweetwaterReferencePlan(){
  // I-5 runs on a single straight datum through the river. Both carriageways
  // use it, at equal and constant median offsets. A tiny common heading
  // change can be introduced only in the outside tie-ins, not this core.
  const start=-365,end=520,inland=438;
  const lowerLead=offsetLead(-OUTER,-37,start,-92);
  const lowerCurve=quarter(lowerLead.at(-1),164);
  const lower=stations(merge(merge(lowerLead,lowerCurve),eastTail(lowerCurve.at(-1),inland,68)));
  // A reflected mate at a different deck height. The real west shoulders
  // differ a few metres; apply a smooth westward delta that is zero at
  // both sockets and peaks at the river crossing.
  const highArc=lower.slice(lowerLead.length-1).map(p=>point(p.x-7.2*Q((p.s-15)/200)*Q((lower.at(-1).s-p.s)/245),-p.z+15*Q((p.x-135)/(inland-135))));
  // The longer southbound return remains west of the through carriageway
  // beyond the photographed crossing and only eases back at its dry socket.
  const highLead=merge(offsetLead(-OUTER,-55,end,388),offsetLead(-55,highArc[0].x,388,highArc[0].z));
  const highGeom=merge(highLead,highArc);
  // Two inside sweeps, reflected around river centre. Both approach the
  // outside I-5 north lanes on dry land and are independent of the flyovers.
  const directLead=offsetLead(OUTER,29,start,-256);
  const directCurve=quarter(directLead.at(-1),164);
  // The north bank is negative Z; tail joins the other westbound pair at
  // -79.3, not the opposite bank. Correct its tail with the same C2 formula.
  const north=stations(merge(merge(directLead,directCurve),eastTail(directCurve.at(-1),inland,-53-2*LANE)));
  // The southern inner ramp makes the longer inland sweep shown in the
  // reference (the nearby high E Street feeder is the reason for the
  // slight asymmetry). It is a separate eased-curvature turn, not a
  // displaced copy of the north ramp.
  const southLead=offsetLead(OUTER,70,-480,-285);
  const southCurve=quarter(southLead.at(-1),200);
  const south=stations(mirror(merge(merge(southLead,southCurve),eastTail(southCurve.at(-1),inland,-68-2*LANE))));
  const mergeIndex=atIndex(south,p=>p.z<=305);
  const baseBefore=section(south,0,mergeIndex),baseAfter=south.slice(mergeIndex);
  // Side-by-side one-lane incoming feeders occupy their eventual lane
  // centers. With a short eased lateral approach, the street receiver has
  // the same end tangent as the freeway lane. Merge crossfall is shared.
  function offsetRows(p,d){
    return p.map((q,i)=>{
      const a=p[Math.max(0,i-1)],b=p[Math.min(p.length-1,i+1)],r=hypot(a,b);
      return point(q.x-(b.z-a.z)/r*d,q.z+(b.x-a.x)/r*d);
    });
  }
  const freewayFeed=offsetRows(baseBefore,-LANE/2);
  // The I-5N feeder's start is exactly its outside one-lane center.
  // The separated shoulder is already paved by the local auxiliary group.
  const streetLane=offsetRows(baseBefore,LANE/2);
  const sharedStreet=streetLane.map((p,i)=>point(p.x+24*(1-Q(i/(streetLane.length-1))),p.z));
  const lowKeys=[[0,5.1],[137,6.5],[290,11.5],[lower.at(-1).s*.72,13.1],[lower.at(-1).s,13.2]];
  const hi=stations(highGeom),hiS=hi.at(-1).s;
  const highKeys=[[0,5.1],[stations(highLead).at(-1).s+60,18.8],[hiS-340,18.8],[hiS-90,13.2],[hiS,13.2]];
  const northL=north.at(-1).s, after=stations(baseAfter),afterL=after.at(-1).s;
  const northKeys=[[0,5.1],[northL*.28,7.2],[northL*.65,13.2],[northL,13.2]];
  const roads=[];
  // Mainline through decks: 4 lanes each and a median, extra paved lanes
  // are distinct branch ribbons at the mouths. No speculative lateral wiggle.
  const throughSouth=line(point(-I5,start),point(-I5,end));
  const throughNorth=reverse(line(point(I5,start),point(I5,end)));
  const road=(id,name,p,n,keys,ports,structure,shoulders)=>makeRibbon(id,name,p,n,keys,{ports,structure,shoulders});
  const flat=[[0,5.1],[1000,5.1]];
  function mainSh(p,isSouth){
    // No duplicate outer shoulder over the aux travel lane at the gore.
    const d=Math.min(Math.abs(p.z-start),Math.abs(p.z+start));
    const outer=SH*Q(d/80);
    return isSouth?[SH,outer]:[SH,outer];
  }
  roads.push(road('i5-south-core','I-5 southbound',throughSouth,4,flat,{from:'i5-south-north-port',to:'i5-south-south-port'},['river'],p=>mainSh(p,true)));
  roads.push(road('i5-north-core','I-5 northbound',throughNorth,4,flat,{from:'i5-north-south-port',to:'i5-north-north-port'},['river'],p=>mainSh(p,false)));
  roads.push(road('ramp-i5-sr54-2','I-5 S → SR-54 E',lower,2,lowKeys,{from:'southbound-exit',to:'eastbound-receiver'},['crossing'],(p,i,r)=>[SH*Q(p.s/70),SH]));
  // Ramp is generated in geometrically convenient south-to-east order,
  // but stored as an actual westbound-to-south directed road.
  const reversedHigh=reverse(highGeom),reverseHiKeys=highKeys.slice().reverse().map(([s,h])=>[hiS-s,h]);
  roads.push(road('ramp-i5-sr54-4','SR-54 W → I-5 S',reversedHigh,2,reverseHiKeys,{from:'westbound-fork',to:'southbound-receiver'},['crossing'],(p,i,r)=>[SH*Q((r.at(-1).s-p.s)/70),SH]));
  const revNorth=reverse(north),revNorthKeys=northKeys.slice().reverse().map(([s,h])=>[northL-s,h]);
  roads.push(road('ramp-i5-sr54-3','SR-54 W → I-5 N',revNorth,2,revNorthKeys,{from:'westbound-fork',to:'northbound-receiver'},['rail'],(p,i,r)=>[SH*Q((r.at(-1).s-p.s)/70),SH]));
  const feedL=stations(freewayFeed).at(-1).s,streetL=stations(sharedStreet).at(-1).s;
  roads.push(road('ramp-i5-sr54-1','I-5 N → SR-54 E feeder',freewayFeed,1,[[0,5.1],[feedL,7.2]],{from:'northbound-exit',to:'east-street-feed-merge'},[],(p,i,r)=>[SH*Q(p.s/30),SH*Q((r.at(-1).s-p.s)/35)]));
  roads.push(road('e-street-to-sr54-east','E Street → SR-54 E feeder',sharedStreet,1,[[0,6.5],[streetL,7.2]],{from:'e-street-port',to:'east-street-feed-merge'},[],(p,i,r)=>[SH*Q((r.at(-1).s-p.s)/35),SH]));
  roads.push(road('ramp-i5-sr54-1-after-e-merge','I-5 N / E Street → SR-54 E',baseAfter,2,[[0,7.2],[afterL*.48,13.2],[afterL,13.2]],{from:'east-street-feed-merge',to:'eastbound-receiver'},['rail'],(p,i,r)=>[SH,SH]));
  // Adjacent pairs meet as one four-lane cross-section: zero-width internal
  // shoulders at the join. Preserve the external emergency shoulders.
  const closeBank=(r,side)=>{
    const endSide=side==='end';
    // Right/left in actual row normal orientation (normal = (-dz,dx)).
    const inner=r.id==='ramp-i5-sr54-2'?7:r.id==='ramp-i5-sr54-1-after-e-merge'?6:r.id==='ramp-i5-sr54-4'?7:6;
    for(const p of r.rows){
      const d=endSide?r.length-p[5]:p[5];
      p[inner]=r.lanes.forward*LANE/2+SH*Q(d/120);
    }
  };
  closeBank(roads[2],'end');closeBank(roads[3],'start');closeBank(roads[4],'start');closeBank(roads[7],'end');
  roads.push(road('sr54-east-receiver','SR-54 eastbound',line(point(inland,68+LANE),point(inland+110,68+LANE)),4,[[0,13.2],[110,13.2]],{from:'eastbound-receiver',to:'sr54-east-port'},[],undefined));
  roads.push(road('sr54-west-approach','SR-54 westbound',line(point(inland+110,-53-LANE),point(inland,-53-LANE)),4,[[0,13.2],[110,13.2]],{from:'sr54-west-port',to:'westbound-fork'},[],undefined));
  // Refine the shared pavement shoulders using actual lane-group spacing,
  // rather than drawing two full-width ribbons on top of each other. At
  // both outer I-5 sockets, travel edges share a common seam.
  const lookup=(r,z)=>r.rows.reduce((best,p)=>Math.abs(p[2]-z)<Math.abs(best[2]-z)?p:best,r.rows[0]);
  const byId=new Map(roads.map(r=>[r.id,r]));
  function trimMain(mainId,branchIds,side){
    const main=byId.get(mainId);
    for(const p of main.rows){
      let free=2*SH;
      for(const id of branchIds){
        const r=byId.get(id),q=lookup(r,p[2]);
        if(Math.abs(q[2]-p[2])>2||Math.abs(p[2])<180||Math.abs(q[3])<.94||side*(q[0]-p[0])<0)continue;
        free=Math.min(free,Math.max(0,Math.abs(q[0]-p[0])-(main.lanes.forward+r.lanes.forward)*LANE/2));
      }
      p[7]=main.lanes.forward*LANE/2+Math.min(SH,Math.max(0,free/2-.04));
    }
    for(const id of branchIds){
      const r=byId.get(id);
      for(const q of r.rows){
        const p=lookup(main,q[2]);
        if(Math.abs(p[2]-q[2])>2||Math.abs(q[2])<180||Math.abs(q[3])<.94||side*(q[0]-p[0])<0)continue;
        const free=Math.max(0,Math.abs(q[0]-p[0])-(main.lanes.forward+r.lanes.forward)*LANE/2);
        q[6]=Math.min(q[6],r.lanes.forward*LANE/2+Math.max(0,free/2-.04));
      }
    }
  }
  trimMain('i5-south-core',['ramp-i5-sr54-2','ramp-i5-sr54-4'],-1);
  trimMain('i5-north-core',['ramp-i5-sr54-3','ramp-i5-sr54-1','ramp-i5-sr54-1-after-e-merge'],1);
  const f=byId.get('ramp-i5-sr54-1'),street=byId.get('e-street-to-sr54-east');
  for(let i=0;i<f.rows.length;i++){
    const a=f.rows[i],b=street.rows[i];
    const gap=Math.max(0,Math.hypot(a[0]-b[0],a[2]-b[2])-LANE);
    a[7]=Math.min(a[7],LANE/2+Math.max(0,gap/2-.025));
    b[6]=Math.min(b[6],LANE/2+Math.max(0,gap/2-.025));
  }
  for(const [aid,bid,ac,bc] of [['ramp-i5-sr54-2','ramp-i5-sr54-1-after-e-merge',7,6],['ramp-i5-sr54-4','ramp-i5-sr54-3',7,6]]){
    const a=byId.get(aid),b=byId.get(bid);
    const pair=(r,other,col)=>{
      for(const p of r.rows){
        if(p[0]<195)continue;
        const q=other.rows.reduce((u,v)=>Math.abs(v[0]-p[0])<Math.abs(u[0]-p[0])?v:u,other.rows[0]);
        const free=Math.max(0,Math.abs(p[2]-q[2])-2*LANE);
        p[col]=Math.min(p[col],r.lanes.forward*LANE/2+Math.max(0,free/2-.04));
      }
    };
    pair(a,b,ac);pair(b,a,bc);
  }
  // Exact structure transitions use the low bank / rail / crossing limits
  // of this plan. Segments classified as bridge must not get embankment
  // fill in the terrain generator. Station boundaries are deterministic.
  const open=(r,p)=>{
    const [x,,z]=p;
    if(r.id.startsWith('i5-'))return Math.abs(z-8)<66;
    if(r.id==='ramp-i5-sr54-2')return z>=-61&&x<=151;
    if(r.id==='ramp-i5-sr54-4')return z<=166&&x<=151;
    if(r.id==='ramp-i5-sr54-3'||r.id==='ramp-i5-sr54-1-after-e-merge')return x>=121&&x<=147;
    return false;
  };
  for(const r of roads){
    const groups=[];
    for(let i=0;i<r.rows.length-1;i++){
      const kind=open(r,r.rows[i])||open(r,r.rows[i+1])?'bridge':'embankment';
      const last=groups.at(-1);
      if(last?.kind===kind)last.to=r.rows[i+1][5];
      else groups.push({kind,from:r.rows[i][5],to:r.rows[i+1][5]});
    }
    r.structure=groups;
  }
  return {schema:1,localFrame:{origin:[320,936],east:[Math.sqrt(.96),-.2],south:[.2,Math.sqrt(.96)],units:'game metres',note:'provisional local fit; regional tie-in and shoreline rebuild pending'},laneWidth:LANE,shoulderWidth:SH,roads,river:{halfWidth:40,centerZ:8},rail:{x:133,width:7},bike:{width:3.7,z:[-40,56],elevation:1.1},portStatus:{runtimeActivation:false,eStreetSouthExit:'unchanged downstream topology, alignment outside supplied overview requires separate fit'}};
}

// Terrain recipe drives both the review mesh and the eventual native fitter.
// Each sampled crest matches the real paved edge. The bridge classifier is
// authoritative; the fill run must stop at its terminal abutment. Low bank
// trails and the full-width rail reservation are excluded from ramps' toes.
export function buildSweetwaterReferenceEarthworks(plan=buildSweetwaterReferencePlan()){
  const strips=[];
  for(const r of plan.roads){
    for(const range of r.structure.filter(x=>x.kind==='embankment')){
      const source=r.rows.filter(p=>p[5]>=range.from-1e-6&&p[5]<=range.to+1e-6);
      const rows=source.filter((_,i)=>i%4===0||i===source.length-1);
      if(rows.length<2)continue;
      const sections=rows.map(p=>{
        const [x,y,z,nx,nz,s,left,right]=p,ground=.75;
        // Rounded, broad landward mounds. Across the inner river edge
        // maintain a reserved bench for the cycleway, never bury it.
        const width=Math.min(44,Math.max(9,(y-ground)*3.15));
        function side(sign,half){
          const crown=half+.15;
          let toe=crown+width;
          for(const target of [-43.4,59.4]){
            const d=(target-z)/(sign*nz||1e-10);
            if(d>crown&&d<toe)toe=Math.max(crown+.1,d-.05);
          }
          if(!r.id.startsWith('i5-')){
            const d=((sign*nx>0?119:149)-x)/(sign*nx||1e-10);
            if(d>crown&&d<toe)toe=Math.max(crown+.1,d-.05);
          }
          return [0,.25,.50,.75,1].map(t=>{
            const d=lerp(toe,crown,t);
            // Cosine shoulders have smooth toe and crest gradients.
            const h=ground+(y-.12-ground)*(.5-.5*Math.cos(Math.PI*t));
            return [x+sign*nx*d,h,z+sign*nz*d];
          });
        }
        return [...side(-1,left),...side(1,right).reverse()];
      });
      strips.push({id:r.id+'-earthwork-'+strips.length,roadId:r.id,range,sections});
    }
  }
  return strips;
}

// Placement is a rigid transform only: never distort fitted lane widths to
// fit the compressed regional projection. Outer port adapters are pending.
export function projectSweetwaterReferencePlan(plan=buildSweetwaterReferencePlan()){
  const {origin:[ox,oz],east:[ex,ez],south:[sx,sz]}=plan.localFrame;
  return plan.roads.map(r=>({...r,rows:r.rows.map(([x,y,z,nx,nz,...rest])=>[
    ox+ex*x+sx*z,y,oz+ez*x+sz*z,ex*nx+sx*nz,ez*nx+sz*nz,...rest
  ])}));
}
