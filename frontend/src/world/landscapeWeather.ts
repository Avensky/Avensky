import { smooth, weatherAt } from "./weather.ts";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import type { Relief } from "./terrainWeather.ts";

// Look back through the shower and its following fog. No frame history is
// needed after a late join, a time jump or a change of graphics quality.
export function afterRain(seconds: number, x: number, z: number, night: number) {
  if (night >= 1) return 0;
  const now = weatherAt(seconds, x, z);
  const light = (1 - night) * (1 - smooth(.08, .54, now.cloud)) * (1 - smooth(.1,.85,now.fog));
  if (light === 0) return 0;
  const rain = (ago: number) => weatherAt(seconds-ago,x,z).rain;
  return light * smooth(.04,.8,Math.max(rain(12), rain(40)*.85, rain(69)*.8, rain(83)*.4));
}

export function gust(seconds: number, x: number, z: number) {
  return .78 + .15*Math.sin(seconds*Math.PI + x*.18 + z*.13)
    + .07*Math.sin(seconds*Math.PI*2.5 + z*.42);
}

export type Breaker = { x: number; z: number; dx: number; dz: number };

// Sample actual wet and dry neighbors. Water tile edges, canal walls and
// inland rocks never generate a spray source by themselves.
export function breakers(field: Relief | undefined, level: number, items: LayoutObject[]) {
  const sites: Breaker[] = [];
  const water = items.filter(o => o.piece === "coastal-water-visual"
    && Math.abs(o.position[1]+o.size[1]-level)<.1).map(o => ({
      o, c:Math.cos(o.yaw*Math.PI/180), s:Math.sin(o.yaw*Math.PI/180),
    }));
  if (!water.length) return sites;
  const add = (x: number, z: number, dx: number, dz: number) => {
    if (water.some(({o,c,s}) => {
      const a=x-o.position[0], b=z-o.position[2];
      return Math.abs(c*a-s*b)<o.size[0]/2+.001 && Math.abs(s*a+c*b)<o.size[2]/2+.001;
    })) sites.push({x,z,dx,dz});
  };
  for (const rock of items) {
    if (rock.piece !== "scenic-rock") continue;
    const [x,y,z]=rock.position;
    if (y > level+.25 || y+rock.size[1] < level) continue;
    add(x-rock.size[0]*.47,z,-1,0);
  }
  if (field && field.heights.size <= 65_536) for (const [key,y] of field.heights) {
    if (y < level) continue;
    for (const [dx,dz] of axes) {
      if ((field.adjacent(key,dx,dz) ?? level-1) >= level) continue;
      const [x,z]=field.location(key);
      add(x+dx*(field.step-2),z+dz*(field.step-2),dx,dz);
    }
  }
  return sites.length <= 2048 ? sites : Array.from({length:2048}, (_,i) => sites[Math.floor(i*sites.length/2048)]);
}
const axes = [[1,0],[-1,0],[0,1],[0,-1]];
