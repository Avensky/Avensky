export const kitSlots = ["spoiler", "frontBumper", "rearBumper", "exhaust"] as const;
export type KitSlot = typeof kitSlots[number];
export type KitStyle = "factory" | "sport" | "track";
// The original BRZ silhouette stays the default for existing players. Width
// is independent of the four transferable mounts and the wing speed bonus.
export const coupeBodies = { base: "Base 86", factory: "BRZ", wide: "Wide" } as const;
export type CoupeBody = keyof typeof coupeBodies;
export type BodyKit = Partial<Record<KitSlot, KitStyle>> & { coupeBody?: CoupeBody };

export const coastBuilds = {
  base: { coupeBody:"base", frontBumper:"factory", rearBumper:"factory", spoiler:"factory", exhaust:"factory" },
  wide: { coupeBody:"wide", frontBumper:"track", rearBumper:"track", spoiler:"track", exhaust:"sport" },
} as const satisfies Record<"base"|"wide", Required<BodyKit>>;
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
    coupeBody:"factory", spoiler:"factory", frontBumper:"factory", rearBumper:"factory", exhaust:"factory"
  };
  const width = value?.coupeBody;
  if ((model === undefined || model === "brz") && (width === "base" || width === "wide")) {
    result.coupeBody = width;
  }
  for (const slot of model === undefined ? kitSlots : availableSlots(model)) {
    const option = value?.[slot];
    if (option === "sport" || option === "track") result[slot] = option;
  }
  return result;
}
export function kitOverrides(style: BodyKit): BodyKit {
  const result: BodyKit = {};
  if (style.coupeBody === "base" || style.coupeBody === "wide") result.coupeBody = style.coupeBody;
  for (const slot of kitSlots) if (style[slot] && style[slot] !== "factory") result[slot] = style[slot];
  return result;
}
