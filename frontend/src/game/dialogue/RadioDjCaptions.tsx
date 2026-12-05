import { useEffect, useState } from "react";
import { useRadioStore } from "../../store/radio/radioStore";
import { readBroadcast } from "./talkRadio";
import { lifeKey } from "../social/harborLives";
import { useSocialStore } from "../../store/social/socialStore";
import { hasShow, djProgram, djReaction, type DjCue } from "../../store/radio/djProgram";
import { useMissionRadioStore } from "../../store/missions/missionRadioStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useTacticalStore } from "../../ui/Tactical/tacticalStore";
import { useHubStore } from "../hub/hubStore";
import { useHubQuestStore } from "../hub/hubQuestStore";
import { useUriStore } from "../hub/uriPrologueStore";
import { inSpanish, scheduledProgram } from "../../store/radio/schedule";
import { REVIEW_ID } from "../../store/radio/review";
import "./dialogueSubtitle.css";

export function RadioDjCaptions() {
  const station = useRadioStore(s => s.stationId);
  const owner = useSocialStore(s => s.view?.profile.id);
  const slot = useSocialStore(s => s.view?.profile.active_character_id);
  if (!station || station === REVIEW_ID) return null;
  const career = owner && slot ? lifeKey(owner, slot) : "";
  return <StationShow key={station + career} station={station} career={career} />;
}

function StationShow({ station, career }: { station: string; career: string }) {
  const tuned = useRadioStore(s => s.inRange && s.playing && s.powered && !s.muted && s.volume > 0);
  const name = useRadioStore(s => s.station);
  const subtitles = usePreferencesStore(s => s.dialogueSubtitles);
  const voices = usePreferencesStore(s => s.characterVoices);
  const ambient = usePreferencesStore(s => s.ambientDialogue);
  const enabled = ambient && (subtitles || voices);
  const covered = useUIStore(s => Boolean(s.overlay || s.isModeLoading));
  const player = useNetworkStore(s => s.playerId);
  const peer = useHubStore(s => Boolean(s.speech && s.actors[player]));
  const tactical = useTacticalStore(s => Boolean(s.preview));
  const inez = useHubQuestStore(s => s.view?.npc.owned);
  const uri = useUriStore(s => Boolean(s.view?.npc.owned || s.line));
  const [hidden, setHidden] = useState(() => document.hidden);
  const [program] = useState(() => scheduledProgram(station, hasShow(station) ? djProgram(station, career, () => {
    const view = useSocialStore.getState().view;
    return view?.relationships && view.relationships.career === view.profile.active_character_id
      ? view.relationships.news : [];
  }, () => {
    const view = useSocialStore.getState().view;
    return view?.relationships && view.relationships.career === view.profile.active_character_id
      && lifeKey(view.profile.id, view.relationships.career) === career
      ? view.relationships.contacts : undefined;
  }) : undefined));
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
    if (!listening || !hasShow(station)) return;
    return useMissionRadioStore.subscribe(({ current }, previous) => {
      if (!current || current === previous.current) return;
      const shout = djReaction(station, current);
      if (shout) setReaction(shout);
    });
  }, [listening, station]);

  const active = reaction ?? line;
  useEffect(() => {
    if (!visible) {
      if (!reaction) return;
      const expiry = window.setTimeout(() => setReaction(null), 30000);
      return () => window.clearTimeout(expiry);
    }
    const advance = () => reaction ? setReaction(null) : setLine(program.next().value);
    const ms = active?.ms ?? 600;
    let timer: number;
    const pause = active?.pause ?? 320;
    timer = window.setTimeout(advance, ms + (active?.text ? pause : 0));
    const stop = voices && active?.text ? readBroadcast(active, useRadioStore.getState().volume, () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(advance, pause);
    }, inSpanish(station)) : undefined;
    if (stop) {
      window.clearTimeout(timer);
      timer = window.setTimeout(advance, ms + 10000);
    }
    return () => { window.clearTimeout(timer); stop?.(); };
  }, [visible, program, active, reaction, voices, station]);

  if (!visible || !subtitles || !active?.text) return null;
  return <div className="dialogue-subtitle-region" data-dialogue-context="radio" title={active.segment || undefined} role="status" aria-atomic="true" lang={inSpanish(station) ? "es" : "en"}>
    <div className="dialogue-subtitle menu-panel-frame">
      <span className="dialogue-subtitle-speaker">{name} · {active.speaker}</span>
      <span className="dialogue-subtitle-text">{active.text}</span>
    </div>
  </div>;
}
