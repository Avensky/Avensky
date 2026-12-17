import type { Vector3 } from "three";
import { radioStations, tuneRadioStation, toggleRadioMute, turnTrack, setRadioPower, setRadioVolume, toggleRadio,
  useRadioStore } from "../../store/radio/radioStore";
import { adjacentStationId } from "./brzStationTuning";
import { nextNativeMapRange } from "./brzMapRange";
import { useCockpitView } from "../../ui/Cockpit/cockpitView";
import { useUIStore } from "../../store/menus/uiStore";
import { BRZ_RADIO_KEYS } from "./brzStackHardware";
import type { BrzAction } from "./brzActions";

export function toggleRadioPower() {
  return setRadioPower(!useRadioStore.getState().powered);
}

type Side = "left" | "right";
type Panel = {
  setRadioKnob: (side: Side, turns: number, push: boolean) => void;
  pressRadioKey: (index: number) => void;
};
const keyLabels = {
  volumeUp: "Raise radio volume", power: "Radio power", volumeDown: "Lower radio volume",
  previous: "Previous song", nav: "Show navigation or change map zoom", next: "Next song",
};
const holds = {
  power: "Hold to mute or unmute",
  previous: "Hold for the previous radio station",
  next: "Hold for the next radio station",
  nav: "Hold to open the radio catalog",
};

export function prepareBrzRadioControls(stack: Panel | undefined, centers: Record<Side, Vector3>) {
  let trackTurns = 0, disposed = false;
  let notice: { name: string; until: number } | undefined;
  const enabled = () => !disposed && useCockpitView.getState().centerConsole;
  const volumeTurns = () => (useRadioStore.getState().volume - .5) * .75;
  function show(name: string) {
    notice = { name, until: Date.now() + 1800 };
  }
  function powered() {
    if (useRadioStore.getState().powered) return true;
    show("RADIO OFF");
    return false;
  }
  function power() {
    void toggleRadioPower();
    show(useRadioStore.getState().powered ? "RADIO ON" : "RADIO OFF");
  }
  function volume(steps: number) {
    if (!powered()) return;
    const radio = useRadioStore.getState();
    const level = Math.max(0, Math.min(20, Math.round(radio.volume * 20) + steps));
    setRadioVolume(level / 20);
    show((radio.muted ? "MUTED " : "VOL ") + level * 5);
  }
  function seek(steps: number) {
    if (!powered()) return;
    const radio = useRadioStore.getState();
    // A gesture can arrive before automatic boarding has primed the queue.
    // Station selection installs the queue synchronously, even for previews.
    if (!radio.trackCount && radio.stationId) void tuneRadioStation(radio.stationId);
    if (useRadioStore.getState().trackCount < 2) { show("ONE TRACK"); return; }
    trackTurns += steps / 10;
    stack?.setRadioKnob("right", trackTurns, false);
    for (let i = 0; i < Math.abs(steps); i++) turnTrack(Math.sign(steps));
    show("TRACK " + (useRadioStore.getState().trackIndex + 1));
  }
  function changeStation(direction: -1 | 1) {
    const id = adjacentStationId(radioStations, useRadioStore.getState().stationId, direction);
    if (!id) return;
    // The transport cancels stale downloads and play promises. Do not queue
    // the next gesture behind a network request for an abandoned station.
    void tuneRadioStation(id);
    show(useRadioStore.getState().station);
  }

  stack?.setRadioKnob("left", volumeTurns(), false);
  const unsubscribe = useRadioStore.subscribe((radio, last) => {
    if (radio.volume !== last.volume) stack?.setRadioKnob("left", volumeTurns(), false);
  });
  const actions: BrzAction[] = [
    { id: "brz-volume", label: "Radio power and volume", point: centers.left, radius: .009,
      minimum: 44, enabled,
      activate() {
        stack?.setRadioKnob("left", volumeTurns(), true);
        power();
      },
      turn: volume,
    },
    { id: "brz-track", label: "Radio play, pause and track selection", point: centers.right, radius: .009,
      minimum: 44, enabled,
      activate() {
        if (!powered()) return;
        stack?.setRadioKnob("right", trackTurns, true);
        const playing = useRadioStore.getState().playing;
        void toggleRadio();
        show(playing ? "PAUSED" : "PLAY");
      },
      turn: seek,
    },
  ];
  BRZ_RADIO_KEYS.forEach(({ id, point }, index) => {
    // Keep the fitted switch order. Short presses are direct one-handed
    // actions. A held switch consumes its release without firing the tap.
    actions.push({
      id: `brz-radio-${id}`, label: keyLabels[id], point, radius: .008, minimum: 44, enabled,
      pressed: id === "power" ? () => useRadioStore.getState().powered : undefined,
      description: id in holds ? holds[id as keyof typeof holds] : undefined,
      activateHeld: id in holds ? () => {
        stack?.pressRadioKey(index);
        if (id === "previous" || id === "next") changeStation(id === "previous" ? -1 : 1);
        else if (id === "nav") {
          useCockpitView.setState({ consoleTab: "radio" });
          useUIStore.getState().openCockpit("radio");
        } else if (powered()) {
          toggleRadioMute();
          show(useRadioStore.getState().muted ? "MUTED" : "UNMUTED");
        }
      } : undefined,
      activate() {
        stack?.pressRadioKey(index);
        switch (id) {
          case "previous": return seek(-1);
          case "next": return seek(1);
          case "volumeUp": return volume(1);
          case "volumeDown": return volume(-1);
          case "power": return power();
          case "nav": {
            const view = useCockpitView.getState();
            useCockpitView.setState(view.consoleTab === "nav"
              ? { mapRange: nextNativeMapRange(view.mapRange) }
              : { consoleTab: "nav" });
          }
        }
      },
    });
  });
  return {
    actions,
    stationNotice() { return notice && Date.now() < notice.until ? notice.name : undefined; },
    dispose() { disposed = true; unsubscribe(); },
  };
}
