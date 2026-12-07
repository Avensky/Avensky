import type { LayoutObject } from "../document/layoutDocument.ts";
import { torreyBluffPine, torreyPine } from "../props/torreyPines.ts";
import { catalogPiece, clearance, type Site } from "./miniSanDiegoDestinations.ts";
import { nearestSanDiegoRoad, type SanDiegoRoadPath } from "./miniSanDiegoRoads.ts";

type Ground = (x: number, z: number) => number | undefined;

// Reuse the road generator's accepted planting slots. Open two stretches toward the
// Pacific and use the freed trees on the upper bank of the road to the gliderport.
export function fitTorreyGrove(planting: LayoutObject[], paths: SanDiegoRoadPath[], reserved: Site[], ground: Ground) {
  const main = paths.find(path => path.id === "sd-torrey");
  const spur = paths.find(path => path.id === "sd-torrey-scenic");
  if (!main || !spur) return;
  const fractions = [.19,.36,.58,.88];
  const length = spur.points.slice(1).reduce((n, p, i) => n + Math.hypot(p[0]-spur.points[i][0], p[2]-spur.points[i][2]), 0);
  const pockets: { x:number; z:number; station:number }[] = [];
  let along = 0;
  for (let i = 1; i < spur.points.length; i++) {
    const a = spur.points[i-1], b = spur.points[i], dx = b[0]-a[0], dz = b[2]-a[2];
    const span = Math.hypot(dx,dz);
    for (const [j,fraction] of fractions.entries()) {
      const t = (fraction*length-along)/span;
      if (t < 0 || t >= 1) continue;
      for (const side of j%2 ? [1,-1] : [-1,1]) {
        const offset = side*(spur.width/2+3.05+j%2*.35);
        pockets.push({x:a[0]+t*dx+offset*dz/span, z:a[2]+t*dz-offset*dx/span, station:j});
      }
    }
    along += span;
  }
  const abandoned: LayoutObject[] = [], planted: LayoutObject[] = [];
  const occupied = new Set<number>();
  let sequence = 0;
  for (const tree of planting) {
    const [ox,,oz] = tree.position;
    if (oz > -2148 || oz < -2437 || !tree.id.startsWith("scene-sd-tree-")) continue;
    const avenue = nearestSanDiegoRoad([main],ox,oz);
    if (avenue.distance > 28) continue;
    const westernGap = ox < avenue.point[0] && ((oz < -2195 && oz > -2292) || (oz < -2338 && oz > -2433));
    const crest = oz < -2292 && oz > -2310;
    const piece = westernGap || (!crest && sequence%3===0) ? torreyBluffPine : torreyPine;
    const scale = westernGap ? 1.06+(sequence%3)*.07 : crest ? 1.3 : .84+(sequence%5)*.07;
    const replacement = catalogPiece(tree.id,piece,[ox,0,oz],(sequence*23)%37-18,scale);
    // Roots sit beside the sloped deck. Mature upright leaders and their high lateral
    // branches clear the traffic envelope even where a crown reaches over the shoulder.
    replacement.size[1] *= westernGap ? 1.78 : crest ? 1.45 : 1.26;
    sequence++;
    const r = Math.max(replacement.size[0],replacement.size[2])*.62;
    const shoulder = crest ? avenue.width/2+3.1+sequence%3*.3 : Math.max(avenue.distance,avenue.width/2+r+.8);
    const verge = { x:avenue.point[0]+(ox-avenue.point[0])/Math.max(.01,avenue.distance)*shoulder,
      z:avenue.point[2]+(oz-avenue.point[2])/Math.max(.01,avenue.distance)*shoulder, station:-1 };
    const sites = westernGap ? pockets : [verge];
    const site = sites.find(({x,z,station}) => {
      const road = nearestSanDiegoRoad(paths,x,z), y = ground(x,z);
      return !occupied.has(station) && y !== undefined && y >= 1 && road.distance >= road.width/2+2.7 &&
        reserved.every(lot => clearance(lot,x,z) >= r) &&
        planted.every(other => Math.hypot(other.position[0]-x,other.position[2]-z) >= 8.5);
    });
    if (!site) {
      if (westernGap) abandoned.push(tree);
      continue;
    }
    if (westernGap) occupied.add(site.station);
    replacement.position = [site.x,0,site.z];
    Object.assign(tree,replacement);
    planted.push(tree);
  }
  for (const unused of abandoned) planting.splice(planting.indexOf(unused),1);
}
