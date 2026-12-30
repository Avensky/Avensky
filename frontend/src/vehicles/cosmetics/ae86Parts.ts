// Absence selects the original hero part. The order is shared by the
// garage and the canonical wire shape, regardless of the order of edits.
export const ae86Choices = {
  wing: ["pandem"],
  skirts: ["pandem"],
  fogs: ["mesa"],
  hood: ["mesa"],
  arches: ["pandem"],
} as const;

export type Ae86Slot = keyof typeof ae86Choices;
export const ae86Slots = Object.keys(ae86Choices) as Ae86Slot[];
export type Ae86Parts = { readonly [S in Ae86Slot]?: typeof ae86Choices[S][number] };

// Only allowlisted combinations can enter this small cache. Shared frozen
// values keep both shallow snapshot comparisons and garage undo stable.
const stock: Ae86Parts = Object.freeze({});
const selections = new Map<string, Ae86Parts>();

export function normalizeAe86Parts(value?: unknown, vehicle?: string): Ae86Parts {
  if ((vehicle !== undefined && vehicle !== "ae86") || !value || typeof value !== "object" ||
      Array.isArray(value) || value === stock) return stock;
  const parts = value as Record<string, unknown>;
  const entries = ae86Slots.flatMap(slot => {
    const donor = Object.hasOwn(parts, slot) && ae86Choices[slot].find(choice => choice === parts[slot]);
    return donor ? [[slot, donor] as const] : [];
  });
  if (!entries.length) return stock;
  const key = JSON.stringify(entries);
  const cached = selections.get(key);
  if (cached) return cached;
  const result: Ae86Parts = Object.freeze(Object.fromEntries(entries));
  selections.set(key, result);
  return result;
}
