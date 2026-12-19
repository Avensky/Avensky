// Clockwise local time trial. The route uses streets only, with no closures,
// signals changed, career results or AI reservations.
type Point = readonly [number,number,number];
const north = -17.92845;
const corners: Point[] = [
  [225,4.45,north], [318,4.30,north], [411,6.70,north], [411,4.75,33],
  [411,4.25,85], [318,2.9051,85], [225,2.9051,85], [225,3.58,33],
];
export const lapStreets = ["heights","library","east","east-south","logan-east","logan-west","grant-south","grant"]
  .map(name => "bin-city-" + name);
export const lapGates = corners.map(([x,y,z],i) => {
  const [ex,ey,ez] = corners[(i+1)%corners.length];
  const length = Math.hypot(ex-x, ez-z);
  return {x:(x+ex)/2, y:(y+ey)/2, z:(z+ez)/2, dx:(ex-x)/length, dz:(ez-z)/length,
    length, rise:ey-y, direction:["east","east","south","south","west","west","north","north"][i]};
});
const station = ([x,,z]:Point,g:typeof lapGates[number]) => (x-g.x)*g.dx+(z-g.z)*g.dz;
const cross = ([x,,z]:Point,g:typeof lapGates[number]) => (z-g.z)*g.dx-(x-g.x)*g.dz;
export function onLoganCourse(p:Point) {
  return lapGates.some(g=>{
    const u=station(p,g);
    const y=g.y+g.rise*Math.max(-.5,Math.min(.5,u/(g.length-12.8)));
    return Math.abs(u)<=g.length/2+.75 && Math.abs(cross(p,g))<=6 && Math.abs(p[1]-y-.95)<1.55;
  });
}
export function crossesLoganGate(a:Point,b:Point,index:number) {
  const g=lapGates[index%lapGates.length];
  const start=station(a,g),end=station(b,g);
  if(start>=0 || end<0 || !onLoganCourse(a) || !onLoganCourse(b))return false;
  const t=-start/(end-start);
  const lateral=cross(a,g)*(1-t)+cross(b,g)*t;
  return lateral>=.1 && lateral<=4.7 && Math.abs(a[1]+t*(b[1]-a[1])-g.y-.95)<1.55;
}
export function nearLoganStart(p:Point) {
  return onLoganCourse(p) && Math.abs(station(p,lapGates[0])+7)<6 && cross(p,lapGates[0])>=.1 && cross(p,lapGates[0])<=4.7;
}
