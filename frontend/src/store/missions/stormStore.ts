import { create } from "zustand";
import { useMotionView } from "../session/networkViews";
import { useNavigationStore } from "../world/navigationStore";
import { useWorldStore } from "../world/worldStore";
import { activeStorm, type StormEvent } from "../../world/stormEvent";
import type { Progress } from "../../world/stormTrial";

export type Session = {
  key: string;
  event: StormEvent;
  progress?: Progress;
  error?: string;
  busy?: boolean;
};

// Use a private career receipt instead of adding names or results to shared frames.
export const useStorm = create<{ session?: Session }>(() => ({}));

function useMarkedStorm() {
  const route = useNavigationStore(s => s.destination?.stormEventId);
  const map = useWorldStore(s => s.map);
  const id = useMotionView(s => activeStorm(s, map)?.event_id);
  return useStorm(({ session }) => {
    if (!session || !id || session.event.event_id !== id || session.progress?.result) return undefined;
    if (session.event.escape && session.progress?.escaped) return undefined;
    return session.progress?.registered || route === id ? session.event : undefined;
  });
}

export function useMarkedRefuge() {
  return useMarkedStorm()?.refuge;
}

export function useMarkedEscape() {
  return useMarkedStorm()?.escape;
}
