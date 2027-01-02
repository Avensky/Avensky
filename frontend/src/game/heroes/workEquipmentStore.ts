import type { AerialRoadTest } from "../../vehicles/tools/municipalEquipment";
import { create } from "zustand";

export { supportsWorkEquipment } from "../../vehicles/tools/workVehicles";

type Command = {
  id: string;
  label: string;
  stops: readonly {name: string; at: number}[];
  lights?: (enabled: boolean, reduced: boolean) => void;
  road?: (test: AerialRoadTest, reduced: boolean) => void;
  move: (target: number, reduced: boolean) => void;
};

export const useWorkEquipment = create<{ command?: Command; target: number; lit: boolean; steady: boolean }>(() => ({target:0, lit:false, steady:false}));
