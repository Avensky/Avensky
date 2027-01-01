import plan from "../../../avenlab-server/src/world/palmStreets.json" with { type: "json" };
import { samplePalm, type avenueBrush } from "./palmAvenue.ts";
import { gardenSequence, type gardenBrush } from "./palmGarden.ts";

type Point = [number, number, number];
type Site = {
  x: number; z: number;
  draw(g: ReturnType<typeof avenueBrush>, garden: ReturnType<typeof gardenBrush>, instances: boolean): void;
};

// Each station owns a lamp, a tree and a shrub. Preserve the compact
// garden's seed cursor even when cells are built in reverse order.
export function palmStreetSites() {
  const sequence = gardenSequence(131675);
  const {random} = sequence;
  const sites: Site[] = [];
  function schedule(street: typeof plan.links[number], east: boolean, run: { start?: number; index?: number; stop?: number } = {}) {
    const {name, rows, lanes, openings,centerLane}=street;
    const first = run.start ?? rows[0][0]+14, stop = run.stop ?? rows[rows.length-1][0]-11;
    let panel=1;
    for (let i=run.index ?? 0, s=first; s<stop; s+=22+random()*9, i++) {
      const blocked=openings.some(([center,half]) => Math.abs(s-center)<half+9);
      // Consume a displaced fixture's draws so adding local curb cuts
      // cannot move lights and trees on the rest of the avenue.
      const added=centerLane && s>centerLane.start;
      if (blocked && !added) continue;
      const r = samplePalm(rows,s), d = i%2 ? 1 : -1;
      const edge = ([u,c,y,w,fall]: number[], offset: number, h: number): Point => {
        const v = c+d*(w+offset), level = y+(h-fall*w);
        return east ? [u,level,v] : [v,level,u];
      };
      const lamp = edge(r,.64,.07), tree = edge(r,3.76,-.345);
      const shrub = edge(samplePalm(rows,s+2.4),3.26,-.31);
      const palm = (s>14540 || name!=="13th") && (lanes>2 || i%2===1);
      const height = palm ? 5.55+random()*3.65 : 3.6+random()*1.8;
      const bloom = i%3!==0, seed = sequence.state();
      // Compact palm draws lean, drift, phase, 11 skirt pairs and 13
      // fronds. Tree draws four scales and five mounds. Each shrub draws
      // three heights and three mound rotations.
      const draws = (palm ? 3+11*2+13 : 4+5) + 3*2;
      for (let k=0; k<draws; ++k) random();
      if(blocked)continue;
      // The placement record needs its road geometry even where the lamp
      // itself falls across an otherwise empty cell boundary.
      while(panel<rows.length-1 && rows[panel][0]<s)panel++;
      const station=(rows[panel-1][0]+rows[panel][0])/2;
      const center=(rows[panel-1][1]+rows[panel][1])/2;
      sites.push({
        x:east?station:center, z:east?center:station,
        draw(g, garden, instances) {
          g.lamp(...lamp,east?0:-d,east?-d:0);
          garden.replay(seed,instances,() => {
            if (palm) garden.palm(tree,height);
            else garden.tree(tree,height);
            garden.bush(shrub,1.1,bloom);
          });
        },
      });
    }
  }
  // Original sequence cursors after the Donax-to-IB runs. Lengthening a
  // run for the new junction must not reshuffle any following streets.
  const afterSouthRun: Record<string,number> = {
    Thermal:681650871, "13th":1901807493, "11th":4274377924,
    Florida:3172176913, "12th":4129784085, Georgia:1405175759, "18th":1687119795,
  };
  for (const road of plan.roads) {
    schedule(road,false);
    if(road.name==="Saturn")sequence.reset(road.lanes===4?4064627826:2197409405);
    if(road.name==="13th" && road.rows[0][0]<14600)sequence.reset(1056705570);
    const next=afterSouthRun[road.name];
    if(next!==undefined && road.rows[road.rows.length-1][0]>15400)sequence.reset(next);
  }
  sequence.reset(781088612);
  for (const link of plan.links) {
    if(link.name==="Donax")sequence.reset(3618777586);
    if(link.name==="Imperial Beach / Coronado") {
      sequence.reset(19531);
      if(link.centerLane) {
        schedule(link,true,{stop:link.centerLane.start});
        // Preserve the first station, side and seed east of Saturn even
        // when IB's cross-street openings change the spacing to the west.
        sequence.reset(1523493254);
        schedule(link,true,{start:6586.948658988802,index:76});
        continue;
      }
    }
    schedule(link,true);
    if(link.name==="Donax")sequence.reset(454109831);
  }
  return sites;
}
