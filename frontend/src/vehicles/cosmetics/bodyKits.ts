export const kitSlots = ["spoiler", "frontBumper", "rearBumper", "exhaust"] as const;
export type KitSlot = typeof kitSlots[number];
export type KitStyle = "factory" | "sport" | "track";
export type BodyKit = Partial<Record<KitSlot, KitStyle>>;
export const kitLabels = {
  spoiler: ["Spoiler", "Ducktail", "High kick"],
  frontBumper: ["Front bumper", "Sport lip", "Track corners"],
  rearBumper: ["Rear bumper", "Sport apron", "Track corners"],
  exhaust: ["Exhaust tips", "Extended", "Slash cut"],
} as const;
export function availableSlots(model: string): readonly KitSlot[] {
  if (model === "brz" || model === "camaro") return kitSlots;
  if (model === "supra-1998") return ["frontBumper", "rearBumper"];
  return [];
}
export function normalizeBodyKit(value?: BodyKit | null, model?: string): Required<BodyKit> {
  const result: Required<BodyKit> = {
    spoiler:"factory", frontBumper:"factory", rearBumper:"factory", exhaust:"factory"
  };
  for (const slot of model === undefined ? kitSlots : availableSlots(model)) {
    const option = value?.[slot];
    if (option === "sport" || option === "track") result[slot] = option;
  }
  return result;
}
export function kitOverrides(style: BodyKit): BodyKit {
  const result: BodyKit = {};
  for (const slot of kitSlots) if (style[slot] && style[slot] !== "factory") result[slot] = style[slot];
  return result;
}
