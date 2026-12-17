import type { LayoutObject, LayoutPart, V3 } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import type { Site } from "./miniSanDiegoDestinations.ts";

// Mirrored upper wings, shaded lower glazing and a low garden wall keep the homes
// recognisable from both directions. Heights are in metres across all three plans.
export const coastalHomes = [
  { name: "Cypress Court", width: 24, depth: 15, upper: -1, wall: "#e5dcca", screen: "#986e50" },
  { name: "Sandstone Terrace", width: 29, depth: 17, upper: 1, wall: "#c9b69c", screen: "#765943" },
  { name: "Pacific Gallery", width: 26, depth: 14, upper: -1, wall: "#e5e5dd", screen: "#95745b" },
] as const;

export function hillsideHome(plan: typeof coastalHomes[number], id: string, lot: Site) {
  const height = 7.4;
  const home = colliderBox(id, "hillside-villa", [lot.x, lot.y, lot.z], [lot.w, height, lot.d], plan.wall, lot.yaw);
  home.name = plan.name;
  home.parts = [];
  const glass = "#44616a", frame = "#424741", stone = "#ac9d85";
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, solid = false) {
    // Horizontal proportions use the lot footprint. Vertical coordinates stay
    // in metres so the window heads and terrace rails are human-scaled.
    const normalized = (a: number, b: number, c: number): V3 => [a, b / height, c];
    home.parts.push({shape: "box", position: normalized(x, y, z), size: normalized(w, h, d), color, solid});
  }
  box(0, .16, 0, 1, .32, 1, stone, true);
  box(0, 1.91, -.04, .90, 3.18, .70, plan.wall, true);
  box(0, 3.66, -.01, .98, .32, .84, plan.wall, true);
  const wing = plan.upper * .15;
  box(wing, 5.30, -.09, .55, 2.96, .53, plan.wall, true);
  box(wing, 6.92, -.08, .61, .28, .61, plan.wall, true);
  for (const side of [-1, 1]) {
    const face = -.04 + side * .353;
    box(-wing, 1.92, face, .48, 2.75, .012, glass);
    for (const offset of [-.16, 0, .16]) box(-wing + offset, 1.92, face + side * .007, .005, 2.78, .005, frame);
    box(wing, 5.26, -.09 + side * .268, .47, 2.57, .01, glass);
    for (const offset of [-.1, .1]) box(wing + offset, 5.26, -.09 + side * .274, .005, 2.58, .007, frame);
  }
  // Timber entrance screen, a cantilevered balcony and open-sided terrace.
  box(wing, 1.75, .317, .16, 2.86, .016, plan.screen);
  for (const offset of [-.055, 0, .055]) box(wing + offset, 1.8, .331, .008, 2.75, .021, stone);
  box(0, 4.75, .383, .87, .10, .013, frame);
  for (const x of [-.425, -.15, .15, .425]) box(x, 4.28, .383, .005, .94, .009, frame);
  box(-plan.upper * .46, .68, .38, .024, .72, .19, plan.wall, true);
  return home;
}

// Render-only joinery and glazing use the same instanced facade batches as the
// rest of the street. The saved core contains the collision walls and terraces.
export function hillsideDetails(home: LayoutObject, base: LayoutPart[]) {
  const upperFloor = base[3];
  if (!upperFloor || upperFloor.shape !== "box" || upperFloor.solid === false) return base;
  const wing = upperFloor.position[0];
  const parts = base.slice(), h = home.size[1], wall = home.color;
  const timber = "#976c49", glass = "#44616a", metal = "#51554f";
  function box(x: number, y: number, z: number, w: number, height: number, d: number, color: string) {
    parts.push({shape:"box", position:[x,y/h,z], size:[w,height/h,d], color, solid:false});
  }
  // Wrap glazing round the corners. Stop the upper openings short of the
  // projecting roof and give the privacy wall a tall, timber-shaded stair light.
  for (const side of [-1,1]) {
    box(side*.452, 1.93, -.12, .009, 2.70, .44, glass);
    for (const z of [-.29,-.12,.05]) box(side*.46, 1.93, z, .012, 2.75, .008, metal);
    box(wing+side*.278, 5.26, -.11, .008, 2.5, .42, glass);
    for (const z of [-.26,-.10,.06]) box(wing+side*.283, 5.26, z, .01, 2.57, .009, metal);
    for (let i=0;i<8;i++) box(side*.457, 1.94, .115+i*.022, .013, 2.86, .009, timber);
    box(side*.457, .52, -.12, .024, .10, .47, wall);
    box(wing+side*.282, 3.92, -.11, .018, .09, .44, wall);
  }
  // Thin shade blades reveal warm soffits from the road. A chimney and
  // clerestory break the roof silhouette on the free end of the upper floor.
  box(wing, 6.76, -.08, .596, .075, .592, timber);
  box(-wing*.7, 3.48, -.00, .68, .07, .81, timber);
  box(wing*.6, 7.23, -.24, .072, .78, .105, "#b4a78f");
  box(wing*.6, 7.67, -.24, .080, .095, .115, metal);
  const deckEnd = wing < 0 ? .34 : -.34;
  for (const z of [-.22,.09]) box(deckEnd, 4.84, z, .008, 2.0, .012, metal);
  for (let i=0;i<9;i++) box(deckEnd, 5.86, -.23+i*.043, .235, .10, .011, timber);
  box(deckEnd, 5.78, -.235, .244, .12, .013, metal);
  box(deckEnd, 5.78, .123, .244, .12, .013, metal);
  if (home.color === coastalHomes[1].wall) {
    // Two shallow clay roof planes meet at the ridge of the sandstone house.
    for (const side of [-1,1]) {
      box(wing+side*.148, 7.72, -.08, .296, .22, .63, "#a4634b");
      parts[parts.length-1].rise = -side*1.32 / h;
    }
  } else if (home.color === coastalHomes[2].wall) {
    box(wing, 7.38, -.17, .41, .65, .27, glass);
    box(wing, 7.78, -.17, .46, .16, .31, wall);
  }
  return parts;
}
