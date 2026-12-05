import { dialMotion } from "./controlGeometry";
import { useRef, useState, type PointerEvent } from "react";
import { canDrive } from "../../controls/inputRouting";
import { setRadioVolume, toggleRadio, toggleRadioMute, turnTrack, useRadioStore } from "../../store/radio/radioStore";

type Kind = "track" | "volume";
type Drag = { id: number; angle: number; remainder: number; moved: boolean; x: number; y: number; linear: boolean };

function position(event: PointerEvent<HTMLDivElement>) {
  const rect = event.currentTarget.getBoundingClientRect();
  const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2;
  return { angle: Math.atan2(y, x) * 180 / Math.PI, radius: Math.hypot(x, y), size: rect.width };
}

export function RadioDial({ kind, native = false }: { kind: Kind; native?: boolean }) {
  const isVolume = kind === "volume";
  const power = useRadioStore(s => s.powered);
  const volume = useRadioStore(s => Math.round(s.volume * 20));
  const count = useRadioStore(s => s.trackCount);
  const index = useRadioStore(s => s.trackIndex);
  const muted = useRadioStore(s => s.muted);
  const [turning, setTurning] = useState(false);
  const drag = useRef<Drag | null>(null);
  const disabled = !power || (!isVolume && count < 2);
  const allowed = () => !disabled && (!native || canDrive());
  const tick = (steps: number) => {
    if (!allowed() || !steps) return;
    if (isVolume) {
      const current = Math.round(useRadioStore.getState().volume * 20);
      const target = Math.max(0, Math.min(20, current + steps));
      if (target === current) return;
      setRadioVolume(target / 20);
    } else {
      for (let i = 0; i < Math.abs(steps); i++) turnTrack(Math.sign(steps));
    }
    navigator.vibrate?.(8);
  };
  const tap = () => isVolume ? toggleRadioMute() : void toggleRadio();
  const reset = () => { drag.current = null; setTurning(false); };
  const readout = isVolume ? String(volume * 5) : String(index + 1);
  return <div role="slider" tabIndex={disabled ? -1 : 0} aria-disabled={disabled}
    aria-label={isVolume ? "Radio volume" : "Radio track dial"}
    aria-valuemin={isVolume ? 0 : 1} aria-valuemax={isVolume ? 20 : Math.max(1, count)}
    aria-valuenow={isVolume ? volume : index + 1} aria-valuetext={isVolume ? readout + "%" : readout + " of " + count}
    className={native ? "native-radio-dial" : "climate-knob"} data-turning={turning}
    onPointerDown={e => {
      if (e.button !== 0 || drag.current || !allowed()) return;
      e.stopPropagation(); e.preventDefault();
      const p = position(e);
      drag.current = { id: e.pointerId, angle: p.angle, remainder: 0, moved: false,
        x: e.clientX, y: e.clientY, linear: p.radius < p.size * .22 };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }}
    onPointerMove={e => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      e.stopPropagation();
      if (!allowed()) return reset();
      const p = position(e);
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 3) return;
      d.moved = true;
      setTurning(true);
      if (d.linear) {
        const step = isVolume ? 8 : 20;
        const delta = Math.trunc((d.y - e.clientY) / step);
        d.y -= delta * step;
        tick(delta);
      } else {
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
      if (!drag.current.moved && allowed()) tap();
      reset();
    }}
    onPointerCancel={reset} onLostPointerCapture={reset} onBlur={reset}
    onWheel={e => { if (allowed() && e.deltaY) { e.stopPropagation(); tick(-Math.sign(e.deltaY)); } }}
    onKeyDown={e => {
      if (!allowed()) return;
      const direction = ["ArrowUp", "ArrowRight"].includes(e.key) ? 1 :
        ["ArrowDown", "ArrowLeft"].includes(e.key) ? -1 : 0;
      if (direction) tick(direction);
      else if (isVolume && (e.key === "Home" || e.key === "End")) setRadioVolume(e.key === "End" ? 1 : 0);
      else if (["Enter", " "].includes(e.key)) { if (!e.repeat) tap(); }
      else return;
      e.preventDefault(); e.stopPropagation();
    }}>
    {!native && <>
      <span className="knob-ring" aria-hidden="true" />
      <span className="knob-pointer" aria-hidden="true" style={{ transform: `rotate(${isVolume ? -130 + volume * 13 : index * 36}deg)` }} />
      {isVolume ? <button type="button" aria-label="Radio mute" aria-pressed={muted}
        disabled={disabled} onPointerDown={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}
        onClick={toggleRadioMute}>{muted ? "×" : "♪"}</button>
        : <span className="radio-dial-label" aria-hidden="true">↔</span>}
      <output>{readout}</output>
    </>}
  </div>;
}
