import { BufferGeometry, Float32BufferAttribute } from "three";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument.ts";
import { landSurvey } from "../worldBuilder/generation/landSurvey.ts";
import { isRegionalLand, isRegionalWater, oceanHorizon } from "./regionalSurfaceGeometry.ts";
import { waterDatum } from "./visibility.ts";
import { smooth, weatherAt } from "./weather.ts";
import { coastalWaveGrid } from "./coastalWaves.ts";

// The exposed beach between the La Jolla Shores approach and the Scripps shore.
// West is open Pacific. The Cove, its kelp beds, and the marina fall outside these bounds.
export const shoresBreak = { west: -1205, east: -1005, north: -2095, south: -1937 };

/** Follow the installed collision triangles to the sea plane on each transect. */
export function buildShoreBreak(objects: LayoutObject[]) {
  const { west, east, north, south } = shoresBreak;
  const local = objects.filter(({position, size}) => position[0]+size[0]/2 >= west && position[0]-size[0]/2 <= east &&
    position[2]+size[2]/2 >= north-3 && position[2]-size[2]/2 <= south+3);
  const water = local.filter(isRegionalWater), ground = landSurvey(local.filter(isRegionalLand));
  const datum = waterDatum(water);
  const tide = coastalWaveGrid(oceanHorizon(objects.filter(isRegionalWater)).length);
  const g = new BufferGeometry();
  const vertices: number[] = [], coords: number[] = [], indices: number[] = [];
  if (datum !== null) {
    const contour = (z: number) => {
      let wet = west, dry = east;
      if ((ground(wet, z) ?? Infinity) > datum || (ground(dry,z) ?? -Infinity) <= datum) return;
      for (let i=0; i<18; i++) {
        const mid = (wet+dry)/2;
        const y = ground(mid,z);
        if (y === undefined) return;
        if (y > datum) dry = mid;
        else wet = mid;
      }
      return (dry+wet)/2;
    };
    const rows = 90, columns = 90, inner = -9, outer = 43;
    let previous = -1;
    for (let row=0; row<=rows; row++) {
      const z = north + (south-north)*row/rows, shore = contour(z);
      // The native ocean must meet the transect on the exposed side of the berm.
      if (shore === undefined || !water.some(tile => Math.abs(tile.position[2]-z) <= tile.size[2]/2 &&
        Math.abs(tile.position[0]-(shore-33)) <= tile.size[0]/2)) { previous = -1; continue; }
      const dx = ((contour(z+1.5) ?? shore) - (contour(z-1.5) ?? shore))/3;
      const across = Math.hypot(1, dx), start = vertices.length/3;
      for (let column=0; column<=columns; column++) {
        const metres = inner + (outer-inner)*column/columns;
        const x = shore-metres*across;
        // A static sample of the real beach lets the film climb and recede over sand.
        vertices.push(x, ground(x,z) ?? datum-3, z);
        coords.push(metres, z-north);
        const tile = water.find(o => Math.abs(o.position[0]-x) <= o.size[0]/2 && Math.abs(o.position[2]-z) <= o.size[2]/2);
        tide.sample(tile,x,z);
        if (previous < 0 || column === columns) continue;
        const a = start+column, b = previous+column;
        indices.push(b,b+1,a,b+1,a+1,a);
      }
      previous = start;
    }
  }
  g.setAttribute("position",new Float32BufferAttribute(vertices,3));
  g.setAttribute("beach",new Float32BufferAttribute(coords,2));
  g.setAttribute("surfCorners",new Float32BufferAttribute(tide.corners,3));
  g.setAttribute("surfWeights",new Float32BufferAttribute(tide.weights,3));
  g.setIndex(indices);
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 3;
  return { geometry: g, knots: tide.knots, level: datum ?? 0 };
}

export function shoreSeaState(seconds: number) {
  const w = weatherAt(seconds, -1092, -2016);
  const sea = Math.min(1, .80*smooth(1,1.65,w.swell) + .2*smooth(2,11,w.windMps));
  return { swell: w.swell, cloud: w.cloud, amplitude: .58 + .80*sea, runup: 1.65 + 2.25*sea };
}

export const shoreBreakField = `
  uniform float surfTime, amplitude, runup;
  // Longer sets steepen as they approach the shallows. Alongshore phase offsets
  // let sections peel at different times along a single advancing crest.
  float waveCycle(vec2 p) {
    return p.x/(11.2+.055*max(p.x,0.)) + surfTime/7.8 + .0023*p.y
      + .082*sin(p.y*.092+surfTime*.18) + .045*sin(p.y*.21-surfTime*.12);
  }
  float setPower(vec2 p) {
    return .72 + .17*sin(.046*p.y-.158*surfTime+.063*p.x) + .11*sin(.105*p.y+.09*surfTime);
  }
  float reach(vec2 p) {
    return .5 - runup*(.45+.55*cos(6.283185*waveCycle(vec2(0.,p.y))-.56))
      + .13*sin(p.y*.31+surfTime*.52);
  }
  float coastalFade(vec2 p) {
    return smoothstep(-9.,-6.8,p.x)*smoothstep(0.,10.,p.y)*(1.-smoothstep(148.,158.,p.y))*(1.-smoothstep(33.,43.,p.x));
  }`;
