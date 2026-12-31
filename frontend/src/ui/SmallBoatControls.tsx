import { useRef } from "react";
import { HoldButton } from "../controls/TouchControls";
import { useInputStore } from "../store/input/inputStore";
import type { UnpoweredBoatPropulsion } from "../vehicles/boatPropulsion";

export function SmallBoatControls({ propulsion }: { propulsion: UnpoweredBoatPropulsion }) {
  const held = useRef({ forward: false, reverse: false });
  const throttle = useInputStore(state => state.input.throttle);
  const hold = (action: keyof typeof held.current, down: boolean) => {
    held.current[action] = down;
    useInputStore.getState().setAnalogFromSource("touch-pedals", {
      throttle: Number(held.current.forward) - Number(held.current.reverse),
    });
  };
  const sailing = propulsion === "sail";
  return <div className="small-boat-controls" role="group" aria-label={sailing ? "Sail trim" : "Kayak strokes"}>
    <HoldButton aria-pressed={throttle < 0} onHold={down => hold("reverse", down)}>
      {sailing ? "Ease sheet" : "Backstroke"}
    </HoldButton>
    <HoldButton aria-pressed={throttle > 0} onHold={down => hold("forward", down)}>
      {sailing ? "Sheet in" : "Paddle forward"}
    </HoldButton>
  </div>;
}
