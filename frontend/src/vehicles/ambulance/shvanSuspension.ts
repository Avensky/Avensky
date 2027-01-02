import { bindPackedSuspension, type SuspensionHub } from "../tools/packedSuspension.ts";
import type { Object3D } from "three";

// Both front control arms, rear leaf springs and all four backing plates
// share one draw. The hinges and collars are measured in chassis space.
export function bindShvanSuspension(root: Object3D, hubs: readonly SuspensionHub[]) {
  return bindPackedSuspension(root, hubs, {
    name: "Suspension", vertices: 2317,
    axles: [[.829, .35, 1.835791], [.829, .35, -1.299444]],
    arm: [.20, .42], link: [1.58, .13], collar: [.44, .18],
    leaf: { seat: .62, centerZ: -1.30, aft: [-1.90, .48], forward: [-.837, .34] },
    margin: .22,
  });
}
