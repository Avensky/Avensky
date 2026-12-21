import { useEffect, useRef, type PointerEvent } from "react";
import { home, move } from "./orbitCamera";
import { orbit, reducedMotion } from "./orbitState";
import "./orbit.css";

function pause() { orbit.setState({ spin: false }); }
function zoom(factor: number) {
  const { view } = orbit.getState();
  orbit.setState({ view: move(view,0,0,factor) });
}
function bindPin(pin: HTMLButtonElement | null) { orbit.setState({ pin }); }

export function GlobeControls({ enter }: { enter: () => void }) {
  const spin = orbit(s => s.spin) ?? !reducedMotion();
  const entering = orbit(s => s.entering !== null);
  const touch = useRef(new Map<number, [number,number]>());
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = surface.current!;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      event.stopPropagation();
      if (orbit.getState().entering === null) zoom(Math.exp(-Math.sign(event.deltaY)*.09));
    }
    host.addEventListener("wheel", wheel, { passive: false });
    return () => host.removeEventListener("wheel", wheel);
  }, []);
  function distance() {
    const [a,b] = touch.current.values();
    return Math.max(1, Math.hypot(a[0]-b[0],a[1]-b[1]));
  }
  function drag(e: PointerEvent<HTMLDivElement>) {
    const points = touch.current, old = points.get(e.pointerId);
    if (!old || entering) return;
    const before = points.size === 2 ? distance() : 1;
    points.set(e.pointerId, [e.clientX,e.clientY]);
    if (points.size === 2) { zoom(distance()/before); return; }
    const scale = 2.8 / Math.max(1,Math.min(e.currentTarget.clientWidth,e.currentTarget.clientHeight));
    orbit.setState({ view: move(orbit.getState().view,(e.clientX-old[0])*scale,(e.clientY-old[1])*scale) });
  }
  return <>
    <div className="orbit-touch" ref={surface}
      onPointerDown={e => {
        if (entering || e.button !== 0 || touch.current.size >= 2) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        touch.current.set(e.pointerId,[e.clientX,e.clientY]);
        pause();
      }}
      onPointerMove={drag}
      onLostPointerCapture={e => { touch.current.delete(e.pointerId); }}/>
    <button ref={bindPin} hidden className="orbit-pin" aria-label="Open SoCal–Baja" onClick={enter}/>
    <div className="orbit-controls" role="group" aria-label="Globe camera"
      onKeyDown={event => { if (["Enter","Space"].includes(event.code)) event.stopPropagation(); }}>
      <button disabled={entering} onClick={() => orbit.setState({ spin: !spin })}>{spin ? "Pause" : "Spin"}</button>
      <button disabled={entering} aria-label="Zoom out" onClick={() => zoom(.88)}>−</button>
      <button disabled={entering} aria-label="Zoom in" onClick={() => zoom(1/.88)}>+</button>
      <button disabled={entering} onClick={() => orbit.setState({ view: home, spin: false })}>Recenter</button>
    </div>
  </>;
}
