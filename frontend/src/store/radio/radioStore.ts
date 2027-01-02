import { create } from "zustand";
import { useInputStore } from "../input/inputStore";
import { PlayerFlags } from "../input/protocol/inputMasks";
import { useSocialStore } from "../social/socialStore";
import { songRotation, type Rating } from "./rotation";
import { radioAssetPath } from "../../assets/assetPaths";
import { assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { REVIEW_ID, REVIEW_KEY, reviewIndex, isPreview } from "./review";

import { releaseRadioMedia } from "../../audio/radioWaterMix";
import { crossfade, type Deck } from "./crossfade";
import { broadcastMix } from "./broadcastMix";

import { stationLineup, automaticTrack, fullCollections, isFullCollection } from "./lineup";

const staging = stagingAssetsEnabled && import.meta.env.MODE === "staging";
const { lineup, addPreviews } = stationLineup(staging);
export const radioStations = lineup;
export { fullCollections };
const sources = new Map([...radioStations, ...fullCollections].map(s => [s.id, s]));
type Station = typeof radioStations[number];
type StationTrack = Station["tracks"][number];
type QueueTrack = { local: File } | { broadcast: StationTrack };

type RadioState = {
  powered: boolean;
  inRange: boolean;
  previews: "off" | "idle" | "loading" | "ready" | "failed";
  submerged: boolean;
  track: string;
  title: string;
  artist: string;
  station: string;
  stationId: string | null;
  credits: StationTrack | null;
  playing: boolean;
  volume: number;
  muted: boolean;
  message: string;
  messageId: number;
  equipmentNotice: string;
  songNotice: string;
  atBreak: boolean;
  songSequence: number;
  trackCount: number;
  trackIndex: number;
};
const POWER_KEY = "avenlab.radio.powered.v1";
const STATION_KEY = "avenlab.radio.station.v1";

function savedStation() {
  try {
    const id = localStorage.getItem(STATION_KEY);
    return (id && sources.get(id)) || radioStations[0];
  } catch {
    return radioStations[0];
  }
}

function savedPower() {
  try {
    return localStorage.getItem(POWER_KEY) !== "false";
  } catch {
    return true;
  }
}
const initialStation = savedStation();
export const useRadioStore = create<RadioState>(() => ({
  powered: savedPower(),
  inRange: true,
  previews: staging ? "idle" : "off",
  submerged: false,
  track: "NO SOURCE",
  title: "",
  artist: "",
  station: initialStation.name,
  stationId: initialStation.id,
  credits: null,
  playing: false,
  volume: 0.6,
  muted: false,
  message: "",
  messageId: 0,
  equipmentNotice: "",
  songNotice: "",
  atBreak: false,
  songSequence: 0,
  trackCount: 0,
  trackIndex: 0,
}));
// Share one metadata request across the player, browser and listener ratings.
let catalogRequest: Promise<boolean> | undefined;
export function ensureRadioPreviews(): Promise<boolean> {
  if (!staging) return Promise.resolve(false);
  if (!catalogRequest) {
    catalogRequest = addPreviews().then(() => {
      useRadioStore.setState({ previews: "ready" });
      return true;
    }, () => {
      catalogRequest = undefined;
      useRadioStore.setState({ previews: "failed" });
      return false;
    });
    useRadioStore.setState({ previews: "loading" });
  }
  return catalogRequest;
}

function reportAudio(message: string) {
  useRadioStore.setState(s => ({ message, messageId: s.messageId + 1 }));
}
let songTimer: ReturnType<typeof setTimeout> | undefined;
let announceNext = false;
function announceStart() {
  if (!announceNext || !canPlay()) return;
  announceNext = false;
  const {title, artist} = useRadioStore.getState();
  clearTimeout(songTimer);
  useRadioStore.setState(s => ({songNotice:[title,artist].filter(Boolean).join(" · "), songSequence:s.songSequence+1}));
  songTimer = setTimeout(() => useRadioStore.setState({songNotice:""}), 5500);
}

let equipmentTimer: ReturnType<typeof setTimeout> | undefined;
export function announceRadioEquipment(equipmentNotice: string) {
  clearTimeout(equipmentTimer);
  useRadioStore.setState({ equipmentNotice });
  equipmentTimer = setTimeout(() => useRadioStore.setState({ equipmentNotice: "" }), 3000);
}
let audio: HTMLAudioElement | null = null,
  source: string | null = null,
  queue: QueueTrack[] = [],
  activeStation: Station | null = null,
  playAttempt = 0;
// One bounded rewind across a shuffle boundary. Returning forward reuses
// the already chosen next track instead of rolling the shuffle again.
const priorRound = new Map<string, QueueTrack[]>();
const nextRound = new Map<string, QueueTrack[]>();

const rotations = new Map<string, { tracks: QueueTrack[]; index: number }>();

let held = false;
// A listener walking away suspends an existing request. A user pause,
// power-off or session reset cancels it, including while away.
let playRequested = false;
function canPlay() {
  const { powered, inRange } = useRadioStore.getState();
  return powered && inRange && playRequested;
}
let musicGain = 1;
const blend = crossfade(() => {
  const state = useRadioStore.getState();
  return state.muted ? 0 : state.volume * musicGain;
}, () => useRadioStore.getState().submerged);
function applyVolume(gain = musicGain) {
  musicGain = gain;
  if (audio) blend.apply(audio);
}
const mix = broadcastMix(applyVolume, pause => {
  if (!audio || held === pause || !useRadioStore.getState().playing) return;
  held = pause;
  if (pause) { blend.clear(audio); audio.pause(); }
  else void startRadio();
});
export function beginBroadcast(long: boolean) {
  if (!canPlay() || useRadioStore.getState().atBreak) return () => {};
  return mix.begin(long);
}

function rotation(tracks: StationTrack[], previous?: StationTrack) {
  return songRotation(tracks.filter(automaticTrack), useSocialStore.getState().view?.radio_ratings ?? {}, previous)
    .map(broadcast => ({ broadcast }));
}

export function currentRating(id?: string) {
  return id ? useSocialStore.getState().view?.radio_ratings?.[id] : undefined;
}

export async function rateSong(vote: Rating["mine"], track = useRadioStore.getState().credits?.id) {
  const profile = useSocialStore.getState().view?.profile?.id;
  if (!track || !profile || !useRadioStore.getState().powered) return;
  const choice = currentRating(track)?.mine === vote ? 0 : vote;
  try {
    const { requestSocial } = await import("../../net/socialClient");
    if (useSocialStore.getState().view?.profile?.id !== profile) return;
    await requestSocial("radio_rate", { track, vote: choice });
  } catch {
    if (useSocialStore.getState().view?.profile?.id === profile) reportAudio("RATING NOT SAVED");
  }
}

// Keep the current song uninterrupted. Rebuild future rotations from the
// listener's own votes only, without reacting to community count updates.
useSocialStore.subscribe(({ view }, old) => {
  const before = old.view?.radio_ratings, after = view?.radio_ratings;
  const changed = view?.profile?.id !== old.view?.profile?.id;
  if (!changed && before === after) return;
  for (const station of sources.values()) {
    if (station.id === REVIEW_ID) {
      if (changed) rotations.delete(REVIEW_ID);
      continue;
    }
    if (!rotations.has(station.id)) continue;
    if (!changed && !station.tracks.some(t => (before?.[t.id]?.mine ?? 0) !== (after?.[t.id]?.mine ?? 0))) continue;
    rotations.delete(station.id);
    priorRound.delete(station.id);
    nextRound.delete(station.id);
    if (activeStation?.id !== station.id) continue;
    const { trackIndex, credits } = useRadioStore.getState();
    if (!credits) continue;
    if (audio) blend.clear(audio);
    const rest = rotation(station.tracks, credits);
    const duplicate = rest.findIndex(t => "broadcast" in t && t.broadcast.id === credits.id);
    if (duplicate >= 0) rest.splice(duplicate, 1);
    // Bound rewind history even when every song gets rated.
    const start = changed ? trackIndex : Math.max(0, trackIndex - station.tracks.length);
    queue = [...queue.slice(start, trackIndex + 1), ...rest];
    const index = trackIndex - start;
    rotations.set(station.id, { tracks: queue, index });
    useRadioStore.setState({ trackCount: queue.length, trackIndex: index });
  }
});

function playing(value: boolean) {
  // Late media events must not re-enable RADIO after a pause or range loss.
  value = value && canPlay();
  useRadioStore.setState({ playing: value });
  useInputStore.getState().setPlayerFlag(PlayerFlags.RADIO, value);
}
// Tuning and crossfades use the same release lookup. A partial installation
// can reject a full recording just as it can reject a preview.
async function trackUrl(track: StationTrack, signal: AbortSignal) {
  if (!isPreview(track))
    return stagingAssetsEnabled ? assetUrl(radioAssetPath(track.file)) : "/audio/radio/" + track.file;
  const response = await fetch(assetUrl(track.file), { signal });
  if (!response.ok) throw Error("Unavailable preview");
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  return URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
}

// A presenter can reserve the next natural ending. Manual skips, power
// changes and retunes invalidate the reservation without advancing twice.
let breakOwner: symbol | undefined;
export function hasStationTransport(station: string) {
  return canPlay() && activeStation?.id === station && !!audio;
}
export function reserveSongBreak(station: string) {
  if (!canPlay() || activeStation?.id !== station || !audio) return;
  const token = breakOwner = Symbol();
  blend.clear(audio);
  return () => {
    if (breakOwner !== token) return;
    breakOwner = undefined;
    if (useRadioStore.getState().atBreak) {
      useRadioStore.setState({atBreak:false});
      if (canPlay()) void advanceRadioTrack();
    }
  };
}
function prepareTransition() {
  if (breakOwner) return;
  if (!audio || !activeStation || held || queue.length < 2 || !canPlay() || !useRadioStore.getState().playing) return;
  const { trackIndex, credits } = useRadioStore.getState();
  let next = queue[trackIndex + 1];
  if (!next && activeStation.id === REVIEW_ID) next = queue[0];
  if (!next && audio.duration - audio.currentTime <= 10) {
    const round = nextRound.get(activeStation.id) ?? rotation(activeStation.tracks, credits ?? undefined);
    nextRound.set(activeStation.id, round);
    next = round[0];
  }
  if (next && "broadcast" in next && next.broadcast.id !== credits?.id) {
    const track = next.broadcast;
    blend.update(audio, signal => trackUrl(track, signal));
  }
}
function sourceUnavailable(element: HTMLAudioElement, preview = false) {
  blend.clear(element);
  playRequested = false;
  playing(false);
  reportAudio(preview ? "PREVIEW UNAVAILABLE · SKIP OR RETRY" : "AUDIO SOURCE UNAVAILABLE");
}

function player(promote?: HTMLAudioElement) {
  if (!audio || promote) {
    if (audio) {
      releaseRadioMedia(audio);
      audio.onplay = audio.onpause = audio.onended = audio.onerror = audio.ontimeupdate = null;
    }
    audio = promote ?? new Audio();
    audio.ontimeupdate = prepareTransition;
    audio.preload = "none";
    const element = audio;
    audio.onplay = () => {
      if (element !== audio || !source || !canPlay() || held) {
        element.pause();
        return;
      }
      playing(true);
      announceStart();
      useRadioStore.setState({ message: "" });
    };
    audio.onpause = () => {
      if (element !== audio || element.ended || !element.paused) return;
      blend.clear(element);
      if (!held && canPlay() && source) {
        playRequested = false;
        playing(false);
      }
    };
    audio.onended = () => {
      if (element !== audio || !element.ended || !source || !canPlay()) return;
      if (breakOwner) {
        useRadioStore.setState({atBreak:true});
        return;
      }
      const incoming = blend.clear(element, true);
      if (!incoming) playing(false);
      const i = useRadioStore.getState().trackIndex;
      if (activeStation || i + 1 < queue.length) void advanceRadioTrack(incoming);
      else playRequested = false;
    };
    audio.onerror = () => {
      if (element !== audio || !source || !canPlay()) return;
      sourceUnavailable(element);
    };
  }
  return audio;
}
/** Keep the source, queue, currentTime and user settings intact. */
function pauseTransport() {
  breakOwner = undefined;
  clearTimeout(songTimer);
  useRadioStore.setState({atBreak:false,songNotice:""});
  if (audio) blend.clear(audio);
  loadingTrack?.abort();
  loadingTrack = undefined;
  held = false;
  mix.reset();
  ++playAttempt;
  audio?.pause();
  playing(false);
}
export function stopRadio() {
  playRequested = false;
  pauseTransport();
}

export function setRadioSubmerged(submerged: boolean) {
  if (useRadioStore.getState().submerged === submerged) return;
  useRadioStore.setState({ submerged });
  applyVolume();
}

/** Range is transient and independent of the saved power switch. */
export async function setRadioInRange(inRange: boolean) {
  const state = useRadioStore.getState();
  if (state.inRange === inRange) return;
  useRadioStore.setState({ inRange });
  if (!inRange) {
    pauseTransport();
    return;
  }
  if (!canPlay()) return;
  if (source) await startRadio();
  else await selectTrack(state.trackIndex); // Retry the interrupted selection.
}

async function startRadio() {
  if (held || !source || !useRadioStore.getState().powered) return;
  playRequested = true;
  if (!canPlay()) return;
  const element = player(),
    attempt = ++playAttempt;
  try {
    await element.play();
    if (!source || !canPlay() || held || element !== audio) {
      element.pause();
      return;
    }
    if (attempt === playAttempt) {
      playing(!element.paused);
      if (!element.paused) announceStart();
    }
  } catch {
    // Source replacement and power-off invalidate earlier play promises.
    if (attempt === playAttempt && canPlay()) {
      playRequested = false;
      playing(false);
      reportAudio("PRESS PLAY TO START AUDIO");
    }
  }
}
function rememberPower(powered: boolean) {
  useRadioStore.setState({ powered, message: "" });
  try {
    localStorage.setItem(POWER_KEY, String(powered));
  } catch {
    // Private/blocked storage must not prevent the physical power switch.
  }
}
export async function boardRadio() {
  const state = useRadioStore.getState();
  if (!state.powered || !state.inRange || playRequested || typeof Audio === "undefined") return;
  if (source && activeStation) await startRadio();
  else await tuneRadioStation(savedStation().id);
}

export async function setRadioPower(powered: boolean) {
  rememberPower(powered);
  if (!powered) stopRadio();
  else if (source) await startRadio();
  else await tuneRadioStation(savedStation().id);
}
export function setRadioVolume(value: number) {
  if (!Number.isFinite(value)) return;
  const volume = Math.max(0, Math.min(1, value));
  useRadioStore.setState({ volume });
  applyVolume();
}
export function toggleRadioMute() {
  const s = useRadioStore.getState();
  useRadioStore.setState({ muted: !s.muted });
  applyVolume();
}
export async function toggleRadio() {
  if (!useRadioStore.getState().powered) return;
  if (playRequested && !useRadioStore.getState().inRange) {
    stopRadio();
    return;
  }
  if (!source) {
    await tuneRadioStation(savedStation().id);
    return;
  }
  if (!held && !useRadioStore.getState().atBreak && player().paused) await startRadio();
  else stopRadio();
}
let loadingTrack: AbortController | undefined;
const reviewProfile = () => useSocialStore.getState().view?.profile?.id ?? "guest";

async function selectTrack(index: number, incoming?: Deck) {
  if (!queue.length) return;
  const element = player(incoming?.element);
  const i = (index + queue.length) % queue.length;
  const entry = queue[i];
  const credit = "broadcast" in entry ? entry.broadcast : null;
  if (!incoming) stopRadio();
  else ++playAttempt;
  if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
  const file = "local" in entry ? entry.local : null;
  source = incoming?.url ?? (file ? URL.createObjectURL(file) : null);
  if (source && !incoming) element.src = source;
  const state = useRadioStore.getState();
  playRequested = state.powered;
  applyVolume();
  announceNext = true;
  const parts = file?.name.replace(/\.[^.]+$/, "").split(/\s+-\s+/, 2) ?? [];
  if (activeStation) rotations.set(activeStation.id, { tracks: queue, index: i });
  useRadioStore.setState({
    title: credit?.title ?? (parts.length === 2 ? parts[1] : parts[0] ?? ""),
    artist: credit?.artist ?? (parts.length === 2 ? parts[0] : ""),
    track: file?.name ?? credit?.title ?? "NO SOURCE",
    station: activeStation?.name ?? "LOCAL AUDIO",
    stationId: activeStation?.id ?? null,
    credits: credit,
    playing: !!incoming,
    message: "",
    trackCount: queue.length,
    trackIndex: i,
  });
  if (credit && !incoming) {
    const review = isPreview(credit);
    if (review && !canPlay()) return;
    const request = new AbortController();
    loadingTrack = request;
    try {
      const url = await trackUrl(credit, request.signal);
      if (request.signal.aborted) {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
        return;
      }
      element.src = source = url;
    } catch {
      if (!request.signal.aborted) {
        source = null;
        element.removeAttribute("src");
        element.load();
        sourceUnavailable(element, review);
      }
      return;
    } finally {
      if (loadingTrack === request) loadingTrack = undefined;
    }
  }
  if (activeStation?.id === REVIEW_ID) {
    try { localStorage.setItem(REVIEW_KEY + reviewProfile(), String(i)); } catch { /* Session only. */ }
  }
  if (incoming) { announceStart(); return; }
  // Tuning and loading files with power off prepare the queue for the next power-on.
  await startRadio();
}

export async function playRadioStation(id: string) {
  if (!sources.has(id)) return;
  if (!useRadioStore.getState().powered) rememberPower(true);
  await tuneRadioStation(id);
}

export async function tuneRadioStation(id: string, trackId?: string) {
  const station = sources.get(id);
  if (!station) return;
  if (staging && !isFullCollection(id) && useRadioStore.getState().previews !== "ready") {
    if (id === REVIEW_ID || trackId?.startsWith("review-")) {
      const attempt = ++playAttempt;
      const ready = await ensureRadioPreviews();
      // A newer tune, local file, departure or power-off wins over a pending import.
      if (attempt !== playAttempt) return;
      if (!ready) {
        reportAudio("PREVIEWS UNAVAILABLE · RETRY");
        return;
      }
    } else {
      // Start a cold broadcast immediately with full songs. The next rotation
      // picks up the excerpts without replacing the current queue or position.
      void ensureRadioPreviews();
    }
  }
  const requested = trackId === undefined ? undefined : station.tracks.find(t => t.id === trackId);
  if (trackId !== undefined && !requested) return;
  if (requested && !useRadioStore.getState().powered) rememberPower(true);
  if (!requested && activeStation?.id === id && source) {
    await startRadio();
    return;
  }
  try {
    localStorage.setItem(STATION_KEY, id);
  } catch {
    // The selected station still plays when storage is blocked.
  }
  activeStation = station;
  const previous = rotations.get(id);
  if (id === REVIEW_ID) {
    queue = previous?.tracks ?? station.tracks.map(broadcast => ({ broadcast }));
    await selectTrack(requested ? station.tracks.indexOf(requested) : previous?.index ?? reviewIndex(reviewProfile(), queue.length));
    return;
  }
  if (requested) {
    // Honor explicit plays even for a disliked track, without changing its rating.
    priorRound.delete(id);
    nextRound.delete(id);
    queue = [{ broadcast: requested }, ...rotation(station.tracks.filter(t => t !== requested), requested)];
    await selectTrack(0);
    return;
  }
  queue = previous?.tracks ?? rotation(station.tracks);
  await selectTrack(previous?.index ?? 0);
}

export async function loadRadioFiles(files: File[]) {
  if (!files.length) return;
  activeStation = null;
  queue = files.slice(0, 100).map(local => ({ local }));
  await selectTrack(0);
}
export async function loadRadioFile(file: File) {
  await loadRadioFiles([file]);
}

async function advanceRadioTrack(incoming?: Deck) {
  const { trackIndex, credits } = useRadioStore.getState();
  if (activeStation && activeStation.id !== REVIEW_ID && trackIndex + 1 >= queue.length) {
    priorRound.set(activeStation.id, queue);
    queue = nextRound.get(activeStation.id) ?? rotation(activeStation.tracks, credits ?? undefined);
    nextRound.delete(activeStation.id);
    await selectTrack(0, incoming);
  } else {
    await selectTrack(trackIndex + 1, incoming);
  }
}

export async function nextRadioTrack() {
  if (useRadioStore.getState().powered && queue.length > 1) await advanceRadioTrack();
}
export function restartRadio() {
  if (audio && source && useRadioStore.getState().powered) {
    try {
      blend.clear(audio);
      audio.currentTime = 0;
    } catch {
      reportAudio("TRACK CANNOT SEEK");
    }
  }
}
// A dial tick always means a track change. The previous button keeps its
// familiar replay-after-three-seconds behavior.
export function turnTrack(direction: number) {
  if (!useRadioStore.getState().powered || queue.length < 2) return;
  if (direction > 0) void nextRadioTrack();
  else {
    const index = useRadioStore.getState().trackIndex;
    const previous = activeStation && priorRound.get(activeStation.id);
    if (index === 0 && previous && activeStation) {
      nextRound.set(activeStation.id, queue);
      priorRound.delete(activeStation.id);
      queue = previous;
    }
    void selectTrack(index - 1);
  }
}

export async function previousRadioTrack() {
  if (!useRadioStore.getState().powered) return;
  if ((audio?.currentTime ?? 0) > 3 || queue.length < 2) restartRadio();
  else await selectTrack(useRadioStore.getState().trackIndex - 1);
}
