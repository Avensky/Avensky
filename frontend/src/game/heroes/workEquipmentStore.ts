import { create } from "zustand";

export { supportsWorkEquipment } from "../../vehicles/tools/workVehicles";

type Command = {
  id: string;
  label: string;
  stops: readonly {name: string; at: number}[];
  move: (target: number, reduced: boolean) => void;
};

export const useWorkEquipment = create<{ command?: Command }>(() => ({}));
