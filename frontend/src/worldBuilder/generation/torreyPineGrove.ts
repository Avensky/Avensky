import type { LayoutObject } from "../document/layoutDocument.ts";
import { torreyBluffPine, torreyPine } from "../props/torreyPines.ts";
import { catalogPiece, clearance, type Site } from "./miniSanDiegoDestinations.ts";
import { nearestSanDiegoRoad, type SanDiegoRoadPath } from "./miniSanDiegoRoads.ts";

type Ground = (x: number, z: number) => number | undefined;

// Reuse the road generator's accepted planting slots. Open two stretches toward the Pacific
// and reuse those trees beside the westbound gliderport approach, clear of its final overlook.
export function fitTorreyGrove(planting: LayoutObject[], paths: SanDiegoRoadPath[], reserved: Site[], ground: Ground) {
  const main = paths.find(path => path.id === "sd-torrey");
  const spur = paths.find(path => path.id === "sd-torrey-scenic");
  if (!main || !spur) return;
  const pockets: {x:number;z:number}[] = [];
  const fractions = [.23,.32,.51,.70,.76];
  const length = spur.points.slice(1).reduce((n, p, i) => n + Math.hypot(p[0]-spur.points[i][0], p[2]-spur.points[i][2]), 0);
  let along = 0;
  for (let i = 1; i < spur.points.length; i++) {
    const a = spur.points[i-1], b = spur.points[i], dx = b[0]-a[0], dz = b[2]-a[2];
    const span = Math.hypot(dx,dz);
    for (const [j,fraction] of fractions.entries()) {
      const t = (fraction*length-along)/span;
      if (t < 0 || t >= 1) continue;
      for (const side of j%2 ? [-1,1] : [1,-1]) {
        const offset = side*(12.4+j%3*2.4);
        pockets.push({x:a[0]+t*dx+offset*dz/span, z:a[2]+t*dz-offset*dx/span});
      }
    }
    along += span;
  }
  const abandoned: LayoutObject[] = [], planted: LayoutObject[] = [];
  let sequence = 0;
  for (const tree of planting) {
    const [ox,,oz] = tree.position;
    if (oz > -2148 || oz < -2437 || !tree.id.startsWith("scene-sd-tree-")) continue;
    const avenue = nearestSanDiegoRoad([main],ox,oz);
    if (avenue.distance > 28) continue;
    const westernGap = ox < avenue.point[0] && ((oz < -2195 && oz > -2292) || (oz < -2338 && oz > -2433));
    const piece = westernGap || sequence%3===0 ? torreyBluffPine : torreyPine;
    const replacement = catalogPiece(tree.id, piece, [ox,0,oz], (sequence*23)%37-18, .75+(sequence%5)*.075);
    sequence++;
    const r = Math.max(replacement.size[0],replacement.size[2])*.62;
    const pad = Math.max(0,avenue.width/2 + r + .8 - avenue.distance);
    const verge = {x:ox+(ox-avenue.point[0])/Math.max(.01,avenue.distance)*pad,
      z:oz+(oz-avenue.point[2])/Math.max(.01,avenue.distance)*pad};
    const sites = westernGap ? pockets : [verge];
    const site = sites.find(({x,z}) => {
      const road = nearestSanDiegoRoad(paths,x,z), y = ground(x,z);
      return y !== undefined && y >= 1 && road.distance >= road.width/2+r+.45 &&
        reserved.every(lot => clearance(lot,x,z) >= r) &&
        planted.every(other => Math.hypot(other.position[0]-x,other.position[2]-z) >= 8.5);
    });
    if (!site) {
      // An ocean-side slot remains a window even if an edited layout leaves no safe grove pocket.
      if (westernGap) abandoned.push(tree);
      continue;
    }
    if (westernGap) pockets.splice(pockets.indexOf(site),1);
    replacement.position = [site.x,0,site.z]; // The normal planting pass seats all roots in the finished terrain.
    Object.assign(tree,replacement);
    planted.push(tree);
  }
  for (const unused of abandoned) planting.splice(planting.indexOf(unused),1);
}
