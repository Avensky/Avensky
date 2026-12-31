// All lateral dimensions are metres to the driver's right. Supply the
// surveyed curb sockets and projected lane centres at the far crosswalk.
export const headings={east:[1,0],west:[-1,0],north:[0,-1],south:[0,1]} as const;
type Site=[number,number,number];
export type Face="left"|"through"|"right";
type Socket={heading:keyof typeof headings; street:string; curb:Site; axis?:number[]};
type Lane={center:number;face:Face};
export type CaliforniaApproach=Socket & ({lanes:(Lane|{center:Site;face:Face})[]} | {
  median?:Site; repeater?:Site;
  left:number[]; through:number[]; right:boolean;
});
type Head={r:number;face:Face;low?:boolean};
type Plate={r:number;arrows:[Face,Face]};
type Mast={site:Site;steelBase?:boolean;lamp:boolean;span:number;heads:Head[];plates:Plate[]};

// Coordinates are X on north/south streets and Z on east/west streets.
// Pass the motor edges in driver order. A turn bay can be added without
// moving through heads or counting a bicycle lane, buffer or parking row.
export function laneCenters(count:number,inside:number,outside:number):Lane[] {
  if(!Number.isInteger(count) || count<1 || !Number.isFinite(inside+outside) || inside===outside)
    throw Error("Supply travel lanes between distinct motor edges");
  return Array.from({length:count},(_,i)=>({center:inside+(i+.5)*(outside-inside)/count,face:"through"}));
}

function checkOrder(centers:number[]) {
  if(!centers.length || centers.some((r,i,a)=>!Number.isFinite(r) || r>=0 || (i>0 && r<=a[i-1])))
    throw Error("Supply ordered lane centres left of the curb");
}

export function californiaApproach(input:CaliforniaApproach) {
  const {heading,street,curb}=input;
  // The signal phase is independent of the surveyed stop-line tangent.
  const [dx,dz]=input.axis??headings[heading];
  const length=Math.hypot(dx,dz);
  if(!(length>0 && Number.isFinite(length)))throw Error("Missing approach bearing");
  const fx=dx/length,fz=dz/length;
  const bearing=input.axis?{axis:[fx,fz]}:{};
  const offset=([x,,z]:Site)=>-fz*(x-curb[0])+fx*(z-curb[2]);
  const pole=(site:Site,span=0,lamp=false):Mast=>({site,span,lamp,heads:[],plates:[]});
  if("lanes" in input) {
    // Project the inbound stop line onto the far arm. Offset entrances
    // and turn-only legs need not match the receiving lane count.
    const heads=input.lanes.map(({center,face})=>({
      r:Array.isArray(center)?offset(center):fx ? fx*(center-curb[2]) : -fz*(center-curb[0]),face,
    }));
    checkOrder(heads.map(h=>h.r));
    const mast=pole(curb,heads[0].r,true);
    // A flanged steel base shares the fixture's detail tier. The walk
    // remains its own continuous concrete surface when fixtures unload.
    mast.steelBase=true;
    mast.heads=heads;
    return {heading,street,...bearing,masts:[mast]};
  }
  const {median,repeater,left,through,right}=input;
  const inner=through[0],outer=through.at(-1)!;
  checkOrder(through.length ? [...left,...through] : []);
  const masts:Mast[]=[];
  if(median && offset(median)<inner && through.length>1) {
    // Keep the centre of a divided road open between two shorter arms.
    const island=pole(median,inner-offset(median)),side=pole(curb,outer,true);
    island.heads.push({r:island.span,face:"through"});
    side.heads.push({r:outer,face:"through"});
    if(left.length)island.heads.push({r:0,face:"left",low:true});
    if(right)side.heads.push({r:0,face:"right",low:true});
    masts.push(island,side);
  } else {
    const turn=left.length?(left[0]+left[left.length-1])/2:undefined;
    const side=pole(curb,turn??inner,true);
    if(turn!==undefined)side.heads.push({r:turn,face:"left"});
    side.heads.push({r:inner,face:"through"});
    if(through.length>1)side.heads.push({r:outer,face:"through"});
    // Direction panels share their arm with the associated signal.
    if(turn!==undefined && left.length===2 && inner-turn>2.35)
      side.plates.push({r:turn+1.18,arrows:["left","left"]});
    if(right && outer< -2.35)side.plates.push({r:outer+1.18,arrows:["through","right"]});
    masts.push(side);
    if(repeater && left.length) {
      const opposite=pole(repeater);
      opposite.heads.push({r:0,face:"left",low:true});
      masts.push(opposite);
    }
  }
  return {heading,street,...bearing,masts};
}
export type CaliforniaPlan=ReturnType<typeof californiaApproach>;
