import { create } from "zustand";

const equipped = new Set([
  "stage-medium-truck", "stage-heavy-truck-01", "review-sprinter-2006",
  "stage-heavy-truck-03", "stage-garbage-truck",
]);
export const supportsWorkEquipment = (id: string) => equipped.has(id);

type Command = {
  id: string;
  label: string;
  stops: readonly {name: string; at: number}[];
  move: (target: number, reduced: boolean) => void;
};

export const useWorkEquipment = create<{ command?: Command }>(() => ({}));
