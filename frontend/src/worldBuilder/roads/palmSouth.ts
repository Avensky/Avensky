// Grade the single southbound lane independently of the rising north deck.
// Stations carry [east, elevation, south, ...lateral vector or half width].
// Fit by distance along the bend so the descent does not flatten as it turns.
type Row = number[];
const snap = (v:number)=>+v.toFixed(4);
export function gradePalmSouth(low:Row[],join:Row[]) {
  const path = [...low,...join.slice(1)];
  const peak=path.findIndex(p=>p[0]===6955);
  const toe=path.findIndex(p=>p[2]===14820);
  if(peak<1 || toe<=peak || join[0][0]!==low[low.length-1][0]) throw Error("Missing south ramp controls");
  const span = [0];
  for(let i=1;i<path.length;i++) {
    const [x,,z]=path[i-1], [u,,v]=path[i];
    const run=Math.hypot(u-x,v-z);
    if(!(run>0)) throw Error("Invalid south ramp station");
    span.push(span[i-1]+run);
  }
  const crest=10.85, length=span[toe]-span[peak], fall=path[toe][1]-crest;
  // Ease onto a steady descent after the relocated crossing. Round
  // both ends without steepening the middle of the curve.
  const run=Math.min(20,length/3);
  const graded=path.map(([x,y,z,...width],i)=>{
    if(x>6860 && i<=peak) y=crest-.30*((path[peak][0]-x)/95)**2;
    if(i>peak && i<toe) {
      const d=span[i]-span[peak];
      const travel=d<run ? d*d/(2*run) : d>length-run
        ? length-run-(length-d)**2/(2*run) : d-run/2;
      y=crest+fall*travel/(length-run);
    }
    return [x,snap(y),z,...width];
  });
  const approach=graded.slice(0,low.length);
  return {low:approach,lowJoin:[[join[0][0],approach[approach.length-1][1],...join[0].slice(2)],...graded.slice(low.length)]};
}

// Keep the graded core under both shoulders through the bend. The inner
// toe retreats toward the shoulder as the freeway comes alongside.
export function southRampFill(low:Row[],join:Row[],south:Row[]) {
  const road=[...low.filter(p=>p[0]>=6860).map(([x,y,z,w])=>[x,y,z,0,w]),
    ...join.slice(1).filter(p=>p[2]<14820)];
  const faces:Row[][]=[];
  let previous:Row[]=[];
  for(const [x,y,z,dx,dz] of road) {
    const project=(d:number,h:number)=>{
      const r=d/Math.hypot(dx,dz);
      const v=z+dz*r;
      const j=south.findIndex(p=>p[0]>=v);
      if(j<1) throw Error("Southbound fill beyond freeway survey");
      const [a,l]=south[j-1],[b,k]=south[j];
      const limit=l+(k-l)*(v-a)/(b-a)-9.02;
      return [Math.min(x+dx*r,limit),h,v].map(snap);
    };
    const inner=z>14800 ? Math.hypot(dx,dz) : 3.8;
    const row=[project(-10,1.8),project(-inner,y-.42),project(3.8,y-.42),project(10,1.8)];
    if(previous.length) for(let i=0;i<3;i++) {
      faces.push([previous[i],previous[i+1],row[i+1]],[previous[i],row[i+1],row[i]]);
    }
    previous=row;
  }
  return faces;
}