export const shoreBreakVertex = `
  #include <fog_pars_vertex>
  ${shoreBreakField}
  uniform sampler2D surfWater;
  uniform float waterLevel;
  attribute vec3 surfCorners, surfWeights;
  float knotHeight(float i) { return texelFetch(surfWater,ivec2(int(i),0),0).r; }
  attribute vec2 beach;
  varying vec2 coast;
  varying float nativeHeight;
  varying float groundHeight;
  void main() {
    coast=beach;
    groundHeight=position.y-waterLevel;
    nativeHeight=dot(surfWeights,vec3(knotHeight(surfCorners.x),knotHeight(surfCorners.y),knotHeight(surfCorners.z)));
    float cycle=waveCycle(beach);
    float crest=pow(.5+.5*cos(6.283185*cycle),4.4);
    float beachWave=amplitude*setPower(beach)*crest*smoothstep(.1,6.,beach.x)*coastalFade(beach);
    float h=waterLevel+.035+nativeHeight+beachWave;
    // Thin swash sits on the actual ground on the landward part of the strip.
    float y=max(h,position.y+.028);
    // The narrow tongue leans over the steeper shore-facing slope before collapsing.
    float curl=.69*beachWave*pow(.5+.5*cos(6.283185*(cycle+.034)),7.);
    vec4 mvPosition=modelViewMatrix*vec4(position.x+curl,y,position.z,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }`;
export const shoreBreakFragment = `
  #include <fog_pars_fragment>
  ${shoreBreakField}
  uniform vec3 horizon;
  uniform float light;
  varying vec2 coast;
  varying float nativeHeight;
  varying float groundHeight;
  float hash(vec2 p) {
    vec3 p3=fract(vec3(p.xyx)*.1031);
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float noise(vec2 p) {
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  void main() {
    vec2 p=coast;
    float edge=coastalFade(p)*(1.-smoothstep(.64,1.03,groundHeight));
    float toe=reach(p)-clamp(nativeHeight*5.,-3.,3.);
    float wet=smoothstep(toe-.12,toe+.28,p.x);
    if(edge*wet<.004) discard;
    vec2 drift=vec2(p.x+surfTime*.65,p.y);
    float grain=noise(drift*vec2(2.2,1.7));
    float bubbles=noise(drift*vec2(.88,.60))+.34*(grain-.5);
    float cycle=waveCycle(p)+.043*(bubbles-.5);
    float phase=fract(cycle+.5)-.5;
    float taper=smoothstep(.29,.86,setPower(p)+.42*(noise(vec2(p.y*.08,floor(cycle+.5)))-.5));
    float lip=1.-smoothstep(.008,.040+.017*grain,abs(phase));
    float trailing=smoothstep(-.018,.030,phase)*(1.-smoothstep(.052,.25,phase));
    float lace=1.-smoothstep(.025,.15+fwidth(bubbles),abs(bubbles-.54));
    float fine=noise(drift*vec2(4.6,3.8)+.48*bubbles);
    float fizz=1.-smoothstep(.025,.13+fwidth(fine),abs(fine-.56));
    float cap=(lip*(.56+.44*grain)+trailing*(.11+.65*lace+.29*fizz))*taper*smoothstep(1.,6.,p.x);
    float film=1.-smoothstep(1.,7.3,p.x);
    float trace=1.-smoothstep(.08,.36+.19*grain,abs(p.x-toe));
    float wash=film*(trace*(.52+.48*grain)+(.04+.24*lace+.29*fizz)*(.42+.58*bubbles));
    float foam=clamp(max(cap,wash),0.,1.);
    float face=pow(.5+.5*cos(6.283185*(cycle+.056)),3.)*smoothstep(1.,8.,p.x)*taper;
    // Continuous curvature keeps the wet face smooth between the sampled grid vertices.
    float forward=smoothstep(.025,.60,-1.9*amplitude*sin(6.283185*phase)*pow(.5+.5*cos(6.283185*phase),3.4));
    vec3 jade=mix(vec3(.049,.25,.24),vec3(.014,.095,.117),forward);
    float rim=pow(.5+.5*cos(6.283185*(cycle+.038)),12.);
    vec3 rolling=mix(jade,horizon,.18+.42*(1.-forward))*light;
    rolling+=vec3(.018,.055,.050)*rim*face;
    vec3 white=mix(vec3(.70,.83,.80),vec3(.98,.985,.92),grain)*light;
    float alpha=edge*wet*clamp(.82*face+.23*film+foam*.80,0.,.97);
    if(alpha<.018) discard;
    gl_FragColor=vec4(mix(rolling,white,smoothstep(.04,.89,foam)),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;
