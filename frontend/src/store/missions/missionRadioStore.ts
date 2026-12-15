import { create } from "zustand";
/** A gameplay adapter publishes these only after confirmed mission events.
 * This presentation store never decides success or scoring. */
export type MissionRadioNotice = {
  id: string;
  title: string;
  message: string;
  kind: "briefing" | "complete" | "update";
  raceResult?: "win" | "podium" | "finish" | "dnf";
  source?: "ctf" | "quest" | "uri" | "dispatch" | "storm";
};
export const useMissionRadioStore = create<{
  current: MissionRadioNotice | null;
  history: MissionRadioNotice[];
  publish: (notice: MissionRadioNotice) => void;
  dismissCurrent: (id?: string) => void;
  clear: () => void;
  clearSource: (source: NonNullable<MissionRadioNotice["source"]>) => void;
}>((set) => ({
  current: null,
  history: [],
  publish: (notice) => {
    if (
      !notice.id.trim() ||
      !notice.title.trim() ||
      !notice.message.trim() ||
      !["briefing", "complete", "update"].includes(notice.kind)
    )
      return;
    const clean = {
      id: notice.id.slice(0, 96),
      title: notice.title.slice(0, 100),
      message: notice.message.slice(0, 240),
      kind: notice.kind,
      ...(notice.kind === "complete" && notice.raceResult && ["win", "podium", "finish", "dnf"].includes(notice.raceResult)
        ? { raceResult: notice.raceResult } : {}),
      ...(notice.source ? { source: notice.source } : {}),
    };
    set((state) =>
      state.history.some((item) => item.id === clean.id)
        ? state
        : { current: clean.source === "storm" && state.current && state.current.source !== "storm"
            ? state.current : clean, history: [clean, ...state.history].slice(0, 12) },
    );
  },
  // Acknowledging a popup is presentation only. Keeping its event in history
  // also prevents a duplicate confirmed snapshot from reopening the notice.
  dismissCurrent: (id) => set(state => !id || state.current?.id === id ? { current: null } : state),
  clear: () => set({ current: null, history: [] }),
  clearSource: (source) => set((state) => {
    const history = state.history.filter((notice) => notice.source !== source);
    return { history, current: state.current?.source === source ? null : state.current };
  }),
}));
