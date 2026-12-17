import type { MapSnapshot } from "../store/world/worldStore.ts";
import { smooth } from "./weather.ts";

// Match weather/pavement.rs. The fall's local +Z points downstream.
export function runoffFor(map?: MapSnapshot | null) {
  const layout = map?.authored_layout;
  if (!map || layout?.repeat !== false) return null;
  const fall = layout.objects.find(o => o.id === "overlook-cascade" && o.piece === "excavated-waterfall");
  if (!fall) return null;
  const [i,j] = map.layout.kind === "fixed_grid" ? map.layout.origin : [0,0];
  const [x,y,z] = fall.position, yaw = fall.yaw * Math.PI / 180;
  return { x: x+i*map.cell[0], y, z: z+j*map.cell[1], halfWidth: fall.size[0]/2,
    dx: Math.sin(yaw), dz: Math.cos(yaw) };
}
export type Runoff = ReturnType<typeof runoffFor>;

export function runoffDepth(fall: Runoff, x: number, y: number, z: number) {
  if (!fall || Math.abs(y-fall.y) >= .8) return 0;
  const along = (x-fall.x)*fall.dx + (z-fall.z)*fall.dz;
  const across = (x-fall.x)*fall.dz - (z-fall.z)*fall.dx;
  const band = Math.abs(across + .48*Math.sin(along*.45))/Math.max(.1,fall.halfWidth);
  return smooth(-.4,.6,along)*(1-smooth(22,32,along))*
    (1-smooth(.55,1,band))*(1-smooth(.2,.8,Math.abs(y-fall.y)));
}

export const runoffField = `
  float runoffDepth(vec3 p, vec4 source, vec2 direction) {
    if (source.w <= 0. || abs(p.y-source.y) >= .8) return 0.;
    vec2 d = p.xz-source.xz;
    float along = dot(d,direction);
    float across = dot(d,vec2(direction.y,-direction.x));
    float band = abs(across+.48*sin(along*.45))/max(.1,source.w);
    return smoothstep(-.4,.6,along)*(1.-smoothstep(22.,32.,along))*
      (1.-smoothstep(.55,1.,band))*(1.-smoothstep(.2,.8,abs(p.y-source.y)));
  }
`;

// Value noise elongated along the flow. Wrap the moving coordinate so the
// road clock can loop without a visible jump in the stream.
export const waterNoise = `
  float waterHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float waterGrain(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    float a = mod(i.y,60.), b = mod(i.y+1.,60.);
    return mix(mix(waterHash(vec2(i.x,a)),waterHash(vec2(i.x+1.,a)),f.x),
               mix(waterHash(vec2(i.x,b)),waterHash(vec2(i.x+1.,b)),f.x),f.y);
  }
`;

// The plume spreads along the flow, then drifts downwind. Keep the effect
// local to the crest even when the same road passes below the spring.
export function waterfallMist(fall: Runoff, x: number, y: number, z: number,
  weather: { windX: number; windZ: number; rain: number; fog: number }) {
  if (!fall || Math.abs(y-fall.y) >= 8 || Math.abs(x-fall.x) > 40 || Math.abs(z-fall.z) > 40) return 0;
  const along = (x-fall.x)*fall.dx + (z-fall.z)*fall.dz;
  if (along <= -1 || along >= 24) return 0;
  const crosswind = weather.windX*fall.dz - weather.windZ*fall.dx;
  const offset = Math.max(-.45,Math.min(.45,crosswind*.04))*Math.max(0,along);
  const across = (x-fall.x)*fall.dz - (z-fall.z)*fall.dx - offset;
  const height = smooth(-1,0,y-fall.y)*(1-smooth(2,8,y-fall.y));
  const extent = smooth(-1,1,along)*(1-smooth(3,24,along));
  const width = fall.halfWidth + 2 + Math.max(0,along)*.33;
  return height*extent*(1-smooth(.15,1,Math.abs(across)/width))*
    (.36 + .19*weather.rain + .16*weather.fog);
}
