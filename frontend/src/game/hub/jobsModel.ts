import offers from "../../../../avenlab-server/src/assets/marina-hauling-contracts.json" with { type: "json" };

export type JobField = "hauling" | "freight" | "rideshare";
export type JobsTab = JobField | "career" | "daily";
export type HaulBay = "main" | "bulk";
export type HaulOrder = {
  id: string;
  offer: string;
  bay: HaulBay;
  rate: number;
  target_liters: number;
  liters: number;
  sequence: number;
};
export type HaulCareer = {
  completed: number;
  delivered_liters: number;
  active: HaulOrder | null;
  last_receipt: {
    order: string;
    offer: string;
    sequence: number;
    liters: number;
    avb: number;
    complete: boolean;
  } | null;
};

export const haulingOffers = offers;
export const bayLabel = (bay: HaulBay) => bay === "bulk" ? "Bay B" : "Bay A";
export const liters = (value: number) => `${value.toLocaleString()} L`;

export const jobFields = {
  hauling: { label: "Hauling", ranks: haulingOffers.map(offer => ({ name: offer.rank, required: offer.required })) },
  freight: { label: "Freight", ranks: [
    { name: "Dispatch Trainee", required: 0 }, { name: "Route Driver", required: 3 }, { name: "Logistics Lead", required: 10 },
  ] },
  rideshare: { label: "Ride Share", ranks: [
    { name: "New Driver", required: 0 }, { name: "Local Driver", required: 3 }, { name: "Preferred Driver", required: 10 },
  ] },
};

export function jobRank(field: JobField, completed: number) {
  const ranks = jobFields[field].ranks;
  const next = ranks.findIndex(rank => rank.required > completed);
  return next === -1
    ? { current: ranks[ranks.length - 1], next: undefined }
    : { current: ranks[Math.max(0, next - 1)], next: ranks[next] };
}
