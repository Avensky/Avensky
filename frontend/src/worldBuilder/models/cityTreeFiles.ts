const birchRig = { name: "District-Tree-Animated.glb", hash: "45c5bd8e1978fa8e6083dbf171d1b6cea12261b978ae201fd5a989ea87b50874" };
const birchRest = { name: "District-Tree.glb", hash: "92bd80efeb7f88f2c3a8c882a723467cab0988ca1917cd5fedf9289aa62da54d" };
const birchCompact = { name: "District-Tree-Compact.glb", hash: "9e2004b7952ca39083d50d8ded73d2e130e7836f1dc1d0dc17bd2a48c5c2a3ef" };
export const neighborhoodShade = { name: "Neighborhood-Shade-Tree.glb", hash: "cfd745a7d731129837d0028910182e20bb6de75b659d85cb42075fa3ef4429f1" };
export const cityTreeFiles = [birchRig, birchRest, birchCompact, neighborhoodShade];
export type CityTreeFile = typeof birchRig;
export type TreeLevel = "close" | "middle" | "coarse";

export function installedTreeChoices(piece: string, level: TreeLevel, installed: ReadonlySet<string>) {
  const birch = /^stage-tree-birch-/.test(piece);
  const shade = /^stage-tree-(?:beech|maple|oak|sycamore)(?:-|$)/.test(piece);
  const choices = birch ? (level === "close" ? [birchRig, birchRest, birchCompact] :
    level === "middle" ? [birchRest, birchCompact] : [birchCompact, birchRest]) : shade ? [neighborhoodShade] : [];
  return choices.filter(file => installed.has(file.hash));
}


// The full canopy is 15,441 triangles. A distant stand can request its captured
// silhouette, never the original shade GLB or the close birch armature.
export function installedTreeSources(piece: string, level: TreeLevel, installed: ReadonlySet<string>) {
  return installedTreeChoices(piece, level, installed).map(file => ({
    file, card: file === neighborhoodShade && level === "coarse",
  }));
}
