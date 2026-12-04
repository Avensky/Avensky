import pack from "./djPack.json";
import type { MissionRadioNotice } from "../missions/missionRadioStore";

export type DjStation = keyof typeof pack;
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
export function* djProgram(station: DjStation): Generator<DjCue> {
  const { signOn, breaks, calls } = pack[station];
  const key = "avensky.radio.episode.v1." + station;
  let episode = readEpisode(key, calls.length);
  let spot = Math.floor(Math.random() * breaks.length);
  yield cue(signOn[Math.floor(Math.random() * signOn.length)]);
  yield { speaker: "", text: "", segment: "", ms: 8000 };
  while (true) {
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
  const result: Reaction = notice.raceResult ?? "mission";
  const choices = pack[station].reactions[result];
  return cue(choices[Math.floor(Math.random() * choices.length)]);
}
