import {sweetwaterChannel} from './southBayCoast.mjs';

// One-way game cross sections. The numbers are design choices in game
// metres. Neither emergency shoulder contributes a routable lane.
export function freewaySection(through = 4, auxiliary = 0) {
  if (!Number.isInteger(through) || through < 1 || !Number.isInteger(auxiliary) || auxiliary < 0)
    throw Error('Expected positive travel lanes and non-negative auxiliary lanes');
  const count = through + auxiliary, laneWidth = 3.65, inside = 3, outside = 3;
  const laneCenters = Array.from({length:count}, (_,i)=>(i - (count-1)/2)*laneWidth);
  return {through, auxiliary, laneWidth, laneCenters, inside, outside,
    width:inside + count*laneWidth + outside};
}

const length = (a,b)=>Math.hypot(b[0]-a[0], b[2]-a[2]);
const mix = (a,b,t)=>a+(b-a)*t;
const along = (p,axis,d)=>p.map((v,j)=>v+d*axis[j]);
function tangent(points,i) {
  const a=points[Math.max(0,i-1)], b=points[Math.min(points.length-1,i+1)];
  const d=length(a,b);
  return [(b[0]-a[0])/d,0,(b[2]-a[2])/d];
}
function right(axis) {return [-axis[2],0,axis[0]];}
export function parallel(points,offset) {
  return points.map((p,i)=>along(p,right(tangent(points,i)),offset));
}
function cubic([a,b,c,d],i,n) {
  const t=i/n, u=1-t;
  return a.map((v,j)=>u*u*u*v+3*u*u*t*b[j]+3*u*t*t*c[j]+t*t*t*d[j]);
}

// Interpolate the river survey without a corner in the carriageways.
// Positive Z is south. Right of the eastbound tangent is the south bank.
function channelPath() {
  const p=sweetwaterChannel.map(([x,z])=>[x,0,z]);
  const out=[];
  for(let i=1;i<p.length;i++){
    const d=length(p[i-1],p[i])/3;
    const curve=[p[i-1],along(p[i-1],tangent(p,i-1),d),along(p[i],tangent(p,i),-d),p[i]];
    const n=Math.ceil(d*3/6);
    for(let j=i===1?0:1;j<=n;j++)out.push(cubic(curve,j,n));
  }
  return out;
}
function port(road,index,offset) {
  const axis=tangent(road,index);
  return {point:along(road[index],right(axis),offset),axis};
}
function sampledRamp(curves,heights) {
  const points=[], stations=[];
  let total=0;
  for(const c of curves)for(let i=points.length?1:0;i<=80;i++){
    const point=cubic(c,i,80);
    if(points.length)total+=length(points.at(-1),point);
    points.push(point);
    stations.push(total);
  }
  for(const [i,p] of points.entries()){
    const t=stations[i]/total;
    const j=Math.max(1,heights.findIndex(row=>row[0]>=t));
    const [a,y]=heights[j-1], [b,h]=heights[j];
    p[1]=mix(y,h,(t-a)/(b-a));
  }
  return points;
}
const xyz=([x,z])=>[x,0,z];

// I-5 context for the diagram, expressed as [X,Z] control points in the
// same frame. Keep the two mouths of each carriageway in traffic order.
function i5Guide(controls) {
  const points=[];
  for(const seg of controls)for(let i=points.length?1:0;i<=36;i++)
    points.push(cubic(seg.map(xyz),i,36));
  return points;
}

