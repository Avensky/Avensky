import { streetStandards } from "./streetSection.ts";

type Rail = { x:number; y:number; z:number; platform:number[] };
type Approach = { x:number; half:number; north:number };
type P = number[];
type Faces = P[][];
export type StationSurface = {
  deck:Faces; soil:Faces; walks:Faces; bank:P[]; cut:P[];
  quad:(target:Faces,a:P,b:P,c:P,d:P)=>void;
};
type Row = {x:number;z:number;yaw:number;count:number;pitch:number;depth:number;back:number};
type Slot = {x:number;y:number;z:number;yaw:number};
type Bed = Slot & {w:number;d:number};
type Fill = {occupancy:number|null;seed:number};
type ParkingOptions = Fill & {parking:"full"|"compact"};

export function validateStationFill({occupancy,seed}:Fill) {
  if(occupancy!==null && (!Number.isFinite(occupancy) || occupancy<0 || occupancy>1))
    throw Error("Choose an occupancy from 0 to 1 or null for the reference pattern.");
  if(!Number.isInteger(seed) || seed<0 || seed>0xffffffff) throw Error("Choose a 32-bit unsigned parking seed.");
}

// Offset each car in its own bay frame. Parallel bays have the long
// dimension along the curb. The renderer and native bodies share the pose.
function populate(rows:Row[],y:number,entrance:number,{occupancy,seed}:Fill) {
  const cars:Slot[]=[],vacant:Slot[]=[];
  let capacity=0;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  for(const {x,z,yaw,count,pitch,depth} of rows) {
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const gaps=new Set<number>();
    // Round cumulative totals so even short rows respect the requested
    // occupancy. A null override preserves Palm's exact parked car poses.
    capacity+=count;
    const n=occupancy===null?Math.round(count*(entrance-z>175?.19:.085)):
      capacity-Math.round(capacity*occupancy)-vacant.length;
    while(gaps.size<n) gaps.add(Math.floor(random()*count));
    for(let i=0;i<count;i++) {
      const open=gaps.has(i);
      const u=i*pitch+(open?0:(random()-.5)*.18),v=open?0:(random()-.5)*.18;
      const angle=yaw+(pitch>depth?Math.PI/2:0)+(random()<.39?Math.PI:0);
      (open?vacant:cars).push({x:x+c*u+s*v,y,z:z-s*u+c*v,yaw:angle});
    }
  }
  return {cars,vacant};
}

