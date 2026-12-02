import type { LayoutObject, V3, WorldLayout } from "../document/layoutDocument.ts";

/** Author the first public job with ordinary editable placements. The runtime
 * resolves these two IDs from the admitted map; it never keeps another copy of
 * their coordinates. Their paint is permanent, but Inez and the finite shipment
 * are live actors rendered from server state, not static map props. */
export function outfitFirstDelivery(layout: WorldLayout) {
  const workshop = layout.objects.find(o => o.id === "harbor-219" && o.piece === "repair-shop");
  if (!workshop)
    throw Error("The first delivery needs the west-bank repair workshop");
  workshop.name = "Inez's Parts Workshop";

  const add = (id: string, name: string, position: V3, size: V3, color: string,
    solid = true, piece = "block", yaw = 0): LayoutObject => {
    const object: LayoutObject = { id, name, piece, position, size, color, solid, yaw, locked: false,
      parts: [{ shape: "box", position: [0, .5, 0], size: [1, 1, 1] }] };
    layout.objects.push(object);
    return object;
  };

  // The existing workshop opens toward +Z. A short public forecourt meets the
  // avenue at grade, north of the causeway. Customers park clear of the circuit,
  // arrivals and service lane; the counter has a separate walking strip.
  add("gate-inez-forecourt", "Inez customer forecourt", [-80, 0, -128], [52, .08, 8], "#465359", true, "coastal-road");
  // A small turnaround occupies the existing alley between the dockside blocks.
  // Directed lanes can return to the avenue after a customer stops at the desk.
  add("gate-inez-turn-west", "Customer turnaround west", [-104, 0, -122], [6, .08, 12], "#465359", true, "coastal-road");
  add("gate-inez-turn-north", "Customer turnaround north", [-100, 0, -116], [8, .08, 6], "#465359", true, "coastal-road");
  add("gate-inez-turn-east", "Customer turnaround east", [-96, 0, -122], [6, .08, 12], "#465359", true, "coastal-road");
  add("gate-inez-walkway", "Inez counter walking strip", [-95, 0, -134], [18, .08, 4], "#8c938b");
  add("gate-inez-counter", "Inez parts counter", [-95, .08, -132.5], [2.4, .82, .75], "#467f83");
  add("gate-inez-counter-top", "Parts counter worktop", [-95, .90, -132.5], [2.6, .12, .9], "#cfb185");
  add("gate-inez-parts-shelf", "Workshop stock shelf", [-102, .08, -134.7], [2.4, 1.8, .6], "#616666");
  add("gate-inez-parts-stock", "Workshop boxed stock", [-102, 1.88, -134.7], [2.1, .55, .55], "#b99d78", false);
  add("gate-inez-sign-post", "Workshop approach signpost", [-65.5, .08, -136], [.16, 2.8, .16], "#5f6666");
  add("gate-inez-sign", "Inez Parts approach board", [-65.5, 1.75, -136], [2.4, .8, .12], "#467f83", false);
  for (const [i, x] of [-96, -90].entries()) {
    add("gate-inez-parking-" + i, "Customer parking edge", [x, .09, -126], [.12, .02, 3.4], "#ded1ad", false);
  }
  add("quest-inez", "Inez · delivery desk anchor", [-95, .08, -134], [1.2, .02, 1.2], "#83b7ac", false);

  // A waterside loading shoulder rejoins the same avenue. No bridge, temporary
  // closure or private room lies between collection and delivery. Keep the
  // railing and a clear pedestrian margin; do not bake a permanent crate here.
  add("gate-inez-loading", "Quay shipment loading shoulder", [-47, 0, -154], [14, .08, 10], "#56646a", true, "coastal-road");
  add("gate-inez-loading-loop", "Quay loading return lane", [-40, 0, -162], [6, .08, 16], "#56646a", true, "coastal-road");
  add("gate-inez-loading-entry", "Quay loading approach", [-47, 0, -170], [14, .08, 8], "#56646a", true, "coastal-road");
  add("gate-inez-loading-pad", "Quay pedestrian collection pad", [-37, 0, -161], [4, .08, 14], "#89918b");
  add("gate-inez-loading-edge", "Loading bay paint", [-39, .09, -158.5], [7.5, .02, .12], "#d0ac68", false);
  add("gate-inez-loading-post", "Quay collection signpost", [-36, .08, -158], [.16, 2.4, .16], "#5f6666");
  add("gate-inez-loading-sign", "Quay parts collection board", [-36, 1.65, -158], [1.4, .65, .12], "#c39455", false);
  add("quest-inez-shipment", "Inez · finite shipment anchor", [-36.5, .08, -161], [1.5, .02, 1.5], "#d0ac68", false, "block", -90);
}
