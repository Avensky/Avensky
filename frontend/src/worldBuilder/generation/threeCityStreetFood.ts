import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument.ts";
import { placePiece } from "./waterfrontCivics.ts";

// On 4.3 m sidewalks the cart sits along one edge. The two civic courts
// have room for a pitch off the main path from street to entrance.
const pitches = [
  {id:"north-market-dogs", name:"North Market Hot Dogs", district:"North Market", block:"B1-4", walk:"city-paving-223", offset:[0,.78], yaw:0},
  {id:"west-shops-grill", name:"West Shops Lunch Cart", district:"West Shops", block:"B5-2", walk:"city-paving-362", offset:[.78,0], yaw:90},
  {id:"garden-grill", name:"Garden Promenade Grill", district:"South Gardens", block:"B4-6", walk:"city-paving-343", offset:[.78,35], yaw:90},
  {id:"library-square-lunch", name:"Library Square Lunch Cart", district:"West Ridge", block:"C2-B2", walk:"new-paving-522", offset:[9,14], yaw:90},
  {id:"works-plaza-dogs", name:"Works Plaza Hot Dogs", district:"Eastbank", block:"C3-C2", walk:"new-paving-583", offset:[-11,2], yaw:270},
] as const;

export function installThreeCityStreetFood(layout: WorldLayout): WorldLayout {
  const objects = [...layout.objects], groups = (layout.groups ?? []).map(g => ({...g,objectIds:[...g.objectIds]}));
  for (const pitch of pitches) {
    const id = "food-cart-" + pitch.id;
    if (objects.some(o => o.id===id)) continue;
    const walk = objects.find(o => o.id===pitch.walk), block = groups.find(g => g.id===pitch.block);
    if (!walk || !block) throw Error("Missing sidewalk or block for " + pitch.name);
    const [x,y,z] = walk.position;
    const position: V3 = [x+pitch.offset[0], y+walk.size[1], z+pitch.offset[1]];
    const cart = placePiece(id, "harbor-cart", position, pitch.yaw);
    cart.name = pitch.name;
    objects.push(cart);
    block.objectIds.push(cart.id);
  }
  return {...layout, objects, groups};
}

export function threeCityStreetFood(objects: readonly LayoutObject[]) {
  const byId = new Map(objects.map(o => [o.id,o]));
  return pitches.flatMap(p => {
    const cart = byId.get("food-cart-"+p.id);
    if (cart?.piece!=="harbor-cart") return [];
    return [{id:cart.id, name:cart.name, position:cart.position, district:p.district, block:p.block,
      buildingUse:"Street food", parkingRequirement:"Walk-up customers, vendor loading from a legal street bay"}];
  });
}
