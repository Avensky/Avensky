import { Box3, Frustum, Plane, Vector3 } from "three";
import { partTransform, type LayoutObject, type LayoutPart } from "../../worldBuilder/document/layoutDocument.ts";

export type StreetInstance = {item: LayoutObject; part: LayoutPart};

// The wet material is instanced across the city. Select a single nearby, visible
// carriageway plane so distant hills and other levels of a bridge never acquire its image.
export function reflectionDecks(items: StreetInstance[]) {
  return items.filter(({part}) => part.solid !== false && part.shape === "box").map(({item, part}) => {
    const {position: [x, y, z], size: [w, h, d], yaw} = partTransform(item, part);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const rise = (part.rise ?? 0) * item.size[1];
    const center = new Vector3(x, y + h / 2, z);
    const normal = new Vector3(-c * rise / w, 1, s * rise / w).normalize();
    const half = new Vector3((Math.abs(c)*w + Math.abs(s)*d)/2, Math.abs(rise)/2+.05,
      (Math.abs(s)*w + Math.abs(c)*d)/2);
    return {id: item.id, center, c, s, w, d, plane: new Plane().setFromNormalAndCoplanarPoint(normal, center),
      box: new Box3(center.clone().sub(half), center.clone().add(half))};
  });
}
export function visibleWetDeck(decks: ReturnType<typeof reflectionDecks>, eye: Vector3, frustum: Frustum, hiddenIds?: ReadonlySet<string>) {
  let nearest: typeof decks[number] | undefined;
  let best = 32 * 32;
  for (const deck of decks) {
    if (hiddenIds?.has(deck.id)) continue;
    const dx=eye.x-deck.center.x, dz=eye.z-deck.center.z;
    const u=Math.max(0, Math.abs(dx*deck.c-dz*deck.s)-deck.w/2);
    const v=Math.max(0, Math.abs(dx*deck.s+dz*deck.c)-deck.d/2);
    const height=deck.plane.distanceToPoint(eye);
    const distance=u*u+v*v+height*height;
    if (distance >= best || height < .1 || height > 16 || !frustum.intersectsBox(deck.box)) continue;
    nearest=deck;
    best=distance;
  }
  return nearest;
}
