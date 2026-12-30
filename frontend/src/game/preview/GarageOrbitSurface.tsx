import { useLayoutEffect, useRef } from "react";
import { installHeldMouseTurn, MOUSE_TURN_RADIANS } from "../../controls/heldMouseTurn";
import { runtime } from "./liveGarageRuntime";

/** Bind only the exposed floor. Station buttons and menus keep native clicks. */
export function GarageOrbitSurface({ steering = false }: { steering?: boolean }) {
  const surface = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!steering || !surface.current) return;
    const motion = runtime.motion;
    const release = installHeldMouseTurn(surface.current, {
      enabled: () => !!motion.steer && !!motion.onFoot && !motion.dragging,
      turn: (dx, dy) => motion.steer?.(-dx * MOUSE_TURN_RADIANS, dy * MOUSE_TURN_RADIANS),
      tap(x, y) {
        const actor = runtime.preview?.shot?.actor;
        if (actor?.hit(x, y)) actor.poke?.();
      },
    });
    motion.cancelSteering = release.cancel;
    return () => {
      release();
      if (motion.cancelSteering === release.cancel) motion.cancelSteering = undefined;
    };
  }, [steering]);
  return <div ref={surface} className="garage-orbit-surface" aria-hidden="true" />;
}
