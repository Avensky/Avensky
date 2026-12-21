// Rig labels are independent of saved career names. Both male models use
// jules-okafor, so a career ID alone cannot identify the skeleton on screen.
export const hubAuditRigs = [
  { name: "Dorian", url: "/models/characters/male/rook/rook-dorian.v1.glb", bottom: "Rook_Pants" },
  { name: "Rook", url: "/models/characters/villagers/villager-male/villager-male.glb", bottom: "CLOTH_BOTTOM_TROUSERS" },
  { name: "Vesper", url: "/models/characters/villagers/villager-female/villager-female.portrait.glb", bottom: "CLOTH_BOTTOM_SKIRT" },
] as const;

export function selectAuditRigs(request = "Dorian") {
  if (request === "all") return hubAuditRigs;
  const rig = hubAuditRigs.find(entry => entry.name === request);
  if (!rig) throw new Error("Choose Dorian, Rook, Vesper or all for the locomotion audit.");
  return [rig];
}
