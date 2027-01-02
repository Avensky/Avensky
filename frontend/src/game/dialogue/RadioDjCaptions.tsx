import { useEffect, useState } from "react";
import { radioRumor } from "../social/harborRelationships";
import { currentRating, hasStationTransport, reserveSongBreak, useRadioStore } from "../../store/radio/radioStore";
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
import { isFullCollection } from "../../store/radio/lineup";
import { REVIEW_ID } from "../../store/radio/review";
import { requestSong, dedicationKind, type Dedication } from "../../store/radio/dedications";
import "./dialogueSubtitle.css";

export function RadioDjCaptions() {
  const station = useRadioStore(s => s.stationId);
  const owner = useSocialStore(s => s.view?.profile.id);
  const slot = useSocialStore(s => s.view?.profile.active_character_id);
  if (!station || station === REVIEW_ID || isFullCollection(station)) return null;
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
  const [program] = useState(() => scheduledProgram(station, hasShow(station) ? djProgram(station, career, undefined, () => {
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
    if (!listening) return;
    return useMissionRadioStore.subscribe(({ current }, previous) => {
      if (!current || current === previous.current) return;
      const shout = djReaction(station, current);
      if (shout) setReaction(shout);
    });
  }, [listening, station]);

  // New relationship events can break into the music. Ignore snapshots
  // on station entry and old news after a career change.
  useEffect(() => {
    if (!listening || !career) return;
    return useSocialStore.subscribe(({view}, old) => {
      const book = view?.relationships, prior = old.view?.relationships;
      if (!view || !book || !prior || prior.news === book.news || prior.career !== book.career ||
          lifeKey(view.profile.id,book.career) !== career) return;
      const fresh = book.news?.find(item => !prior.news?.some(r => r.at === item.at && r.kind === item.kind && r.resident === item.resident && r.retold === item.retold));
      if (!fresh) return;
      const text = radioRumor(fresh, inSpanish(station));
      setReaction({speaker:name,segment:"Harbor gossip",text,ms:950+text.length*57});
    });
  }, [career, listening, name, station]);

  // Leave a lead-in and a tail of uninterrupted music. Only the short
  // dedication watches track changes, so normal shows keep their timers.
  const [request, setRequest] = useState<Dedication | null>(null);
  const sameSong = useRadioStore(s => !request || s.credits?.id === request.song);
  const sameBond = useSocialStore(s => !request || (s.view?.relationships?.career === s.view?.profile.active_character_id
    && dedicationKind(s.view?.relationships?.contacts[request.sender]) === request.kind));
  // Drop stale requests before committing a subtitle or starting speech.
  if (request && (!visible || reaction || !sameSong || !sameBond)) setRequest(null);

  useEffect(() => {
    if (!visible || reaction || !career || !line || line.text || line.ms < 26000 ||
        station === "open-line" || station === "soft-landing") return;
    const timer = window.setTimeout(() => {
      const view = useSocialStore.getState().view;
      const radio = useRadioStore.getState();
      if (!view?.relationships || view.relationships.career !== view.profile.active_character_id ||
          lifeKey(view.profile.id, view.relationships.career) !== career || radio.stationId !== station) return;
      const cue = requestSong(career, view.relationships.contacts, radio.credits,
        currentRating(radio.credits?.id)?.mine ?? 0, inSpanish(station));
      if (cue) setRequest(cue);
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [career, station, line, visible, reaction]);

  const pending = (sameSong && sameBond ? request : null) ?? line;
  const atBreak = useRadioStore(s => s.atBreak);
  const sequence = useRadioStore(s => s.songSequence);
  const urgent = pending?.segment === "Harbor news" || pending?.segment === "Harbor gossip";
  const needsBreak = visible && hasStationTransport(station) && !urgent && !!pending?.text;
  useEffect(() => {
    if (needsBreak) return reserveSongBreak(station);
  }, [needsBreak,station,sequence]);
  const blocked = needsBreak && !atBreak;
  const active = reaction ?? (blocked ? null : pending);
  useEffect(() => {
    if (!visible) {
      if (!reaction) return;
      const expiry = window.setTimeout(() => setReaction(null), 30000);
      return () => window.clearTimeout(expiry);
    }
    if (blocked && !reaction) return;
    const advance = () => {
      if (reaction) setReaction(null);
      else if (request) setRequest(null);
      else setLine(program.next().value);
    };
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
  }, [visible, program, active, reaction, request, voices, station, blocked]);

  if (!visible || !subtitles || !active?.text) return null;
  return <div className="dialogue-subtitle-region" data-dialogue-context="radio" title={active.segment || undefined} role="status" aria-atomic="true" lang={inSpanish(station) ? "es" : "en"}>
    <div className="dialogue-subtitle menu-panel-frame">
      <span className="dialogue-subtitle-speaker">{name} · {active.speaker}{active === request && " ♫ " + active.segment}</span>
      <span className="dialogue-subtitle-text">{active.text}</span>
    </div>
  </div>;
}
