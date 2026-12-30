import { useEffect, useRef, type PointerEvent } from "react";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { isTypingTarget } from "../../controls/inputRouting";
import { performanceOverlayHasFocus } from "../../performance/performanceOverlayStore";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { clearWalkInput, setWalkInput } from "../preview/garageWalkInput";

export function GarageWalkControls() {
  const device = useMenuInputDevice();
  const pad = useRef<HTMLDivElement>(null);
  const contact = useRef<number | null>(null);
  useEffect(() => {
    const keys = new Set<string>();
    const reset = () => {
      keys.clear();
      contact.current = null;
      pad.current?.style.removeProperty("--thumb-x");
      pad.current?.style.removeProperty("--thumb-y");
      clearWalkInput();
    };
    const key = (event: KeyboardEvent) => {
      const code = event.code;
      const modifier = code === "ShiftLeft" || code === "ShiftRight";
      if (!modifier && !["KeyA", "KeyD", "KeyS", "KeyW"].includes(code)) return;
      if (event.type === "keydown") {
        if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing || event.defaultPrevented ||
          isTypingTarget(event.target) || isTypingTarget(document.activeElement) ||
          performanceOverlayHasFocus() || useTextKeyboardStore.getState().session) return;
        keys.add(code);
      } else if (!keys.delete(code)) return;
      if (setWalkInput("keyboard", Number(keys.has("KeyD")) - Number(keys.has("KeyA")),
        Number(keys.has("KeyS")) - Number(keys.has("KeyW")), keys.has("ShiftLeft") || keys.has("ShiftRight"))) {
        if (!modifier) event.preventDefault();
      }
      else keys.clear();
    };
    const focus = (e: FocusEvent) => { if (isTypingTarget(e.target) || performanceOverlayHasFocus()) reset(); };
    const release = useTextKeyboardStore.subscribe(state => { if (state.session) reset(); });
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    window.addEventListener("focusin", focus);
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      window.removeEventListener("focusin", focus);
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", reset);
      release();
      reset();
    };
  }, []);

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (contact.current !== event.pointerId) return;
    const b = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - b.left - b.width / 2, dy = event.clientY - b.top - b.height / 2;
    const length = Math.hypot(dx, dy), scale = length < 5 ? 0 : 1 / Math.max(28, length);
    event.currentTarget.style.setProperty("--thumb-x", dx * scale * 22 + "px");
    event.currentTarget.style.setProperty("--thumb-y", dy * scale * 22 + "px");
    setWalkInput("touch", dx * scale, dy * scale, length >= 52);
  };
  const stop = (event: PointerEvent<HTMLDivElement>) => {
    if (contact.current !== event.pointerId) return;
    contact.current = null;
    event.currentTarget.style.removeProperty("--thumb-x");
    event.currentTarget.style.removeProperty("--thumb-y");
    setWalkInput("touch", 0, 0);
  };
  return <>
    <span className="garage-walk-hint">{device === "controller"
      ? <><kbd>LS</kbd> Move · Click to run &nbsp; <kbd>RS</kbd> Turn</>
      : <><kbd>WASD</kbd> Walk &nbsp; <kbd>Shift</kbd> Run &nbsp; Hold left mouse to turn</>}</span>
    <div className="garage-walk-pad" ref={pad} role="group" aria-label="Walk around the garage"
      onPointerDown={event => {
        if (contact.current !== null || event.button !== 0) return;
        contact.current = event.pointerId;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        move(event);
      }}
      onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} />
  </>;
}
