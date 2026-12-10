import { useRadioStore } from "../../store/radio/radioStore";
import { useDriverCockpit } from "../../vehicles/cockpit/cockpitProjection";
import { useCockpitView } from "../../ui/Cockpit/cockpitView";
import "./dialogueSubtitle.css";

export function RadioNowPlaying() {
  const onDash = useDriverCockpit(s => s.active && s.console);
  const native = useCockpitView(s => s.centerConsole && s.consoleTab !== "car");
  const song = useRadioStore(s => s.playing && s.powered && s.inRange && s.songNotice);
  if (!song || (native && onDash)) return null;
  return <output className="radio-song-notice">{song}</output>;
}
