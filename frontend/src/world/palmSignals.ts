import { signalLayers } from "./bayColors.ts";
import { palmSignalSites } from "./palmSignalCycle.ts";
import { avenueBrush } from "./palmAvenue.ts";
import { rampStripe } from "./palmFreeDrive.ts";

type Point = [number, number, number];
const white = 3, concrete = 7, steel = 8, housing = 15, amber = 16, green = 18, lens = 20;

// The crossing sits on the southbound approach before the two westbound
// turns. Keep the short grade fit independent of the lower I-5 carriageway.
function paint(x: number, z: number): Point {
  const y = z < 14640 ? rampStripe(z, 0)[1] - .04
    : z <= 14645 ? 10.66 + (z - 14640) * .022 : 10.77 + (z - 14645) * .024;
  return [x, y + .032, z];
}

// One batch per existing regional material. These are visual fixtures only.
// The admitted surface stream owns the returned geometries and their lifetime.
export function palmSignals() {
  const g=avenueBrush();
  const {quad,tri:triangle}=g;
  function stripe(layer: number, x0: number, x1: number, z0: number, z1: number) {
    quad(layer, paint(x0,z0), paint(x0,z1), paint(x1,z1), paint(x1,z0));
  }

  // The driver faces +Z, so a right turn bends towards decreasing world X.
  for (const offset of [-1.825, 1.825]) {
    const x = rampStripe(14634, offset)[0], corner = x - .35;
    stripe(white, x+.18, x+.56, 14631, 14634);
    function arc(i: number, r: number) {
      const t = i * Math.PI / 12;
      return paint(corner + r * Math.cos(t), 14634 + r * Math.sin(t));
    }
    for (let i=0; i<6; i++) quad(white, arc(i,.53), arc(i+1,.53), arc(i+1,.91), arc(i,.91));
    triangle(white, paint(corner,14634.04), paint(x-1.38,14634.72), paint(corner,14635.4));
  }
  stripe(white, 6925.5, 6933.3, 14640.76, 14641.24);
  for (let i=0; i<10; i++) {
    const x = 6924.45 + i;
    stripe(white, x, x+.52, 14642, 14645);
  }
  for (let i=0; i<7; i++) {
    const x = 6924.2 + i*1.42;
    stripe(green, x, x+.86, 14648, 14650);
  }

  // A single cantilever lands beyond the south edge of Palm. Both heads
  // face north and share the phase of the Exit 5A off-ramp.
  southboundMast(g,6935.25,10.9,14668.08,[6927.5,6931.15],[],palmSignalSites.south);
  return g.finish();
}

// Reuse the same far-side assembly on each southbound ramp. Keep the
// static red aspect over movements whose receiving road is unfinished.
export function southboundMast(g:ReturnType<typeof avenueBrush>,base:number,ground:number,z:number,
    turns:number[],closed:number[]=[],site?:number) {
  const {box,mastLight,visor,quad,tri}=g;
  const end=Math.min(...turns,...closed)-.55;
  box(concrete, base, ground, z, .58, .42, .58);
  box(steel, base, ground+.42, z, .22, 6.74, .22);
  mastLight(base,ground+7.16,z,-1,0,ground);
  box(steel, (base+end)/2, ground+6.96, z, base-end, .16, .18);
  for (const x of [...turns,...closed]) {
    box(steel, x, ground+6.66, z, .09, .30, .1);
    box(amber, x, ground+5.28, z, .65, 1.42, .08);
    box(housing, x, ground+5.32, z-.1, .57, 1.34, .2);
    for (const height of [6.41,5.99,5.57]) {
      const y=ground+height;
      visor(x,y,z-.205,0,-1);
      const edge = (i: number): Point => [
        x + .164*Math.cos(i*Math.PI/6), y + .164*Math.sin(i*Math.PI/6), z-.205,
      ];
      const color=closed.includes(x) && height===6.41 ? signalLayers.red : lens;
      for (let i=0; i<12; i++) tri(color, [x,y,z-.205], edge(i+1), edge(i));
    }
    if(!turns.includes(x))continue;
    const arrow=(k:number,layer:number)=>{
      const f=z-.213, y=ground+5.57+k*.42;
      quad(layer,[x+.12,y-.03,f],[x-.015,y-.03,f],[x-.015,y+.03,f],[x+.12,y+.03,f]);
      tri(layer,[x-.015,y-.11,f],[x-.137,y,f],[x-.015,y+.11,f]);
    };
    if(site===undefined)arrow(0,signalLayers.green);
    else for(let k=0;k<3;k++)g.lens(site,false,k,layer=>arrow(k,layer));
  }
}
