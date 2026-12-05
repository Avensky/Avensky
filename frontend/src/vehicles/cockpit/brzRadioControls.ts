import type { Vector3 } from "three";
import { turnTrack, setRadioPower, setRadioVolume, toggleRadio,
  useRadioStore } from "../../store/radio/radioStore";
import { useCockpitView } from "../../ui/Cockpit/cockpitView";
import type { BrzAction } from "./brzActions";

export function toggleRadioPower() {
  return setRadioPower(!useRadioStore.getState().powered);
}

function changeRadioVolume(steps: number) {
  const { powered, volume } = useRadioStore.getState();
  if (powered) setRadioVolume((Math.round(volume * 20) + steps) / 20);
}

type Side = "left" | "right";
type Panel = { setRadioKnob: (side: Side, turns: number, push: boolean) => void };
export function prepareBrzRadioControls(stack: Panel, centers: Record<Side, Vector3>) {
  let trackTurns = 0;
  const volumeTurns = () => (useRadioStore.getState().volume - .5) * .75;
  const showRadio = () => {
    if (useCockpitView.getState().consoleTab !== "radio") useCockpitView.setState({ consoleTab: "radio" });
  };
  stack.setRadioKnob("right", volumeTurns(), false);
  const unsubscribe = useRadioStore.subscribe((radio, last) => {
    if (radio.volume !== last.volume) stack.setRadioKnob("right", volumeTurns(), false);
  });
  const actions: BrzAction[] = [
    { id: "brz-volume", label: "Radio power and volume", point: centers.right, radius: .009,
      enabled: () => useCockpitView.getState().centerConsole,
      activate() {
        stack.setRadioKnob("right", volumeTurns(), true);
        showRadio();
        void toggleRadioPower();
      },
      turn(steps) { showRadio(); changeRadioVolume(steps); },
    },
    { id: "brz-track", label: "Radio play, pause and track selection", point: centers.left, radius: .009,
      enabled: () => useCockpitView.getState().centerConsole,
      activate() {
        stack.setRadioKnob("left", trackTurns, true);
        showRadio();
        void toggleRadio();
      },
      turn(steps) {
        if (!useRadioStore.getState().powered) return;
        showRadio();
        trackTurns += steps / 10;
        stack.setRadioKnob("left", trackTurns, false);
        for (let i = 0; i < Math.abs(steps); i++) turnTrack(Math.sign(steps));
      },
    },
  ];
  return { actions, dispose: unsubscribe };
}
