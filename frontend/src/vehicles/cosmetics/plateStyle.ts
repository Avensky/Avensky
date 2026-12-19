export type PlateStyle = { plateText?: string; plateColor?: string; plateInk?: string };
export const STOCK_PLATE = { plateText: "", plateColor: "#f5f3e9", plateInk: "#163660" } as const;
export const PLATE_LIMIT = 8;

// A trailing space is useful while typing a second group of letters.
// Only trim the right edge when drawing or serializing the finished plate.
export function editPlateText(value: string) {
  return value.replace(/[^a-zA-Z0-9 -]/g, "").trimStart().toUpperCase().slice(0, PLATE_LIMIT);
}

export function normalizePlate(style?: PlateStyle | null): Required<PlateStyle> {
  const hex = (value: unknown, fallback: string) =>
    typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
  const text = style?.plateText;
  return {
    plateText: typeof text === "string" && text.length <= PLATE_LIMIT && /^[A-Z0-9 -]*$/.test(text) ? text.trim() : "",
    plateColor: hex(style?.plateColor, STOCK_PLATE.plateColor),
    plateInk: hex(style?.plateInk, STOCK_PLATE.plateInk),
  };
}

export function plateOverrides(style: PlateStyle): PlateStyle {
  const { plateText, plateColor, plateInk } = normalizePlate(style);
  return {
    ...(plateText ? { plateText } : {}),
    ...(plateColor !== STOCK_PLATE.plateColor ? { plateColor } : {}),
    ...(plateInk !== STOCK_PLATE.plateInk ? { plateInk } : {}),
  };
}
