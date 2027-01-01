import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useVehicleTelemetryStore } from "../../../store/telemetry/vehicleTelemetryStore";
import { useControlRelease } from "../../../controls/useControlRelease";
import { useInputStore } from "../../../store/input/inputStore";
import { E_BRAKE_MIN_TAP_MS } from "../../../store/input/deviceAnalog";
import { usePreferencesStore } from "../../../store/preferences/index";
import { requestParkingFraction, requestParkingStrength } from "./commands";
import { ParkingDetents, ParkingLeverArtwork } from "./ParkingArtwork";
import { parkingLeverPose } from "./geometry";
import { MOVING_TAP_MS, PARKING_TAP_MS, parkingPressureAfterHold } from "./pressure";

type Pull = {
  pointer: number | null;
  key: string | null;
  began: number;
  initial: number;
  y: number;
  drag: boolean;
  momentary: boolean;
  tapMs: number;
};

// A moving pull starts building pressure on contact. Keep that same clock
// through a stop. At parking speed the tap window precedes the pull.
function heldPressure(held: Pull, elapsed: number) {
  return parkingPressureAfterHold(
    held.initial,
    elapsed - (held.momentary ? 0 : held.tapMs),
  );
}

export function ProgressiveParking({
  strength,
  fraction = strength / 3,
  precise = true,
  disabled,
  pending,
}: {
  strength: number;
  fraction?: number;
  precise?: boolean;
  disabled: boolean;
  pending: boolean;
}) {
  const appearance = usePreferencesStore((s) => s.parkingBrakeStyle);
  const momentary = useInputStore((s) => s.input.handbrake);
  const [travel, setTravel] = useState(0);
  // Visual prediction only. The server times every physical pull.
  useEffect(() => {
    if (!momentary) return;
    const start = performance.now();
    let next: number;
    const draw = () => {
      const current = Math.min(momentary, parkingPressureAfterHold(0, performance.now() - start));
      setTravel(current);
      if (current < momentary) next = window.setTimeout(draw, 50);
    };
    next = window.setTimeout(draw, 0);
    return () => window.clearTimeout(next);
  }, [momentary]);
  const [drawn, setDrawn] = useState(fraction);
  const [contact, setContact] = useState(false);
  const value = useRef(fraction),
    pull = useRef<Pull | null>(null);
  const pulse = useRef<number | null>(null);
  const timer = useRef<number | null>(null),
    suppressClick = useRef(false);
  const clear = useCallback(() => {
    setContact(false);
    if (pulse.current !== null) window.clearTimeout(pulse.current);
    pulse.current = null;
    useInputStore.getState().releaseInputSource("ebrake-pull");
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (pull.current && pull.current.pointer !== null)
      suppressClick.current = true;
    pull.current = null;
  }, []);
  useControlRelease(clear);
  useEffect(() => {
    if (disabled) clear();
  }, [disabled, clear]);
  useEffect(() => {
    if (!pull.current) {
      value.current = fraction;
      setDrawn(fraction);
    }
  }, [fraction]);
  const change = (next: number) => {
    const force = Math.max(0, Math.min(1, next));
    const applied = precise
      ? Math.round(force * 1000) / 1000
      : Math.ceil(force * 3) / 3;
    value.current = applied;
    setDrawn(applied);
    if (precise) requestParkingFraction(applied);
    else requestParkingStrength(applied * 3);
  };
  const tick = () => {
    const held = pull.current;
    if (!held || held.drag) return;
    const next = heldPressure(held, performance.now() - held.began);
    change(next);
    // Hand off to the retained cable before dropping the momentary source.
    if (held.momentary) useInputStore.getState().releaseInputSource("ebrake-pull");
    timer.current = next < 1 ? window.setTimeout(tick, 50) : null;
  };
  const driftPulse = (duration = 100) => {
    if (pulse.current !== null) window.clearTimeout(pulse.current);
    useInputStore.getState().setAnalogFromSource("ebrake-pull", { handbrake: 1 });
    pulse.current = window.setTimeout(() => {
      pulse.current = null;
      useInputStore.getState().releaseInputSource("ebrake-pull");
    }, duration);
  };
  const begin = (pointer: number | null, key: string | null, y = 0) => {
    if (disabled || pull.current) return;
    suppressClick.current = false;
    if (pulse.current !== null) window.clearTimeout(pulse.current);
    pulse.current = null;
    useInputStore.getState().releaseInputSource("ebrake-pull");
    setContact(true);
    const moving = (useVehicleTelemetryStore.getState().data.speedKph ?? 0) > 5;
    const momentary = moving && value.current === 0;
    const tapMs = moving ? MOVING_TAP_MS : PARKING_TAP_MS;
    pull.current = {
      pointer,
      key,
      y,
      began: performance.now(),
      initial: value.current,
      drag: false,
      momentary,
      tapMs,
    };
    if (momentary) {
      useInputStore.getState().setAnalogFromSource("ebrake-pull", { handbrake: 1 });
    }
    timer.current = window.setTimeout(tick, tapMs + 50);
  };
  const finish = (cancel = false) => {
    const held = pull.current;
    if (!held) return;
    const releasedAt = performance.now();
    const deadline = held.began + held.tapMs;
    // Independently sampled timestamps can round one representable step
    // past the inclusive deadline. Keep the full elapsed time for pressure.
    const tap = releasedAt - deadline <= Number.EPSILON * deadline;
    const elapsed = releasedAt - held.began;
    if (held.momentary && tap) {
      const remaining = E_BRAKE_MIN_TAP_MS - elapsed;
      clear();
      // Keep a very short tap visible across the next input send.
      if (!cancel && remaining > 0) driftPulse(remaining);
      return;
    }
    let quickDrift = false;
    if (!cancel && !held.drag) {
      quickDrift = tap && held.initial === 0;
      // Finalize from elapsed time even if a busy frame delayed the timer.
      if (!quickDrift) change(tap ? 0 : heldPressure(held, elapsed));
    }
    clear();
    if (quickDrift) driftPulse();
  };
  const visible = Math.max(drawn, momentary ? travel : 0);
  const pose = parkingLeverPose(visible * 3);
  return (
    <section
      className="mechanical-handbrake drift-parking progressive-parking"
      data-parking-style={appearance}
      data-pulling={contact}
      data-parking-fraction={drawn}
      style={
        {
          "--parking-angle": `${pose.angle}deg`,
          "--parking-reach": pose.reach,
          "--parking-fraction": visible,
        } as CSSProperties
      }
    >
      <ParkingDetents
        strength={drawn * 3}
        disabled={disabled}
        onSelect={(level) => {
          clear();
          change(level / 3);
        }}
      />
      <button
        type="button"
        className="handbrake-lever"
        disabled={disabled}
        aria-label="Parking brake"
        aria-busy={pending}
        aria-pressed={drawn > 0 || momentary > 0}
        aria-description="Tap while turning at speed to start a drift. Hold to build and keep rear brake pressure. Tap again to release."
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0 || disabled || pull.current) return;
          e.preventDefault();
          e.stopPropagation();
          begin(e.pointerId, null, e.clientY);
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const held = pull.current;
          if (!held || held.momentary || held.pointer !== e.pointerId) return;
          const delta = held.y - e.clientY;
          if (!held.drag && Math.abs(delta) < 8) return;
          held.drag = true;
          useInputStore.getState().releaseInputSource("ebrake-pull");
          if (timer.current !== null) window.clearTimeout(timer.current);
          timer.current = null;
          change(
            held.initial + delta / Math.max(80, e.currentTarget.clientHeight),
          );
        }}
        onPointerUp={(e) => {
          if (pull.current?.pointer !== e.pointerId) return;
          e.stopPropagation();
          finish();
          if (e.currentTarget.hasPointerCapture?.(e.pointerId))
            e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        onPointerCancel={(e) => {
          if (pull.current?.pointer === e.pointerId) finish(true);
        }}
        onLostPointerCapture={(e) => {
          if (pull.current?.pointer === e.pointerId) finish(true);
        }}
        onBlur={clear}
        onKeyDown={(e) => {
          if (e.code === "Space" || e.code === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            if (!e.repeat) begin(null, e.code);
          } else if (["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            clear();
            change(
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? 1
                  : value.current + (e.key === "ArrowUp" ? 0.05 : -0.05),
            );
          }
        }}
        onKeyUp={(e) => {
          if (pull.current?.key !== e.code) return;
          e.preventDefault();
          e.stopPropagation();
          finish();
          suppressClick.current = false;
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          // Click-only assistive activation pulses once; pointerup suppresses
          // its synthesized click so a physical quick pull cannot repeat.
          if (value.current > 0) change(0);
          else driftPulse();
        }}
      >
        <span className="parking-artwork">
          <ParkingLeverArtwork />
        </span>
      </button>
      <span className="parking-artwork parking-release-track">
        <span className="parking-release-arm">
          <button
            type="button"
            className="parking-release"
            aria-label="Release parked brake"
            disabled={disabled || drawn === 0}
            onPointerDown={() => {
              if (!pull.current) suppressClick.current = false;
            }}
            onClick={(e) => {
              // On touch the cap can rise under the original finger. Ignore
              // that pull's click, but accept a fresh tap or keyboard action.
              const fromPointer = e.detail > 0 ||
                ("pointerType" in e.nativeEvent && !!e.nativeEvent.pointerType);
              if (suppressClick.current && fromPointer) {
                suppressClick.current = false;
                return;
              }
              clear();
              change(0);
            }}
          />
        </span>
      </span>
    </section>
  );
}
