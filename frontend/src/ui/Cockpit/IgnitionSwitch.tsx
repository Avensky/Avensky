/** Key interactions and confirmed engine feedback. Artwork lives in ignition/;
 * every exit path returns START to ON and releases the driver's hand. */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  memo,
  type PointerEvent,
} from "react";
import { useControlRelease } from "../../controls/useControlRelease";
import { useInputStore } from "../../store/input/inputStore";
import { unpackCabin } from "../../store/input/protocol/cabinMasks";
import { useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";
import { engineDisplayState, syncStarterPulse } from "../engineDisplayState";
import { useIgnitionSound } from "../../audio/useIgnitionSound";
import { clearIgnitionGesture, setIgnitionGesture } from "../../vehicles/cockpit/brzIgnition";
import { useMomentaryFeedback } from "./useMomentaryFeedback";
import {
  IGNITION_POSITIONS as positions,
  IgnitionArtwork,
} from "./ignition/index";
type Press = {
  id: number | null;
  key: string | null;
  angle: number;
  x: number;
  y: number;
  initial: number;
  phase: number;
  advanced: boolean;
  dragged: boolean;
};

export const IgnitionSwitch = memo(function IgnitionSwitch({
  native = false,
  push = false,
}: { native?: boolean; push?: boolean } = {}) {
  const contact = useMomentaryFeedback();
  const extended = useVehicleTelemetryStore(
    (s) => s.data.signal === "live" && s.data.config.cockpitVersion >= 3,
  );
  // Only key detents/insertion affect this artwork. Gear, HVAC, traction and
  // parking changes must not redraw both the HUD key and cockpit preview.
  const keyMask = useVehicleTelemetryStore(
    (s) => (s.data.cabinMask ?? 0) & 0x1c00,
  );
  const state = unpackCabin(keyMask);
  const engineState = useVehicleTelemetryStore((s) =>
    engineDisplayState(s.data),
  );
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    syncStarterPulse(root.current);
  }, [engineState]);
  const gestureOwner = useRef(Symbol("ignition"));
  const gradient = useId().replaceAll(":", ""),
    press = useRef<Press | null>(null),
    timer = useRef<number | null>(null),
    suppress = useRef(false);
  const [heldPhase, setHeldPhase] = useState<number | null>(null);
  const unlock = useIgnitionSound(engineState, heldPhase === 3);
  const showPhase = (phase: number) => {
    setIgnitionGesture(gestureOwner.current, phase, push);
    setHeldPhase(phase);
  };
  const clearTimer = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const release = useCallback(() => {
    clearTimer();
    const held = press.current;
    press.current = null;
    clearIgnitionGesture(gestureOwner.current);
    setHeldPhase(null);
    if (held) suppress.current = true;
    const store = useInputStore.getState();
    if (held && (((store.input.cabin_mask ?? 0) >>> 10) & 3) === 3)
      store.setIgnition(2, true);
  }, [clearTimer]);
  useControlRelease(release);
  useEffect(() => release, [extended, release]);
  const send = (phase: number, inserted = true) =>
    useInputStore
      .getState()
      .setIgnition(
        phase,
        inserted,
        useVehicleTelemetryStore.getState().data.cabinMask ?? undefined,
      );
  const off = () => {
    release();
    send(0);
  };
  const advance = () => {
    const held = press.current;
    if (!held) return;
    held.advanced = true;
    held.phase = push ? 3 : Math.min(3, held.phase + 1);
    showPhase(held.phase);
    send(held.phase);
    timer.current = held.phase < 3 ? window.setTimeout(advance, 300) : null;
  };
  const begin = (id: number | null, key: string | null, angle = 0, x = 0, y = 0) => {
    if (!extended || press.current) return;
    unlock();
    clearTimer();
    suppress.current = false;
    const phase = Math.min(2, state.ignition);
    press.current = {
      id,
      key,
      angle, x, y,
      initial: phase,
      phase,
      advanced: false,
      dragged: false,
    };
    showPhase(phase);
    timer.current = window.setTimeout(advance, 250);
  };
  const choose = (phase: number) => {
    release();
    send(phase);
  };
  const angle = (e: PointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return (
      (Math.atan2(
        e.clientY - r.y - r.height / 2,
        e.clientX - r.x - r.width / 2,
      ) *
        180) /
      Math.PI
    );
  };
  const finish = (e: PointerEvent<HTMLButtonElement>, cancel = false) => {
    const held = press.current;
    if (!held || held.id !== e.pointerId) return;
    const tap = !held.advanced && !held.dragged;
    release();
    if (!cancel && tap) send(0);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const shown = heldPhase ?? state.ignition;
  return (
    <div
      ref={root}
      {...contact}
      className="ignition-system"
      data-native={native}
      data-engine-state={engineState}
      data-cranking={engineState === "cranking"}
      data-ignition={positions[shown]}
      data-key-inserted={heldPhase !== null || state.keyInserted}
      data-holding={heldPhase !== null}
    >
      <button
        type="button"
        className="ignition-cylinder"
        disabled={!extended}
        aria-label={push ? "Engine start button" : "Ignition key"}
        aria-description={push ? "Hold to start the engine. Tap to switch off." :
          "Tap to switch off. Hold to turn through ACC, ON and START. Releasing START returns to ON. In the cockpit, hold controller A or Enter. Arrow keys select OFF, ACC or ON; End holds START; Home switches off and Delete removes the key while off."}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          if (suppress.current) {
            suppress.current = false;
            return;
          }
          off();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || press.current) return;
          e.preventDefault();
          e.stopPropagation();
          begin(e.pointerId, null, angle(e), e.clientX, e.clientY);
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const held = press.current;
          if (!held || held.id !== e.pointerId) return;
          e.stopPropagation();
          // A finger wobbling near the center can cross 180 degrees
          // without moving more than a pixel. Keep the hold timer alive.
          if (push || (!held.dragged && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 8)) return;
          const delta = ((angle(e) - held.angle + 540) % 360) - 180;
          if (Math.abs(delta) <= 10) return;
          clearTimer();
          held.dragged = true;
          held.advanced = true;
          const phase = Math.max(
            0,
            Math.min(3, held.initial + Math.round(delta / 45)),
          );
          if (phase !== held.phase) {
            held.phase = phase;
            showPhase(phase);
            send(phase);
          }
        }}
        onPointerUp={(e) => finish(e)}
        onPointerCancel={(e) => finish(e, true)}
        onLostPointerCapture={(e) => finish(e, true)}
        onBlur={release}
        onKeyDown={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) begin(null, e.key);
            return;
          }
          if (e.key === "End") {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) {
              begin(null, "End");
              if (press.current) {
                clearTimer();
                press.current.phase = 3;
                press.current.advanced = true;
                showPhase(3);
                send(3);
              }
            }
            return;
          }
          const dir =
            e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (dir || ["Home", "End", "Delete"].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            if (e.repeat) return;
            if (e.key === "Delete") {
              if (state.ignition === 0) {
                release();
                send(0, !state.keyInserted);
              }
            } else
              choose(
                e.key === "Home"
                  ? 0
                  : Math.max(0, Math.min(2, state.ignition + dir)),
              );
          }
        }}
        onKeyUp={(e) => {
          if (![" ", "Enter", "End"].includes(e.key)) return;
          e.preventDefault();
          e.stopPropagation();
          const held = press.current;
          if (held?.key === e.key) {
            const tap = !held.advanced;
            release();
            suppress.current = false;
            if (tap) send(0);
          }
        }}
      >
        {!native && <IgnitionArtwork
          gradient={gradient}
          shown={shown}
          holding={heldPhase !== null}
          keyInserted={state.keyInserted}
        />}
      </button>
    </div>
  );
});
