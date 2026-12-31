import marina from "../../../../avenlab-server/src/assets/staging-marina-layout.json" with {type: "json"};
import craftProfiles from "../../../../avenlab-server/src/assets/staging-air-water-controls.json" with {type: "json"};
import type {LayoutObject, LayoutPart, V3} from "../document/layoutDocument.ts";

type BankHull = {
  name: string;
  piece: string;
  size: V3;
  draft: number;
  parts: LayoutPart[];
  modelYaw?: number;
};

const hulls = new Map((marina.collectionMoorings as unknown as BankHull[]).map(hull => [hull.piece, hull]));
const iolla = marina.mooredObjects.find(boat => boat.id === "marina-moored-sail-west")!;
const iollaProfile = craftProfiles.find(craft => craft.id === iolla.piece)!;
hulls.set(iolla.piece, {
  ...iolla, size: iolla.size as V3, parts: iolla.parts as LayoutPart[],
  draft: iollaProfile.draft, modelYaw: iollaProfile.modelYaw,
});

export const bankPiece = (hull: BankHull) => "stage-berth-bank-" + hull.piece.slice("stage-".length);
const bankHulls = new Map([...hulls.values()].map(hull => [bankPiece(hull), hull]));
export const bankHull = (piece: string) => hulls.get(piece)!;
export const boatBeam = (hull: BankHull) => hull.size[hull.modelYaw === 90 ? 2 : 0];
export const boatLength = (hull: BankHull) => hull.size[hull.modelYaw === 90 ? 0 : 2];

function fittedColliders(hull: BankHull): LayoutPart[] {
  const parts = hull.parts.filter(part => part.solid !== false);
  if (hull.modelYaw !== 90) return parts;
  return parts.map(({shape, position: [x,y,z], size: [w,h,d]}) => ({
    shape, position: [z,y,-x], size: [d,h,w],
  }));
}

const round = (value: number) => Number(value.toFixed(6));

// X runs along the bank and +Z faces the slip head. The saved parts are the
// same fitted hull, bow and cabin boxes used by the individual boat in physics.
export function bankCollision(hull: BankHull, width: number, centres: number[], scale: number): LayoutPart[] {
  const ratio = boatBeam(hull) * scale / width;
  const template = fittedColliders(hull);
  return centres.flatMap(x => template.map((part): LayoutPart => ({
    shape: part.shape,
    position: [round(x / width + ratio * part.position[0]), part.position[1], part.position[2]],
    size: [round(ratio * part.size[0]), part.size[1], part.size[2]],
  })));
}

// Reconstruct art only for complete catalog hulls. Hand-edited or unrecognized
// compounds keep their explicit geometry. The layout parser validates each part.
export function bankBoats(bank: LayoutObject): LayoutObject[] | undefined {
  const hull = bankHulls.get(bank.piece);
  if (!hull) return;
  const template = fittedColliders(hull);
  const count = bank.parts.length / template.length;
  if (!Number.isInteger(count) || count < 1 || count > 20) return;

  const angle = bank.yaw * Math.PI / 180;
  const boats: LayoutObject[] = [];
  for (let i = 0; i < count; i++) {
    const group = bank.parts.slice(i * template.length, (i + 1) * template.length);
    const ratio = group[0].size[0] / template[0].size[0];
    const centre = group[0].position[0] - ratio * template[0].position[0];
    if (ratio <= 0 || Math.abs(centre) + ratio / 2 > .50001) return;
    for (const [index, part] of group.entries()) {
      const ref = template[index];
      if (part.shape !== ref.shape || part.solid === false || part.rise ||
          Math.abs(part.size[0] - ref.size[0] * ratio) > .000002 ||
          Math.abs(part.position[0] - centre - ref.position[0] * ratio) > .000002 ||
          [1,2].some(axis => part.size[axis] !== ref.size[axis] || part.position[axis] !== ref.position[axis])) return;
    }
    const dx = centre * bank.size[0];
    const beam = bank.size[0] * ratio;
    boats.push({
      ...bank, id: "marina-moored-" + bank.id + "-boat-" + i, piece: hull.piece, name: hull.name,
      position: [bank.position[0] + dx * Math.cos(angle), bank.position[1], bank.position[2] - dx * Math.sin(angle)],
      yaw: bank.yaw + (hull.modelYaw ?? 0),
      size: hull.modelYaw === 90 ? [bank.size[2],bank.size[1],beam] : [beam,bank.size[1],bank.size[2]],
      parts: hull.parts,
    });
  }
  return boats;
}