// East and north in metres from the grade crossing. The curved outer
// drive fans around the diagonal rank and returns beside the platforms.
export function stationParking(rail:Rail, street:Approach, options:ParkingOptions) {
  validateStationFill(options);
  const compact=options.parking==="compact";
  // Cut three complete 22 m modules from the north end, including
  // the associated court, side ranks, planted edge and earthwork.
  const trim=compact?66:0, tip=207-trim;
  const {x,half,north}=street, {x:origin,y,z,platform}=rail;
  const {walk,rise}=streetStandards;
  const west=platform[1]+3, east=x-half-walk, level=y+rise;
  const curb=west-origin, start=x+half-origin;
  if(east-west<24 || north!==44 || start>=65) throw Error("Station access lacks space for parking");
  const approach=[z-north,z-24,z-12].map(v=>[v,x,y,half,0]);
  const rows:Row[]=[], beds:Bed[]=[];
  const pitch=2.85, depth=5.5, side=Math.PI/2;
  function row(u:number,v:number,count:number,yaw=0,width=pitch,length=depth,back=-1) {
    rows.push({x:origin+u,z:z-v,yaw,count,pitch:width,depth:length,back});
  }
  const bed=(u:number,v:number,w:number,d:number,yaw=0,h=y)=>{
    beds.push({x:origin+u,y:h,z:z-v,yaw,w,d});
  };
  const pavilion=(u:number,v:number,yaw:number)=>({x:origin+u,y:level,z:z-v,yaw});
  const pavilions=[pavilion(25,27,0)];
  const plaza={west,east,north:z-north,south:z-20,level};
  for(const u of [15.7,34.3]) {
    bed(u,27,8.4,3.4,side,level);
    bed(u,40.9,6.8,2.65,0,level);
  }

  // A continuous raised promenade opens into two shaded courts. Ramps
  // land on the stripes at the north end of each court, clear of seating.
  const links=compact?[109]:[109,175];
  const profile=[[44,curb+7,rise]];
  for(let i=1;i<=8;i++) {
    const a=i*Math.PI/16;
    profile.push([51-7*Math.cos(a),curb+7-7*Math.sin(a),rise]);
  }
  for(const v of links) {
    pavilions.push(pavilion(curb+2,v-8.5,side));
    profile.push([v-18.4,curb,rise],[v-17.4,curb+.5,rise],[v-14.6,curb+5.5,rise],
      [v-14.3,curb+6,rise],[v-2.7,curb+6,rise],[v-1,curb+6,0],
      [v+1.5,curb+6,0],[v+4,curb+6,rise],[v+5,curb+5.5,rise],
      [v+8,curb+.5,rise],[v+9,curb,rise]);
  }
  profile.push([tip-15,curb,rise]);
  row(curb+depth/2,58.5,11,side);
  if(!compact) {
    row(curb+depth/2,120,6,side);
    row(curb+1.4,139,3,side,7,2.8);
  }
  row(curb+1.4,187.8-trim,1,side,7,2.8);

  // Double ranks with a central pedestrian break, then a single
  // end row. Shorten the inner pair to leave the sweeping entrance open.
  const first=30, middle=first+9*pitch, other=middle+4.4;
  for(const v of [...(compact?[96,118]:[96,118,140,162,184]),tip-4]) {
    const count=v===96?5:9, end=other+count*pitch;
    const terminal=v===tip-4;
    for(const offset of terminal?[0]:[-3.8,3.8]) {
      const back=offset>0?1:-1;
      row(first+pitch/2,v+offset,9,0,pitch,depth,back);
      row(other+pitch/2,v+offset,count,0,pitch,depth,back);
    }
    const d=terminal?5.4:12.85;
    bed(first-1.48,v,d,2.56,side);
    bed(end+1.48,v,d,2.56,side);
    if(!terminal) {
      bed((first+middle)/2,v,middle-first-.1,1.94);
      bed((other+end)/2,v,end-other-.1,1.94);
    }
  }
  row(first+pitch/2,76,5);
  bed(first-1.48,76,5.44,2.56,side);
  bed(first+5*pitch+1.48,76,5.44,2.56,side);
  const angle=Math.atan(.44), dx=Math.cos(angle)*pitch, dv=Math.sin(angle)*pitch;
  row(43,61.4,14,angle);
  for(const i of [-1,14]) bed(43+i*dx,61.4+i*dv,5.45,2.45,side+angle);
  // A planted border follows the outer lane, beyond the swept tire path.
  for(let v=85;v<tip-15;v+=12.5) bed(96.2,v,11.4,2.65,side);

  bed(curb+2.52,89.5,4.65,2.1);
  bed(curb+.6,tip-3,5.9,2.8,0,level);
  const right=(v:number)=>{
    if(v>=80) return 98;
    // Quadratic ease into and out of the diagonal tangent.
    const t=(v-44)/36;
    return start+(98-start)*(t<.5?2*t*t:1-2*(1-t)**2);
  };
  const sections=profile.map(([v,l,h])=>[v,l,right(v),h]);
  for(let v=46;v<=80;v+=2) {
    const l=v<51?curb+7-Math.sqrt(49-(51-v)**2):curb;
    sections.push([v,l,right(v),rise]);
  }
  sections.sort((a,b)=>a[0]-b[0]);
  for(let i=1;i<=12;i++) {
    const a=i*Math.PI/24;
    sections.push([tip-15+15*Math.sin(a),curb+15*(1-Math.cos(a)),83+15*Math.cos(a),rise]);
  }
  const edge=sections.map(([v,,r])=>[origin+r,z-v]);
  edge.push([origin+curb+15,z-tip]);
  const arc=[49,54,58,62,66,70,75].map(v=>[origin+right(v)+3.7,z-v]);
  const lot={rows,arc,beds,pavilions,plaza,edge,links:links.map(v=>z-v),spine:origin+middle+2.2,
    ...populate(rows,y,z,options)};

  function install({deck,soil,walks,bank,cut,quad}:StationSurface) {
    const panel=(target:Faces,l:number,r:number,a:number,b:number,h:number,k=h)=>
      quad(target,[l,h,a],[r,h,a],[r,k,b],[l,k,b]);
    const lip=z-12-walk;
    for(const [a,b,h,k] of [[plaza.north,lip-3,rise,rise],[lip-3,lip,rise,0]])
      panel(walks,platform[1],west,a,b,y+h,y+k);
    panel(walks,west,east,plaza.north,plaza.south,level);
    panel(walks,origin+22,origin+26,plaza.south,lip,level);
    panel(soil,origin+10,x-half-8,plaza.north,z-20,y-.38);
    bank.push([platform[1]-10,x-half+10,plaza.north-12,lip+10,y-.7]);
    cut.push([platform[1],x-half,plaza.north,lip]);
    // Adjacent ribbons share the exact line between paving and traffic.
    // Grade the fill beyond the curved edge to protect all cut-cell corners.
    for(let i=1;i<sections.length;i++) {
      const [v,l,r,h]=sections[i-1], [u,m,s,k]=sections[i];
      const a=z-v,b=z-u;
      quad(deck,[origin+l,y,a],[origin+r,y,a],[origin+s,y,b],[origin+m,y,b]);
      quad(walks,[platform[1],y+h,a],[origin+l,y+h,a],[origin+m,y+k,b],[platform[1],y+k,b]);
      const verge=(v:number)=>v<80?7:3;
      quad(soil,[origin+10,y-.38,a],[origin+r+verge(v),y-.38,a],
        [origin+s+verge(u),y-.38,b],[origin+10,y-.38,b]);
    }
    // Give the planted islands firm raised footing inside the rounded
    // coping. Inset the collision surface under the gravel and keep
    // the chamfers clear of the striped turning areas.
    for(const {x,z,y:h,yaw,w,d} of beds) {
      if(h!==y) continue; // The raised plazas already provide firm support.
      const c=Math.cos(yaw),s=Math.sin(yaw);
      const point=(u:number,v:number)=>[x+c*u+s*v,h+.11,z-s*u+c*v];
      const r=d/2-.09, end=(w-d)/2;
      const stations=[[-end-.91*r,.32*r],[-end-.6*r,.78*r],[-end,r],
        [end,r],[end+.6*r,.78*r],[end+.91*r,.32*r]];
      for(let i=1;i<stations.length;i++) {
        const [a,l]=stations[i-1],[b,m]=stations[i];
        quad(walks,point(a,-l),point(a,l),point(b,m),point(b,-m));
      }
    }
    panel(soil,origin+10,origin+86,z-tip-3,z-tip,y-.38);
    bank.push([platform[1]-10,origin+116,z-tip-13,plaza.north+10,y-.7]);
    cut.push([platform[1],origin+106,z-tip-3,plaza.north]);
  }
  return {approach,install,lot,tip};
}
