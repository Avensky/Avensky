import { useEffect, useRef, type PointerEvent } from "react";
import { GameButton } from "../../components/GameButton";
import { ControlGlyph } from "../../components/controller/ControlGlyph";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { isMobileBrowser } from "../../controls/inputDevice";
import { isTypingTarget } from "../../controls/inputRouting";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { DrivingHintDismiss } from "../../ui/DrivingHintDismiss";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { useGarageParking, clearParkingInput, setParkingInput } from "../preview/garageParkingStore";
import { useGarageParkingVehicle } from "../preview/garageParkingVehicle";
import "./garageDriveOverlay.css";

type Pedal = "left" | "right" | "reverse" | "forward" | "brake";
const controls: Record<Pedal, { label: string; glyph: string; text: string }> = {
  left: { label: "Steer left", glyph: "◀", text: "Left" }, right: { label: "Steer right", glyph: "▶", text: "Right" },
  reverse: { label: "Reverse", glyph: "▼", text: "Reverse" }, forward: { label: "Accelerate", glyph: "▲", text: "Gas" },
  brake: { label: "Brake", glyph: "■", text: "Brake" },
};
const keyLabel = (code: string) => code === "Space" ? "Space" : code.replace(/^Key|^Digit/, "");

export function GarageDriveOverlay() {
  const joining = useGarageParking(state => state.joining), error = useGarageParking(state => state.error);
  const reloadRequired = useGarageParking(state => state.reloadRequired);
  const cameraView = useGarageParking(state => state.cameraView);
  const bindings = usePreferencesStore(state => state.bindings);
  const hints = usePreferencesStore(state => state.drivingHints);
  const { heroId, name, loaner, craft } = useGarageParkingVehicle();
  const cameraLabel = cameraView === "chase" ? "Chase" : craft ? "Roof" : "Driver";
  const device = useMenuInputDevice();
  const showTouch = device === "touch" || isMobileBrowser();
  // Give the controls their first paint, then fetch the gameplay module while
  // the player steers. Admission and spawning still wait for the rear bumper.
  useEffect(() => {
    const warm = () => { void import("../modes/WorldContents").catch(() => {}); };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(warm, 250);
    return () => window.clearTimeout(timer);
  }, []);
  const held = useRef(new Map<number, Pedal>());
  // The motion wrapper remains mounted while parked. Only the driving HUD owns input.
  useEffect(() => {
    const keys = new Set<string>();
    const clear = () => { keys.clear(); held.current.clear(); clearParkingInput(); };
    const key = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing || isTypingTarget(event.target) || useTextKeyboardStore.getState().session) return;
      if (useGarageParking.getState().joining) {
        event.preventDefault(); event.stopImmediatePropagation();
        return;
      }
      const down = event.type === "keydown", bind = usePreferencesStore.getState().bindings;
      const code = event.code;
      if (code === "Escape" || code === "KeyF") {
        event.preventDefault(); event.stopImmediatePropagation();
        if (down && !event.repeat) useGarageParking.getState().park();
        return;
      }
      if (code === "KeyC" || code === "F6") {
        event.preventDefault(); event.stopImmediatePropagation();
        if (down && !event.repeat) useGarageParking.getState().cycleCamera();
        return;
      }
      if (code === "Enter" && useGarageParking.getState().error) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (down && !event.repeat) useGarageParking.getState().retryDeparture(heroId);
        return;
      }
      if (![bind.forward, bind.reverse, bind.left, bind.right, bind.brake, bind.handbrake,
        "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (down) keys.add(code); else keys.delete(code);
      const pressed = (...codes: string[]) => Number(codes.some(value => keys.has(value)));
      setParkingInput("keyboard", pressed(bind.forward, "ArrowUp") - pressed(bind.reverse, "ArrowDown"),
        pressed(bind.right, "ArrowRight") - pressed(bind.left, "ArrowLeft"), pressed(bind.brake, bind.handbrake));
    };
    const menuAction = (event: Event) => { event.preventDefault(); };
    const visibility = () => { if (document.hidden) clear(); };
    const focus = (event: FocusEvent) => { if (isTypingTarget(event.target)) clear(); };
    const unbind = useGarageParking.subscribe((state, prev) => {
      if (state.joining && !prev.joining) clear();
    });
    const unbindKeyboard = useTextKeyboardStore.subscribe((state, prev) => {
      if (state.session && state.session !== prev.session) clear();
    });
    window.addEventListener("avenlab:main-menu-action", menuAction);
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
    window.addEventListener("blur", clear);
    window.addEventListener("focusin", focus);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("avenlab:main-menu-action", menuAction);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      window.removeEventListener("blur", clear);
      window.removeEventListener("focusin", focus);
      document.removeEventListener("visibilitychange", visibility);
      unbind();
      unbindKeyboard();
      clear();
      const parking = useGarageParking.getState();
      if (parking.driving && !parking.committingDeparture) parking.leave();
    };
  }, [heroId]);
  const touch = (event: PointerEvent<HTMLDivElement>, pedal?: Pedal) => {
    event.preventDefault();
    if (pedal && (event.button !== 0 || useGarageParking.getState().joining)) return;
    if (pedal) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      held.current.set(event.pointerId, pedal);
    } else held.current.delete(event.pointerId);
    const active = new Set(held.current.values());
    setParkingInput("touch", Number(active.has("forward")) - Number(active.has("reverse")),
      Number(active.has("right")) - Number(active.has("left")), Number(active.has("brake")));
  };
  const control = (pedal: Pedal) => <GameButton variant="custom" key={pedal} className="garage-drive-pedal chamfered-frame" disabled={joining}
    aria-label={controls[pedal].label} onPointerDownCapture={event => touch(event, pedal)}
    onPointerUpCapture={event => touch(event)} onPointerCancel={event => touch(event)} onLostPointerCapture={event => touch(event)}>
    <span aria-hidden="true">{controls[pedal].glyph}</span>
    <small>{controls[pedal].text}</small>
  </GameButton>;
  return <section className="game-ui garage-drive-hud" data-manual-driving data-touch-controls={showTouch} aria-label="Garage driving controls">
    <div className="garage-drive-status" role="status">
      {joining ? "Entering world…" : error || (loaner ? name + " · Garage loaner" : "")}
    </div>
    <div className="garage-drive-actions">
      {error && <GameButton data-garage-retry aria-label={reloadRequired ? "Reload game" : "Retry"} variant="custom" className="garage-drive-action chamfered-frame" disabled={joining}
        onPress={() => useGarageParking.getState().retryDeparture(heroId)}>
        <ControlGlyph controller="A" keyboard="Enter" />{reloadRequired ? "Reload game" : "Retry"}
      </GameButton>}
      <GameButton aria-label={`Camera: ${cameraLabel}`} variant="custom" className="garage-drive-action chamfered-frame" disabled={joining}
        onPress={() => useGarageParking.getState().cycleCamera()}>
        <ControlGlyph controller="VIEW" keyboard="C" /><span>Camera<small>{cameraLabel}</small></span>
      </GameButton>
      <GameButton aria-label="Park" variant="custom" className="garage-drive-action chamfered-frame" disabled={joining} onPress={() => useGarageParking.getState().park()}>
        <ControlGlyph controller="Y" keyboard="F" />Park
      </GameButton>
    </div>
    {showTouch && <><div className="garage-drive-steering">{control("left")}{control("right")}</div>
      <div className="garage-drive-pedals">{control("reverse")}{control("brake")}{control("forward")}</div></>}
    {device !== "touch" && hints && <div className="garage-drive-hints">
        <span><ControlGlyph controller="LS" keyboard={`${keyLabel(bindings.left)} / ${keyLabel(bindings.right)}`}/> Steer</span>
        <span><ControlGlyph controller="RT" keyboard={keyLabel(bindings.forward)}/> Gas</span>
        <span><ControlGlyph controller="LT" keyboard={keyLabel(bindings.reverse)}/> {device === "controller" ? "Brake / reverse" : "Reverse"}</span>
        <span><ControlGlyph controller="B" keyboard={`${keyLabel(bindings.brake)} / ${keyLabel(bindings.handbrake)}`}/> Brake</span>
        <DrivingHintDismiss />
      </div>}
  </section>;
}
