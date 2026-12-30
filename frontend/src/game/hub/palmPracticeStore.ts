import { create } from "zustand";
import { useMotionView } from "../../store/session/networkViews";
import type { practiceRole, practiceRun, RunDirection } from "./palmPracticeRun";

type Practice = {
  role: NonNullable<ReturnType<typeof practiceRole>>;
  info: ReturnType<ReturnType<typeof practiceRun>> | null;
  choose: (direction: RunDirection | null) => void;
};
export const usePractice = create<{ current: Practice | null }>(() => ({ current: null }));

export function usePracticePassengers(driver: string) {
  const local = useMotionView(s => s.connected && s.playerId === driver);
  return usePractice(s => local ? s.current?.info?.passengers ?? 0 : 0);
}
