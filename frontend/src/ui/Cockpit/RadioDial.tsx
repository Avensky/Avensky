import { RadioIcon } from "./RadioIcon";
import { useControlRelease } from "../../controls/useControlRelease";
import { toggleRadioPower } from "../../vehicles/cockpit/brzRadioControls";
import type { BrzAction } from "../../vehicles/cockpit/brzActions";
import { dialMotion } from "./controlGeometry";
import { useCallback, useRef, useState, type PointerEvent } from "react";
import { canDrive } from "../../controls/inputRouting";
import { setRadioVolume, toggleRadio, turnTrack, useRadioStore } from "../../store/radio/radioStore";

type Kind = "track" | "volume";
type Drag = { id: number; slop: number; angle: number; remainder: number; moved: boolean; x: number; y: number; linear: boolean };

function position(event: PointerEvent<HTMLDivElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2;
  return { angle: Math.atan2(y, x) * 180 / Math.PI, radius: Math.hypot(x, y), size: rect.width };
}

export function RadioDial({ kind, native = false, control, available }: {
  kind: Kind; native?: boolean; control?: BrzAction; available?: () => boolean;
}) {
  const isVolume = kind === "volume";
  const power = useRadioStore(s => s.powered);
  const volume = useRadioStore(s => Math.round(s.volume * 20));
  const count = useRadioStore(s => s.trackCount);
  const index = useRadioStore(s => s.trackIndex);
  const [turning, setTurning] = useState(false);
  const drag = useRef<Drag | null>(null);
  const disabled = !isVolume && !power;
  const allowed = () => !disabled && (!native || canDrive()) && available?.() !== false && control?.enabled?.() !== false;
  const tick = (steps: number) => {
    if (!allowed() || !power || !steps || (!isVolume && count < 2)) return;
    if (isVolume) {
      const current = Math.round(useRadioStore.getState().volume * 20);
      const target = Math.max(0, Math.min(20, current + steps));
      if (target === current) return;
      if (control?.turn) control.turn(target - current);
      else setRadioVolume(target / 20);
    } else if (control?.turn) {
      control.turn(steps);
    } else {
      for (let i = 0; i < Math.abs(steps); i++) turnTrack(Math.sign(steps));
    }
    navigator.vibrate?.(8);
  };
  const tap = () => {
    if (!allowed()) return;
    if (control) control.activate();
    else if (isVolume) void toggleRadioPower();
    else void toggleRadio();
  };
  const reset = useCallback(() => { drag.current = null; setTurning(false); }, []);
  useControlRelease(reset);
  const readout = isVolume ? String(volume * 5) : String(index + 1);
  return <div role="slider" tabIndex={disabled ? -1 : 0} aria-disabled={disabled}
    aria-label={control?.label ?? (isVolume ? "Radio volume" : "Radio track dial")}
    aria-description={isVolume ? "Turn for volume. Press to switch radio power." : "Turn for tracks. Press to play or pause."}
    aria-valuemin={isVolume ? 0 : 1} aria-valuemax={isVolume ? 20 : Math.max(1, count)}
    aria-valuenow={isVolume ? volume : index + 1} aria-valuetext={!power ? "Off" : isVolume ? readout + "%" : readout + " of " + count}
    className={native ? "native-radio-dial" : "climate-knob"} data-turning={turning}
    onPointerDown={e => {
      if (e.button !== 0 || drag.current || !allowed()) return;
      e.stopPropagation(); e.preventDefault();
      const p = position(e);
      drag.current = { id: e.pointerId, slop: e.pointerType === "touch" ? 6 : 3, angle: p.angle, remainder: 0, moved: false,
        x: e.clientX, y: e.clientY, linear: p.radius < p.size * (native ? .30 : .22) };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }}
    onPointerMove={e => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      e.stopPropagation();
      if (!allowed()) return reset();
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < d.slop) return;
      d.moved = true;
      setTurning(true);
      if (d.linear) {
        const step = isVolume ? 8 : 20;
        const delta = Math.trunc((d.y - e.clientY) / step);
        d.y -= delta * step;
        tick(delta);
      } else {
        const p = position(e);
        if (p.radius < p.size * .13) { d.linear = true; d.y = e.clientY; return; }
        const result = dialMotion(d.angle, p.angle, d.remainder, isVolume ? 15 : 36);
        d.angle = p.angle;
        const stop = isVolume && (volume === 20 && result.remainder > 0 || volume === 0 && result.remainder < 0);
        d.remainder = stop ? 0 : result.remainder;
        tick(result.ticks);
      }
    }}
    onPointerUp={e => {
      if (drag.current?.id !== e.pointerId) return;
      e.stopPropagation();
      if (!drag.current.moved && Math.hypot(e.clientX - drag.current.x, e.clientY - drag.current.y) < drag.current.slop) tap();
      reset();
    }}
    onPointerCancel={e => { if (drag.current?.id === e.pointerId) reset(); }}
    onLostPointerCapture={e => { if (drag.current?.id === e.pointerId) reset(); }} onBlur={reset}
    onClick={e => {
      e.stopPropagation();
      // Pointer release already handled both taps and drags. Keyboard and
      // assistive clicks on the central power switch have no pointer source.
      if (!e.detail && !("pointerType" in e.nativeEvent && e.nativeEvent.pointerType)) tap();
    }}
    onWheel={e => { if (allowed() && e.deltaY) { e.stopPropagation(); tick(-Math.sign(e.deltaY)); } }}
    onKeyDown={e => {
      if (!allowed()) return;
      const direction = ["ArrowUp", "ArrowRight"].includes(e.key) ? 1 :
        ["ArrowDown", "ArrowLeft"].includes(e.key) ? -1 : 0;
      if (direction) tick(direction);
      else if (isVolume && (e.key === "Home" || e.key === "End")) tick((e.key === "End" ? 20 : 0) - volume);
      else if (["Enter", " "].includes(e.key)) { if (!e.repeat) tap(); }
      else return;
      e.preventDefault(); e.stopPropagation();
    }}>
    {!native && <>
      <span className="knob-ring" aria-hidden="true" />
      <span className="knob-pointer" aria-hidden="true" style={{ transform: `rotate(${isVolume ? -130 + volume * 13 : index * 36}deg)` }} />
      {isVolume ? <button type="button" aria-label="Radio power" role="switch" aria-checked={power}
        title={power ? "Turn radio off" : "Turn radio on"}><RadioIcon name="power" /></button>
        : <span className="radio-dial-label" aria-hidden="true">↔</span>}
      <output>{power ? readout : "OFF"}</output>
    </>}
  </div>;
}
