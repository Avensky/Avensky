import { create } from "zustand";
import { useInputStore } from "../../store/input/inputStore";

// AUTO is a local rain sensor. The existing two-bit selector continues to
// represent exactly OFF / LOW / MID / HIGH in the server protocol.
export const useWiperMode = create(() => ({ automatic: true }));

export function selectWipers(speed: number | "auto") {
  useWiperMode.setState({ automatic: speed === "auto" });
  useInputStore.getState().setCockpit({ wipers: speed === "auto" ? 0 : speed }, 7);
}
