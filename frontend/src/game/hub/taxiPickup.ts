type Point = [number, number, number];
export type TaxiPickup = {
  stage: "waiting" | "ready" | "riding";
  cab: Point;
  yaw: number;
};

export function decodeTaxiPickup(value: unknown): TaxiPickup | undefined {
  if (!value || typeof value !== "object") return;
  const { stage, cab, yaw } = value as Partial<TaxiPickup>;
  if ((stage !== "waiting" && stage !== "ready" && stage !== "riding") ||
      !Array.isArray(cab) || cab.length !== 3 || !cab.every(Number.isFinite) ||
      typeof yaw !== "number" || !Number.isFinite(yaw)) return;
  return { stage, cab: [cab[0], cab[1], cab[2]], yaw };
}
