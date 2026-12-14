import { partTransform, type LayoutObject, type LayoutPart, type V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";

type Path = {points: V3[]; width: number};
type Ramp = Path & {id: string; clearWidth: number};

function projection(path: Path, position: V3) {
  let distance = Infinity, point = path.points[0];
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i-1], b = path.points[i];
    const x = b[0]-a[0], z = b[2]-a[2];
    const t = Math.max(0, Math.min(1, ((position[0]-a[0])*x+(position[2]-a[2])*z)/(x*x+z*z)));
    const dx = a[0]+x*t-position[0], dz = a[2]+z*t-position[2];
    const sq = dx*dx+dz*dz;
    if (sq < distance) {
      distance = sq;
      point = [a[0]+x*t, a[1]+(b[1]-a[1])*t, a[2]+z*t];
    }
  }
  return {distance: Math.sqrt(distance), point};
}

// Trim the actual grade-fitted paint, leaving the load-bearing slab intact.
function cutStripe(road: LayoutObject, part: LayoutPart, colorAt: (p: V3, station: number) => string | undefined) {
  const axis = road.parts[0].rise ? 0 : 2;
  const n = Math.ceil(part.size[axis]*road.size[axis]*2), fraction = 1/n;
  const pieces: LayoutPart[] = [];
  let previous: string | undefined, start = 0;
  for (let i = 0; i <= n; i++) {
    const at = (i+.5)*fraction-.5;
    const probe: LayoutPart = {...part, position: [...part.position]};
    probe.position[axis] += part.size[axis]*at;
    probe.position[1] += (part.rise ?? 0)*at;
    const shade = i===n ? undefined : colorAt(partTransform(road,probe).position, (i+.5)*fraction*part.size[axis]*road.size[axis]);
    if (shade===previous) continue;
    if (previous) {
      const center = ((start+i)*fraction-1)/2, run = (i-start)*fraction;
      const paint: LayoutPart = {...part, color: previous, position: [...part.position], size: [...part.size]};
      paint.position[axis] += part.size[axis]*center;
      paint.position[1] += (part.rise ?? 0)*center;
      paint.size[axis] *= run;
      if (part.rise) paint.rise = part.rise*run;
      pieces.push(paint);
    }
    previous = shade; start = i;
  }
  return pieces;
}

/** Through shoulder becomes a short dotted guide wherever a slip crosses it. */
export function taperThroughShoulders(road: LayoutObject, ramps: Ramp[], station: number) {
  road.parts = road.parts.flatMap(part => part.color!=="#e3e3d9" ? [part] : cutStripe(road,part,(p,chainage) => {
    const crosses = ramps.some(ramp => {
      const near = projection(ramp,p);
      return near.distance < ramp.clearWidth/2-.05 && Math.abs(near.point[1]-p[1]) < .48;
    });
    return !crosses || (station+chainage)%4.2<1.5 ? part.color : undefined;
  }));
}

/** An exit shares the through carriageway until there is a painted island
 * between lanes. An entrance reverses the same order in the travel direction. */
export function taperRampEdges(road: LayoutObject, main: Path, clearWidth: number) {
  road.parts = road.parts.flatMap(part => part.solid!==false ? [part] : cutStripe(road,part,p => {
    const near = projection(main,p);
    if (Math.abs(near.point[1]-p[1]) > .7) return part.color;
    if (near.distance < clearWidth/2-.2) return undefined;
    return near.distance < main.width/2+1.5 ? "#e3e3d9" : part.color;
  }));
}

export function goreHatching(main: Path, clearWidth: number, ramp: Ramp) {
  const result: LayoutObject[] = [];
  // Trace outwards from the shared freeway lane toward the arterial, testing
  // both paved outlines so that no diagonal is ever painted over open ground.
  const points = ramp.id.endsWith("-off") ? ramp.points : [...ramp.points].reverse();
  let station = 0, next = 0;
  for (let i=1; i<points.length; i++) {
    const a=points[i-1],b=points[i], dx=b[0]-a[0],dz=b[2]-a[2], length=Math.hypot(dx,dz);
    for (; next<station+length; next+=2.8) {
      const t=(next-station)/length, q:V3=[a[0]+dx*t,a[1]+(b[1]-a[1])*t,a[2]+dz*t];
      const m=projection(main,q), d=m.distance;
      const lo=clearWidth/2+.05, hi=d-ramp.clearWidth/2-.1;
      if(hi-lo < .42 || d>main.width/2+ramp.width/2-.45 || Math.abs(m.point[1]-q[1])>.2)continue;
      const nx=(q[0]-m.point[0])/d, nz=(q[2]-m.point[2])/d;
      const inkX=nx*(hi-lo)+.95*dx/length, inkZ=nz*(hi-lo)+.95*dz/length;
      const y=Math.max(m.point[1],q[1])+.032;
      const ink=colliderBox(ramp.id+"-gore-"+result.length,"lane-paint",
        [m.point[0]+nx*lo+inkX/2,y,m.point[2]+nz*lo+inkZ/2],
        [.18,.024,Math.hypot(inkX,inkZ)],"#e6e5db",Math.atan2(inkX,inkZ)*180/Math.PI,false);
      ink.name="Painted freeway gore";
      result.push(ink);
    }
    station+=length;
  }
  return result;
}
