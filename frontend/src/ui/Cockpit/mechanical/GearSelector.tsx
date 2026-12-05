import {manualShiftPattern,manualShiftGate} from './shiftPattern';
/** H/automatic selector visuals and drag intent. Rust chooses/gates actual gears;
 * slot geometry and routed knob motion live in geometry.ts. */
import { useLayoutEffect, useMemo, useRef, type PointerEvent } from "react";
import { selectDriveGear } from "../../../controls/drivetrainActions";
import { usePreferencesStore } from "../../../store/preferences/preferencesStore";
import { inNeutralLane, shiftKnobRoute } from "./geometry";
import { useMomentaryFeedback } from "../useMomentaryFeedback";

const automaticSlots = [
  { gear: 8, label: "P", x: 50, y: 17 },
  { gear: 7, label: "R", x: 50, y: 39 },
  { gear: 0, label: "N", x: 50, y: 61 },
  { gear: 1, label: "D", x: 50, y: 83 },
];

export function GearSelector({
  automatic,
  gear,
  disabled,
  pending,
  gearCount=6,
  manualMode = false,
}: {
  automatic: boolean;
  gear: number;
  disabled: boolean;
  pending: boolean;
  gearCount?:number;
  manualMode?: boolean;
}) {
  const contact = useMomentaryFeedback();
  const reduced = usePreferencesStore((s) => s.reducedMotion);
  const animation = useRef<Animation | null>(null);
  const manual=useMemo(()=>manualShiftPattern(gearCount),[gearCount]);
  const gatePath=useMemo(()=>manualShiftGate(manual),[manual]);
  const slots = automatic ? automaticSlots : manual;
  const selection = automatic && gear > 0 && gear < 7 ? 1 : gear;
  const position = slots.find((slot) => slot.gear === selection) ?? slots[0];
  const gate = useRef<HTMLDivElement>(null),
    knob = useRef<HTMLButtonElement>(null),
    drag = useRef<{
      id: number;
      x: number;
      y: number;
      moved: boolean;
      neutral: boolean;
    } | null>(null);
  const select = (next: number) => selectDriveGear(next, automatic);
  const shown = useRef(position);
  const reset = () => {
    if (knob.current) {
      knob.current.style.left = `${position.x}%`;
      knob.current.style.top = `${position.y}%`;
    }
  };
  useLayoutEffect(() => {
    const node = knob.current;
    if (!node || drag.current) return;
    const from = shown.current;
    animation.current?.cancel();
    node.style.left = `${position.x}%`;
    node.style.top = `${position.y}%`;
    if (
      !reduced &&
      node.animate &&
      (from.x !== position.x || from.y !== position.y)
    ) {
      // Start before paint, using the same inner box as the percentage slots.
      // The border and any outer HUD scaling must not add travel to the stick.
      const { clientWidth, clientHeight } = gate.current!;
      animation.current = node.animate(
        shiftKnobRoute(from, position, automatic).map((point) => ({
          transform: `translate(-50%, -50%) translate(${((point.x - position.x) * clientWidth) / 100}px, ${((point.y - position.y) * clientHeight) / 100}px)`,
        })),
        { duration: 260, easing: "ease-in-out" },
      );
    }
    shown.current = position;
    return () => animation.current?.cancel();
  }, [position, automatic, reduced]);
  const finish = (event: PointerEvent<HTMLButtonElement>, cancel = false) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (cancel || !current.moved) {
      reset();
      return;
    }
    const rect = gate.current!.getBoundingClientRect(),
      x = ((event.clientX - rect.left) / rect.width) * 100,
      y = ((event.clientY - rect.top) / rect.height) * 100;
    const nearest = slots.reduce((best, slot) =>
      (slot.x - x) ** 2 + (slot.y - y) ** 2 <
      (best.x - x) ** 2 + (best.y - y) ** 2
        ? slot
        : best,
    );
    const next = !automatic && inNeutralLane(y) ? 0 : nearest.gear;
    const target = slots.find((slot) => slot.gear === next)!;
    shown.current = target;
    if (knob.current) {
      knob.current.style.left = `${target.x}%`;
      knob.current.style.top = `${target.y}%`;
    }
    if (next !== 0 || !current.neutral) select(next);
  };
  return (
    <section
      {...contact}
      className="mechanical-shifter"
      aria-label="Gear selector"
      data-forward-gears={gearCount}
    >
      <div
        className="shift-gate"
        ref={gate}
        data-automatic={automatic}
        aria-busy={pending}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            vectorEffect="non-scaling-stroke"
            d={
              automatic
                ? "M50 17V83"
                : gatePath
            }
          />
        </svg>
        {slots.map((slot) => (
          <button
            className="shift-slot"
            key={slot.gear}
            disabled={disabled}
            aria-label={`Select ${slot.label === "R" ? "reverse" : slot.label === "N" ? "neutral" : slot.label === "P" ? "park" : slot.label === "D" ? "drive" : `gear ${slot.label}`}`}
            aria-current={selection === slot.gear ? "true" : undefined}
            style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
            onClick={() => select(slot.gear)}
          >
            {slot.label}
          </button>
        ))}
        <button
          className="shift-knob"
          ref={knob}
          disabled={disabled}
          tabIndex={-1}
          aria-label="Drag gear stick"
          title="Drag to a gear, or select its slot"
          style={{ left: `${position.x}%`, top: `${position.y}%` }}
          onPointerDown={(event) => {
            if (event.button !== 0 || drag.current) return;
            animation.current?.cancel();
            drag.current = {
              id: event.pointerId,
              x: event.clientX,
              y: event.clientY,
              moved: false,
              neutral: false,
            };
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            if (!current || current.id !== event.pointerId) return;
            current.moved ||=
              Math.hypot(event.clientX - current.x, event.clientY - current.y) >
              5;
            if (!current.moved) return;
            const rect = gate.current!.getBoundingClientRect(),
              y = ((event.clientY - rect.top) / rect.height) * 100;
            if (!automatic && inNeutralLane(y)) {
              if (!current.neutral) select(0);
              current.neutral = true;
            } else current.neutral = false;
            event.currentTarget.style.left = `${Math.max(8, Math.min(90, ((event.clientX - rect.left) / rect.width) * 100))}%`;
            event.currentTarget.style.top = `${Math.max(12, Math.min(88, ((event.clientY - rect.top) / rect.height) * 100))}%`;
          }}
          onPointerUp={(event) => finish(event)}
          onPointerCancel={(event) => finish(event, true)}
          onLostPointerCapture={(event) => finish(event, true)}
        >
          {automatic ? (
            <span>
              {position.label}
              <br />
              AUTO
            </span>
          ) : (
            <svg
              className="shift-knob-pattern"
              viewBox="0 0 100 100"
              aria-hidden="true"
            >
              <path d={gatePath} />
              {manual.filter(slot=>slot.gear!==0).map(slot=><text key={slot.gear} x={slot.x} y={slot.y===25?17:95}>{slot.label}</text>)}
            </svg>
          )}
        </button>
      </div>
      <small>
        {pending
          ? "SHIFT REQUESTED"
          : automatic
            ? "AUTOMATIC"
            : manualMode ? "MANUAL · CLUTCH ASSIST" : "H-PATTERN · AUTO ASSIST"}
      </small>
    </section>
  );
}
