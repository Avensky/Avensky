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

// A linear grade with a parabolic transition at each end spends half
// of each transition climbing at less than the full design grade.
export const transitionFraction=.1;
export function minimumGradeRun(rise,maxGrade=.08) {
  if(!Number.isFinite(rise)||!Number.isFinite(maxGrade)||maxGrade<=0)throw Error('Invalid rise or grade');
  return Math.abs(rise)/(maxGrade*(1-transitionFraction));
}

// A corridor can be compressed along its length. Lane width and clearances
// remain in vehicle metres. Use the same factor on X and Z, preserving turns.
export function measureCorridor(frame,projection,{points,through=4,auxiliary=0,maxGrade=.08,fit}={}) {
  if(!Array.isArray(points)||points.length<2)throw Error('Expected a road with two or more fixes');
  const [west,south,east,north]=frame.bounds;
  const {west:x0,east:x1,north:z0,south:z1}=projection.bounds;
  const width=x1-x0,depth=z1-z0;
  if(fit!==undefined && (!Array.isArray(fit)||fit.length!==2||!fit.every(v=>Number.isFinite(v)&&v>0)))
    throw Error('Expected a positive width and depth in metres');
  const factor=fit?Math.min(fit[0]/width,fit[1]/depth):1;
  const horizontalScale=factor*frame.horizontalScale;
  const section=freewaySection(through,auxiliary);
  const projected=points.map(p=>{
    if(!Array.isArray(p)||(p.length!==2&&p.length!==3)||!p.every(Number.isFinite)||
       p[0]<west||p[0]>east||p[1]<south||p[1]>north||p.length!==points[0].length)
      throw Error('Use consistent [longitude, latitude, optional height] inside the region');
    const {x,z}=projection.project(p[0],p[1]);
    return [x*factor,(p[2]??0)*projection.elevationScale,z*factor];
  });
  let metres=0;
  const spans=projected.slice(1).map(([x,y,z],i)=>{
    const [a,b,c]=projected[i];
    const run=Math.hypot(x-a,z-c);
    if(run<1e-6)throw Error('Coincident road fixes');
    const minimumRun=minimumGradeRun(y-b,maxGrade);
    metres+=run;
    return {from:i,to:i+1,run,rise:y-b,minimumRun,addRun:Math.max(0,minimumRun-run)};
  });
  return {world:{width:width*factor,depth:depth*factor,horizontalScale,verticalScale:projection.elevationScale},
    metres,sourceMetres:metres/horizontalScale,section,projected,spans};
}
