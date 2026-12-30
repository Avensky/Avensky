// Local longitudinal sections in metres. Fit the two toes to the ground
// beside the crossing, with the crown under the box girder. A separate
// clearance envelope can cut a path through either face of the fill.
type Point = [number,number,number];
export function bridgeApproach(stations:number[][], path:number[][], halfWidth:number,
  allowance=.28, batter=.55, ridgeHalfWidth=0):Point[][] {
  if(!(halfWidth>0 && batter>0 && allowance>0 && ridgeHalfWidth>=0)) throw Error("Invalid clearance envelope");
  // A seated section ends with the actual half-width of its road slab.
  // Reserve six intervals for the full flat bearing and two per wing.
  // Unseated sections retain the rounded profile and optional trail cut.
  return stations.map(([x,n,ny,c,cy,s,sy,seat],i)=>{
    if(!(n<c && c<s) || (i>0 && stations[i-1][0]>=x)) throw Error("Invalid approach stations");
    const j=path.findIndex(p=>p[0]>=x);
    const clearance=(z:number)=>{
      if(j<1) return Infinity;
      const a=path[j-1],b=path[j],t=(x-a[0])/(b[0]-a[0]);
      const lateral=Math.abs(z-(a[2]+t*(b[2]-a[2])));
      return a[1]+t*(b[1]-a[1])-allowance+batter*Math.max(0,lateral-halfWidth);
    };
    return Array.from({length:11},(_,k):Point=>{
      // Broaden the bearing below a multi-lane deck before cutting out
      // the path, retaining the fixed toes beside neighbouring roads.
      const [toe,level]=k<5 ? [n,ny] : [s,sy];
      const d=Math.abs(k-5);
      if(seat!==undefined) {
        if(!(seat>0 && seat<Math.abs(toe-c))) throw Error("Shoulder outside approach");
        const edge=c+(k<5?-seat:seat);
        const t=Math.max(0,(d-3)/2);
        const z=d<=3?c+(edge-c)*d/3:edge+(toe-edge)*t;
        const y=cy+(level-cy)*t;
        if(clearance(z)<y && d<=3) throw Error("Path crosses bearing");
        return [x,+Math.min(y,clearance(z)).toFixed(5),+z.toFixed(5)];
      }
      const z=c+(toe-c)*d/5;
      const reach=Math.abs(toe-c), flat=Math.min(ridgeHalfWidth,reach*.8);
      const t=Math.max(0,(Math.abs(z-c)-flat)/(reach-flat));
      const y=Math.min(cy+(level-cy)*t*t*(3-2*t),clearance(z));
      return [x,+y.toFixed(5),+z.toFixed(5)];
    });
  });
}

// Sections run from the bearing into the open span, in either direction.
// Each section is [station, left, right, deck, groundL, groundR, optional
// fall fraction]. Both edges start at the soffit, then meet the surveyed
// ground independently. A skew or changing width follows the bridge cuts.
export function abutmentFill(rows:number[][], depth:number, axis:"x"|"z"="z"):Point[][] {
  if(rows.length<2 || !(depth>0)) throw Error("Invalid abutment");
  const start=rows[0][0], distance=rows[rows.length-1][0]-start;
  const faces:Point[][]=[];
  let prior:Point[]=[];
  rows.forEach(([s,l,r,y,a,b,fall=(s-start)/distance],i)=>{
    if(![s,l,r,y,a,b,fall].every(Number.isFinite) || l>=r || fall<0 || fall>1 ||
       (!i && fall!==0) || (i>0 && (s-rows[i-1][0])*distance<=0))
      throw Error("Invalid abutment section");
    const side=(offset:number,ground:number):Point=>{
      const seat=y-depth;
      const h=+(seat+fall*(Math.min(seat,ground)-seat)).toFixed(5);
      return axis==="z"?[offset,h,s]:[s,h,offset];
    };
    const row=[side(l,a),side(r,b)];
    if(i) {
      const [u,v]=prior,[w,t]=row;
      if((axis==="z")===(distance>0)) faces.push([u,w,t],[u,t,v]);
      else faces.push([u,v,t],[u,t,w]);
    }
    prior=row;
  });
  return faces;
}

const snap=(x:number)=>+x.toFixed(5);
function cut(rows:number[][],s:number) {
  const i=Math.max(1,rows.findIndex(r=>r[0]>=s));
  const a=rows[i-1],b=rows[i];
  if(s<a[0] || s>b[0]) throw Error("Abutment outside survey");
  return a.map((u,k)=>u+(b[k]-u)*(s-a[0])/(b[0]-a[0]));
}

// Seat the slab across its full width between the two diverging roads.
// Preserve the grade of each adjacent shoulder and stop slightly inside
// its curb. Only the rows west of the abutment carry the approach slab.
export function palmBearing(p:{flyover:number[][]; stations:number[][]; low:number[][]},depth:number) {
  // Keep a continuous bearing past the pavement joint. The bridge opens
  // at the head of the sloping end face, just before the bike crossing.
  const end=p.flyover[p.flyover.length-1][0];
  // Keep the bends in both toes, even between two bridge sections.
  const xs=[...new Set([...p.flyover,...p.stations,...p.low].map(r=>r[0])
    .filter(x=>x>=6810 && x<=end))].sort((a,b)=>a-b);
  return xs.map(x=>{
    const [,y,c,w]=cut(p.flyover,x);
    const [,h,,,edge]=cut(p.stations,x);
    const [,v,z,half]=cut(p.low,x);
    const n=edge+.06,s=z-half-.06;
    return [x,n,Math.min(y-depth-.02,h-.09),c,y-depth,s,Math.min(y-depth-.02,v-.09),w].map(snap);
  });
}

// A flat bearing for the descending bridge, flanked by a low freeway
// on the left and a climbing entry on the right. Keep the return lane
// on its own grade even where the two shoulders almost touch.
export function palmLanding(p:{north:number[][]},n:{upper:number[][]; entry:number[][]},depth:number) {
  // At the foot of the grade, join the two surveyed embankments at
  // their actual intersection. Otherwise the old ridge pokes through
  // the soffit, or leaves a notch between the new slope and the verge.
  const [,w0,,h0]=cut(n.entry,14480);
  const grade=(h0-.25-2.6667)/14;
  const meeting=7106+(6.78-2.6667-(7106-w0+14)*grade)/(grade-.03);
  const rows=[14440,14450,14460,14465,14470,14475,14480].map(z=>{
    const [,l,r,y]=cut(n.upper,z),[,w,e,h]=cut(n.entry,z);
    const [,x,level]=cut(p.north,z);
    const t=Math.max(0,(z-14460)/20);
    const ground=z===14480?2.6667:level-.45;
    const seat=z<14460?y-.25-(depth-.25)*(z-14440)/20:y-depth;
    const left=l+t*(7106-l),right=r+t*(meeting-r);
    const start=cut(n.upper,14460)[3]-depth;
    const point=(u:number,v:number):Point=>[snap(u),snap(v),z];
    return [
      point(z===14480?7084.8167:Math.max(l-14,x+9),ground+.09*t),
      point(left,t?start+t*(6.78-start):seat),
      point(right,t?start+t*(6.78+(meeting-7106)*.03-start):seat),
      point(w,h-.25),point(e,h-.25),point(e+14,ground)
    ];
  });
  const faces:Point[][]=[];
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=rows[i];
    for(let j=1;j<b.length;j++) {
      if(b[j-1][0]<b[j][0]) faces.push([a[j-1],b[j-1],b[j]]);
      if(a[j-1][0]<a[j][0]) faces.push([a[j-1],b[j],a[j]]);
    }
  }
  return faces;
}
