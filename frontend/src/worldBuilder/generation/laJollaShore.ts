import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { geo } from "./miniSanDiegoProjection.ts";

/** Published shoreline reference points, projected into the compressed world. */
export const laJollaCove = geo(-117.2714, 32.8506);
export const kelloggPark = geo(-117 - 15.424/60, 32 + 51.417/60);

const taper = (distance: number, width: number) => {
  const t = Math.min(1, Math.max(0, distance / width));
  return t*t*(3-2*t);
};

/** The regional survey averages the pocket beach out to sea. This local,
 * drive-world interpretation restores its north-facing sand and flanking ledges.
 * The perimeter runs just below the installed shelf to meet it without a lip. */
export function coveTerrain(land: LayoutObject[]) {
  const heightAt = landSurvey(land);
  const columns = [-39,-27,-18,-9,0,10,19,28,39];
  const depths = [-21,-11,-3,5,16,28,44];
  const rows = depths.map(z => columns.map((x): V3 => {
    const wx = laJollaCove.x+x, wz = laJollaCove.z+z, shelf = heightAt(wx,wz) ?? -3;
    const border = taper(39-Math.abs(x),11) * taper(z+21,10) * taper(44-z,14);
    const waterline = -9 + 15*Math.exp(-(x*x)/240) + 1.4*Math.sin(x*.14);
    const dry = z-waterline;
    const sand = Math.min(2.4,dry*.16);
    const ledge = taper(Math.abs(x)-8,12) * taper(dry+4,8);
    const headland = 3.4 + .75*Math.sin(x*.34+z*.08) + .5*Math.cos(z*.27);
    const back = 2.5*taper(z-14,11);
    return [wx, shelf-.045+border*Math.max(0,sand + ledge*headland + back - shelf), wz];
  }));
  return terrainPatch("sd-land-la-jolla-cove","La Jolla Cove sandstone and pocket beach",rows,"#c7ac85","terrain-grid","sand");
}

/** A small original lookout beside the beach at Kellogg Park. Set its feet
 * against the actual graded sand, and keep the watch room above the public path. */
export function shoresLookout(land: LayoutObject[]) {
  const sample=landSurvey(land);
  const x=kelloggPark.x+13, z=kelloggPark.z-13;
  const floor=sample.footprint(x,z,4.4,4.2,0);
  const tower=colliderBox("sd-shores-lifeguard","beach-lifeguard-lookout",[x,floor?.low ?? 0,z],[4.4,4.8,4.2],"#e7e6d8");
  tower.name="La Jolla Shores lifeguard lookout";
  tower.parts=[];
  const box=(px:number,y:number,pz:number,w:number,h:number,d:number,color:string,solid=true) =>
    tower.parts.push({shape:"box",position:[px,y/4.8,pz],size:[w,h/4.8,d],color,solid});
  for (const px of [-.36,.36]) for (const pz of [-.32,.32]) box(px,.97,pz,.045,1.98,.045,"#919087");
  box(0,2.02,0,1,.2,1,"#bed0cd");
  box(.08,2.61,0,.77,1.05,.83,"#f0ebd9");
  box(.08,3.56,0,.765,.85,.825,"#4d8184");
  box(.06,4.07,0,1.02,.19,1.05,"#d5deda");
  for (const pz of [-.39,.0,.39]) box(-.31,3.59,pz,.022,.9,.024,"#eee7cf",false);
  box(-.47,2.64,0,.02,.06,.97,"#556966",false);
  for (const pz of [-.46,.46]) box(-.47,2.38,pz,.017,.53,.017,"#556966",false);
  return tower;
}
