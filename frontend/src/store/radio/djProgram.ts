import { radioRumor, type Rumor } from "../../game/social/harborRelationships";
import shows from "./harborShows.json";
import spots from "./sponsors.json";
import { calendar, life } from "../../game/social/harborLives";
import pack from "./djPack.json";
import type { MissionRadioNotice } from "../missions/missionRadioStore";

type EnglishStation = keyof typeof shows;
export type DjStation = keyof typeof pack | EnglishStation;
export function hasShow(station: string | null): station is DjStation {
  return !!station && (Object.hasOwn(pack, station) || Object.hasOwn(shows, station));
}
export function spanish(station: DjStation): station is keyof typeof pack {
  return station === "perreo" || station === "la-desvelada";
}
export type DjCue = { speaker: string; text: string; segment: string; ms: number };
type Reaction = keyof typeof pack.perreo.reactions;

function cue([speaker, text]: string[], segment = ""): DjCue {
  return { speaker, text, segment, ms: Math.max(2700, 950 + text.length * 57) };
}

function readEpisode(key: string, count: number) {
  try {
    const saved = Number(localStorage.getItem(key));
    if (Number.isInteger(saved) && saved >= 0 && saved < count) return saved;
  } catch {
    // Private browsing can limit the serial to this session.
  }
  return 0;
}

/** Advance only while the station is audible and the subtitle area is free.
 * A completed episode unlocks its follow-up, even across a retune or reload. */
export function* djProgram(station: DjStation, career = "", news: () => Rumor[] = () => []): Generator<DjCue> {
  const aired = new Set<string>();
  function* gossip() {
    const item = news().find(r => !aired.has(JSON.stringify(r)));
    if (!item) return;
    const host = spanish(station) ? pack[station].signOn[0][0] : shows[station].signOn[0][0];
    yield cue([host, radioRumor(item, spanish(station))], "Harbor gossip");
    if (aired.size >= 8) aired.clear();
    aired.add(JSON.stringify(item));
    yield gap(station === "open-line" ? 700 : 2500);
  }
  if (!spanish(station)) return yield* englishShow(station, career, gossip);
  const { signOn, breaks, calls } = pack[station];
  const key = "avensky.radio.episode.v1." + station;
  let episode = readEpisode(key, calls.length);
  let spot = Math.floor(Math.random() * breaks.length);
  yield cue(signOn[Math.floor(Math.random() * signOn.length)]);
  yield { speaker: "", text: "", segment: "", ms: 8000 };
  while (true) {
    yield* gossip();
    const call = calls[episode];
    for (const line of call.lines) yield cue(line, call.title);
    episode = (episode + 1) % calls.length;
    try {
      localStorage.setItem(key, String(episode));
    } catch {
      // The in-memory sequence still advances.
    }
    yield { speaker: "", text: "", segment: "", ms: 65000 };
    for (const line of breaks[spot]) yield cue(line);
    spot = (spot + 1) % breaks.length;
    yield { speaker: "", text: "", segment: "", ms: 55000 };
  }
}

export function djReaction(station: DjStation, notice: MissionRadioNotice): DjCue | null {
  if (notice.kind !== "complete") return null;
  if (!spanish(station)) {
    const responses = {
      win: "First across the line! Somebody get that driver a camera.",
      podium: "A podium finish for our listener. Save us a photo.",
      finish: "Across the line and back on the air. Welcome home.",
      dnf: "A tough end to the race. We’ll keep you company on the way back.",
      mission: notice.source === "quest" ? "Inez has her delivery. Listen for news from the night market." : "Job done. This next one’s for you.",
    };
    return cue([shows[station].signOn[0][0], responses[notice.raceResult ?? "mission"]]);
  }
  const result: Reaction = notice.raceResult ?? "mission";
  const choices = pack[station].reactions[result];
  return cue(choices[Math.floor(Math.random() * choices.length)]);
}

const sponsors = Object.entries(spots);
const count = sponsors.reduce((total, [, lines]) => total + lines.length, 0);
const gap = (ms: number): DjCue => ({ speaker: "", text: "", segment: "", ms });
function save(key: string, value: number) {
  try { localStorage.setItem(key, String(value)); } catch { /* Session still advances. */ }
}

// Interleave campaigns so the same business never buys consecutive slots.
// Each row advances by 17 brands to avoid identical neighbors across seasons.
export function commercial(index: number) {
  const round = Math.floor(index / sponsors.length) % sponsors[0][1].length;
  const [brand, lines] = sponsors[(index + round * 17) % sponsors.length];
  return cue([brand, lines[round]], "Sponsor");
}

function* englishShow(station: EnglishStation, career: string, gossip: () => Generator<DjCue, void>): Generator<DjCue> {
  const { series, signOn } = shows[station];
  const talk = station === "open-line";
  const key = "avensky.air.v1." + career + "." + station;
  const adKey = "avensky.spots.v1." + career;
  const length = series.length * series[0].episodes.length;
  let episode = readEpisode(key, length);
  let ad = readEpisode(adKey, count);
  let bulletin = 0;
  yield cue(signOn[Math.floor(Math.random() * signOn.length)]);
  yield gap(talk ? 650 : 4000);
  while (true) {
    yield* gossip();
    if (career && bulletin < 4) {
      const time = calendar(career);
      const id = (["sol", "inez", "ren", "dev"] as const)[bulletin++];
      yield cue([signOn[1][0], life(id, time).news], "Harbor news");
      yield gap(talk ? 800 : 2800);
    }
    const slot = series[episode % series.length];
    const part = Math.floor(episode / series.length);
    const lines = slot.episodes[part];
    for (const [index, text] of lines.entries()) {
      yield cue([index === 1 ? slot.guest : slot.host, text], slot.title);
    }
    episode = (episode + 1) % length;
    save(key, episode);
    yield gap(talk ? 1400 : 30000);
    yield commercial(ad);
    ad = (ad + 1) % count;
    save(adKey, ad);
    yield gap(talk ? 1900 : 65000);
  }
}
