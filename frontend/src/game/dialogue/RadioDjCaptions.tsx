import { useEffect, useState } from "react";
import { useRadioStore } from "../../store/radio/radioStore";
import { djProgram, djReaction, type DjCue, type DjStation } from "../../store/radio/djProgram";
import { useMissionRadioStore } from "../../store/missions/missionRadioStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useTacticalStore } from "../../ui/Tactical/tacticalStore";
import { useHubStore } from "../hub/hubStore";
import { useHubQuestStore } from "../hub/hubQuestStore";
import { useUriStore } from "../hub/uriPrologueStore";
import "./dialogueSubtitle.css";

export function RadioDjCaptions() {
  const station = useRadioStore(s => s.stationId);
  if (station !== "perreo" && station !== "la-desvelada") return null;
  return <StationShow key={station} station={station} />;
}

function StationShow({ station }: { station: DjStation }) {
  const tuned = useRadioStore(s => s.playing && s.powered && !s.muted && s.volume > 0);
  const name = useRadioStore(s => s.station);
  const enabled = usePreferencesStore(s => s.dialogueSubtitles && s.ambientDialogue);
  const covered = useUIStore(s => Boolean(s.overlay || s.isModeLoading));
  const player = useNetworkStore(s => s.playerId);
  const peer = useHubStore(s => Boolean(s.speech && s.actors[player]));
  const tactical = useTacticalStore(s => Boolean(s.preview));
  const inez = useHubQuestStore(s => s.view?.npc.owned);
  const uri = useUriStore(s => Boolean(s.view?.npc.owned || s.line));
  const [hidden, setHidden] = useState(() => document.hidden);
  const [program] = useState(() => djProgram(station));
  const [line, setLine] = useState<DjCue | null>(null);
  const [reaction, setReaction] = useState<DjCue | null>(null);
  const listening = tuned && enabled && !hidden;
  const visible = listening && !covered && !peer && !tactical && !inez && !uri;

  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  // Mission history already deduplicates confirmed events. Never replay the
  // current bulletin at mount, or announce another driver's capture as a win.
  useEffect(() => {
    if (!listening) return;
    return useMissionRadioStore.subscribe(({ current }, previous) => {
      if (!current || current === previous.current) return;
      const shout = djReaction(station, current);
      if (shout) setReaction(shout);
    });
  }, [listening, station]);

  useEffect(() => {
    if (!reaction) return;
    // Allow a conversation to finish, but discard stale shout-outs.
    const timer = window.setTimeout(() => setReaction(null), visible ? reaction.ms : 30000);
    return () => window.clearTimeout(timer);
  }, [reaction, visible]);

  useEffect(() => {
    if (!visible || reaction) return;
    const timer = window.setTimeout(() => setLine(program.next().value), line?.ms ?? 600);
    return () => window.clearTimeout(timer);
  }, [visible, program, line, reaction]);

  const active = reaction ?? line;
  if (!visible || !active?.text) return null;
  return <div className="dialogue-subtitle-region" data-dialogue-context="radio" title={active.segment || undefined} role="status" aria-atomic="true" lang="es">
    <div className="dialogue-subtitle menu-panel-frame">
      <span className="dialogue-subtitle-speaker">{name} · {active.speaker}</span>
      <span className="dialogue-subtitle-text">{active.text}</span>
    </div>
  </div>;
}
