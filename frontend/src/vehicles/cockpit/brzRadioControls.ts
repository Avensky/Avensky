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
  previous: "Previous radio station", play: "Play or pause radio", next: "Next radio station",
  mute: "Mute radio", catalog: "Open radio catalog", nav: "Show navigation or change map zoom",
};
const enabled = () => useCockpitView.getState().centerConsole;

export function prepareBrzRadioControls(stack: Panel, centers: Record<Side, Vector3>) {
  let trackTurns = 0;
  let disposed = false, tuning = false, wantedStation: string | null = null;
  let notice: { name: string; until: number } | null = null;
  const volumeTurns = () => (useRadioStore.getState().volume - .5) * .75;
  // Serialize asynchronous tuning so rapid button taps still settle on the
  // last chosen station; neither knob creates another audio player.
  async function flushTuning() {
    if (tuning) return;
    tuning = true;
    try {
      while (!disposed && wantedStation) {
        const selected = wantedStation;
        wantedStation = null;
        await tuneRadioStation(selected);
      }
    } finally {
      tuning = false;
    }
  }
  function changeStation(direction: -1 | 1) {
    const id = adjacentStationId(radioStations, wantedStation ?? useRadioStore.getState().stationId, direction);
    if (!id) return;
    wantedStation = id;
    const station = radioStations.find(item => item.id === id);
    if (station) notice = { name: station.name, until: Date.now() + 1800 };
    void flushTuning();
  }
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
        void toggleRadioPower();
      },
      turn(steps) { changeRadioVolume(steps); },
    },
    { id: "brz-track", label: "Radio play, pause and track selection", point: centers.left, radius: .009,
      enabled,
      activate() {
        stack.setRadioKnob("left", trackTurns, true);
        void toggleRadio();
      },
      turn(steps) {
        if (!useRadioStore.getState().powered) return;
        trackTurns += steps / 10;
        stack.setRadioKnob("left", trackTurns, false);
        for (let i = 0; i < Math.abs(steps); i++) turnTrack(Math.sign(steps));
      },
    },
  ];
  BRZ_RADIO_KEYS.forEach(({ id, point }, index) => {
    actions.push({
      id: `brz-radio-${id}`, label: keyLabels[id], point, radius: .007, minimum: 44, enabled,
      pressed: id === "play" || id === "mute" ? () => {
        const radio = useRadioStore.getState();
        return radio.powered && (id === "play" ? radio.playing : radio.muted);
      } : undefined,
      activate() {
        stack.pressRadioKey(index);
        if (id === "nav") {
          const view = useCockpitView.getState();
          useCockpitView.setState(view.consoleTab === "nav"
            ? { mapRange: nextNativeMapRange(view.mapRange) }
            : { consoleTab: "nav" });
          return;
        }
        if (id === "catalog") {
          showRadio();
          useUIStore.getState().openCockpit("radio");
          return;
        }
        // Tuning a station is a deliberate physical action, even if the radio
        // is powered off; tuneRadioStation prepares the source without playback.
        if (id === "previous") { changeStation(-1); return; }
        if (id === "next") { changeStation(1); return; }
        // Other radio actions retain NAV on-screen, and never steal its page.
        if (!useRadioStore.getState().powered) return;
        if (id === "mute") toggleRadioMute();
        else if (id === "play") void toggleRadio();
      },
    });
  });
  return {
    actions,
    stationNotice() { return notice && Date.now() < notice.until ? notice.name : undefined; },
    dispose() { disposed = true; wantedStation = null; unsubscribe(); },
  };
}
