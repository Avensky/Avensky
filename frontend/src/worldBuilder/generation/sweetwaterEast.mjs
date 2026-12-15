// One-way access to the Center signals and the four ramps at SR-125.
// Coordinates here are in the same game metres as the two levee guides.
const centerKnots={
  'off-s':[[1208,15.42,566],[1280,12,590],[1336,11.4,554],[1352,11.385,520]],
  'on-s':[[1384,11.385,533],[1430,13,574],[1500,17.4,572],[1551,18.86,548]],
  'off-n':[[1524,18.82,388],[1455,14.5,367],[1400,11.438,366]],
  'on-n':[[1325,11.438,366],[1230,11.4,367],[1184,15.44,397]]
};

export function fitSweetwaterEast(road,a,b,{sample,ribbon}) {
  const id=road.id,first=a.point,last=b.point;
  let start=a.axis,end=b.axis,points;
  if(id.startsWith('ramp-sr54-sr125-')){
    const outbound=id.endsWith('-1')||id.endsWith('-2');
    const original=outbound?road.points[0]:road.points.at(-1);
    const target=outbound?first:last;
    // Fade the shift from the river bank to zero over 140 m. Separate
    // each fork while both branches are still on the same level apron.
    points=road.points.map((p,i)=>{
      const station=outbound?road.rows[i+1][5]:road.length-road.rows[i+1][5];
      const t=Math.max(0,Math.min(1,station/140)),factor=1-t*t*(3-2*t);
      const q=p.map((v,j)=>v+(target[j]-original[j])*factor);
      if(id.endsWith('-2'))q[2]-=13*Math.sin(Math.PI*t)**2;
      if(id.endsWith('-4'))q[2]-=8*Math.sin(Math.PI*t)**2;
      if(station<62)q[1]=target[1];
      return q;
    }).filter((_,i)=>{
      // Keep the original 3 m stations throughout each SR-125 merge.
      const to125=outbound?road.length-road.rows[i+1][5]:road.rows[i+1][5];
      return i%6===0 || i===road.points.length-1 || to125<135;
    });
  }else if(id.startsWith('ramp-center-sr54-')){
    // The south ramps go under the eastbound deck at the signal and
    // rise to its outside lane only after leaving the intersection.
    const turn=id.slice('ramp-center-sr54-'.length);
    if(turn==='off-s')end=[.28,-.96];
    if(turn==='on-s')start=[.6,.8];
    points=sample([first,...centerKnots[turn],last],start,end,15);
  }else return;
  return ribbon(road,points,start,end,1);
}