// Uniform cubic B-spline spans share position, heading and curvature.
// A collinear control on either side of each terminal fixes its bearing
// and removes curvature exactly at the approach and merge.
function highReturn(start,main,southGuide) {
  const i5=southGuide.findIndex(p=>p[2]===1113);
  if(i5<=0||i5>=southGuide.length-1)throw Error('Missing I-5 south landing');
  const join=southGuide[i5], axis=tangent(southGuide,i5);
  const end=along(join,right(axis),2*main.laneWidth);
  const v=start.axis;
  const controls=[along(start.point,v,-65),start.point,along(start.point,v,65),
    ...[[389,793],[314,793],[256,874],[298,975]].map(xyz),
    along(end,axis,-75),end,along(end,axis,75)];
  const spans=[];
  for(let i=1;i<controls.length-2;i++){
    const [a,b,c,d]=controls.slice(i-1,i+3);
    const knot=(p,q,r)=>p.map((n,j)=>(n+4*q[j]+r[j])/6);
    spans.push([knot(a,b,c),b.map((n,j)=>mix(n,c[j],1/3)),
      b.map((n,j)=>mix(n,c[j],2/3)),knot(b,c,d)]);
  }
  const points=[];
  for(const span of spans)for(let i=points.length?1:0;i<=80;i++)points.push(cubic(span,i,80));
  points[0]=start.point.slice();
  points[points.length-1]=end.slice();
  const stations=[0];
  for(let i=1;i<points.length;i++)stations.push(stations.at(-1)+length(points[i-1],points[i]));
  // Integrate a trapezoidal grade so the road eases onto and off the crest.
  function rise(t) {
    const f=.16;
    if(t<=0)return 0;
    if(t>=1)return 1;
    if(t>1-f)return 1-rise(1-t);
    return (t<f?t*t/(2*f):t-f/2)/(1-f);
  }
  for(let i=0;i<points.length;i++){
    const t=stations[i]/stations.at(-1);
    points[i][1]=8+14.6*rise(t/.433)-14.45*rise((t-.54)/.46);
  }
  return points;
}

// Proposed alignments in the existing South Bay frame. This generates
// review geometry only. It does not overwrite any installed lane or deck.
export function sweetwaterFreewayPlan() {
  const river=channelPath(), bankOffset=59;
  const trunk=river.filter(([x])=>x>=558).map(([x,,z])=>[x,8,z]);
  const east=parallel(trunk,bankOffset), west=parallel(trunk,-bankOffset).reverse();
  const main=freewaySection(), approach=freewaySection(4,2), branch=freewaySection(2);
  // Directions and lane indices run in travel order, from the driver's left.
  const toSouth=port(west,west.length-1,-main.laneWidth);
  const toNorth=port(west,west.length-1, main.laneWidth);
  const fromSouth=port(east,0,-main.laneWidth);
  const fromNorth=port(east,0, main.laneWidth);
  const southGuide=i5Guide([
    [[310,450],[289,500],[284,558],[282.2,629]],
    [[282.2,629],[273,778],[260,750],[302,918]],
    [[302,918],[330,1030],[335,1047],[356.5,1113]],
    [[356.5,1113],[373,1163],[383,1211],[400,1250]],
  ]);
  const high=highReturn(toSouth,main,southGuide);
  const hill=sampledRamp([
    [toNorth.point,along(toNorth.point,toNorth.axis,53),xyz([403,784]),xyz([359,732])],
    [[359,0,732],xyz([321,687]),xyz([313,616]),xyz([323,563])],
  ],[[0,8],[.1,8.7],[.32,12.9],[.392,13.6],[.47,13],[.907,3.2],[1,2.2]]);
  const flyover=sampledRamp([
    [[289.5,0,629],xyz([286,735]),xyz([286,803]),xyz([307,883])],
    [[307,0,883],xyz([333,982]),xyz([383,989]),xyz([453,948])],
    [[453,0,948],xyz([506,917]),along(fromSouth.point,fromSouth.axis,-53),fromSouth.point],
  ],[[0,2.26],[.045,2.8],[.36,14.7],[.445,15.12],[.65,15.12],[.935,8.7],[1,8]]);
  const northEntry=sampledRamp([
    [[407,0,1150],xyz([390,1071]),xyz([412,993]),xyz([476,956])],
    [[476,0,956],xyz([523,929]),along(fromNorth.point,fromNorth.axis,-55),fromNorth.point],
  ],[[0,10.5],[.33,12.3],[.7,10.5],[1,8]]);
  const routes=[
    {id:'54W-5S',from:'54W',to:'5S',pair:[1,2],form:'high bridge',level:3,points:high},
    {id:'54W-5N',from:'54W',to:'5N',pair:[3,4],form:'hill',points:hill},
    {id:'5S-54E',from:'5S',to:'54E',pair:[1,2],form:'flyover',level:2,points:flyover},
    {id:'5N-54E',from:'5N',to:'54E',pair:[3,4],form:'entry',points:northEntry},
  ];
  const northGuide=i5Guide([
    [[440,1250],[422,1200],[410,1182],[399.7,1150]],
    [[399.7,1150],[366,1051],[352,985],[334,908]],
    [[334,908],[309,801],[304,633],[315.7,563]],
    [[315.7,563],[325,507],[343,462],[350,450]],
  ]);
  return {river,bankOffset,west,east,main,approach,branch,routes,southGuide,northGuide};
}
