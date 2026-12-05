import type { Vector3 } from "three";
import { nextRadioTrack, previousRadioTrack, toggleRadioMute, turnTrack, setRadioPower, setRadioVolume, toggleRadio,
  useRadioStore } from "../../store/radio/radioStore";
import { useCockpitView } from "../../ui/Cockpit/cockpitView";
import { useUIStore } from "../../store/menus/uiStore";
import { BRZ_RADIO_KEYS } from "./brzStackHardware";
import type { BrzAction } from "./brzActions";

export function toggleRadioPower() {
  return setRadioPower(!useRadioStore.getState().powered);
}

function changeRadioVolume(steps: number) {
  const { powered, volume } = useRadioStore.getState();
  if (powered) setRadioVolume((Math.round(volume * 20) + steps) / 20);
}

type Side = "left" | "right";
type Panel = {
  setRadioKnob: (side: Side, turns: number, push: boolean) => void;
  pressRadioKey: (index: number) => void;
};
const keyLabels = {
  previous: "Previous radio track", play: "Play or pause radio", next: "Next radio track",
  mute: "Mute radio", catalog: "Open radio catalog", nav: "Show navigation on center console",
};
const enabled = () => useCockpitView.getState().centerConsole;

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
      enabled,
      activate() {
        stack.setRadioKnob("right", volumeTurns(), true);
        showRadio();
        void toggleRadioPower();
      },
      turn(steps) { showRadio(); changeRadioVolume(steps); },
    },
    { id: "brz-track", label: "Radio play, pause and track selection", point: centers.left, radius: .009,
      enabled,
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
  BRZ_RADIO_KEYS.forEach(({ id, point }, index) => {
    actions.push({
      id: `brz-radio-${id}`, label: keyLabels[id], point, radius: .007, enabled,
      pressed: id === "play" || id === "mute" ? () => {
        const radio = useRadioStore.getState();
        return radio.powered && (id === "play" ? radio.playing : radio.muted);
      } : undefined,
      activate() {
        stack.pressRadioKey(index);
        if (id === "nav") {
          useCockpitView.setState({ consoleTab: "nav" });
          return;
        }
        showRadio();
        if (id === "catalog") {
          useUIStore.getState().openCockpit("radio");
          return;
        }
        // Retain the physical hit area while off so a tap cannot turn on a neighbouring knob.
        if (!useRadioStore.getState().powered) return;
        if (id === "mute") toggleRadioMute();
        else if (id === "play") void toggleRadio();
        else if (id === "previous") void previousRadioTrack();
        else void nextRadioTrack();
      },
    });
  });
  return { actions, dispose: unsubscribe };
}
