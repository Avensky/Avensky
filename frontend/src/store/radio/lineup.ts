import stations from "./stations.json";
import { previewStation, reviewTracks, REVIEW_ID, isPreview } from "./review";

type Track = typeof stations[number]["tracks"][number];
// Collections point to the original recordings. Broadcasts may also program crossovers.
const collectionPrefix = "full-";
export const isFullCollection = (id: string | null) => !!id?.startsWith(collectionPrefix);
export const fullCollections = stations.map(({id, name, label, tracks}) => ({
  id: collectionPrefix + id, name: name + " · Full tracks", label, tracks,
}));
const full = stations.flatMap(s => s.tracks);
const byId = new Map(full.map(track => [track.id, track]));
export const catalogTrack = (id: string) => byId.get(id);
const categories = new Map(stations.flatMap(s => s.tracks.map(track => [track.id, s.label] as const)));
export const trackCategory = (track: Track) => categories.get(track.id) ?? track.content.split(" · ")[0];
const key = (track: Track) => JSON.stringify([track.title.toLowerCase(), track.artist.toLowerCase()]);
const released = new Set(full.map(key));
export const automaticTrack = (track: Track) => !isPreview(track) || !released.has(key(track));

// Keep specialty records and editorial features on their stations. Route
// overflow through related formats before using other open slots.
const crossover: Record<string, string[]> = {
  switchyard: ["global-dance","after-hours","soft-landing","velvet"],
  "mainline-pop": ["moonlight","soft-landing","la-desvelada","ruido"],
  "block-party": ["open-line","ruido","after-hours","perreo"],
  "midnight-pass": ["moonlight","after-hours","velvet","global-dance"],
  perreo: ["la-desvelada","ruido","global-dance"],
  "after-hours": ["velvet","soft-landing","midnight-pass","moonlight"],
  "open-line": ["soft-landing","velvet","la-desvelada","ruido"],
  "global-dance": ["neon-seoul","perreo","midnight-pass","switchyard"],
};
const features: Record<string,string> = {
  "mi-diseno":"la-desvelada", "margaritas":"la-desvelada",
  "maou-47-gaia":"midnight-pass", "meng-zhong-de-ni":"mainline-pop",
};
export function stationLineup(staging: boolean) {
  const lineup = [...stations.map(({id,name,label}) => ({id,name,label,tracks: [] as Track[]})),
    { id:"soft-landing", name:"Soft Landing", label:"Advice", tracks: [] as Track[] },
    { id:"global-dance", name:"Global Dance", label:"Global dance", tracks: [] as Track[] },
    { id:"after-hours", name:"After Hours", label:"After hours", tracks: [] as Track[] }];
  const stationsById = new Map(lineup.map(s => [s.id, s]));
  function assign(rows: {track: Track; home: string}[]) {
    // Give larger libraries the remainder. Do not rescan all tracks on every sort comparison.
    const counts = new Map<string, number>();
    for (const { home } of rows) counts.set(home, (counts.get(home) ?? 0) + 1);
    const order = [...stationsById.keys()].sort((a,b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
    const open = new Map(order.map((id,i) => [id, Math.floor(rows.length / order.length) + Number(i < rows.length % order.length)]));
    const place = (track: Track, id: string) => {
      const n = open.get(id);
      if (!n) return false;
      stationsById.get(id)!.tracks.push(track);
      open.set(id,n-1);
      return true;
    };
    const extra = rows.filter(({track,home}) => !place(track,home));
    for (const {track,home} of extra) {
      const options = crossover[home] ?? [];
      const available = options.filter(id => open.get(id));
      const choices = available.length ? available : [...open.keys()];
      const target = choices.reduce((a,b) => open.get(a)! >= open.get(b)! ? a : b);
      if (!place(track,target)) throw Error("Missing radio slot");
    }
  }
  const rows = stations.flatMap(s => s.tracks.map(track => ({track,home:features[track.id] ?? s.id})));
  assign(rows.sort((a,b) => Number(b.track.id in features) - Number(a.track.id in features)));
  const discovery = {id: REVIEW_ID, name:"Discovery 896", label:"Review 896", tracks: [] as Track[]};
  if (staging) lineup.push(discovery);

  async function addPreviews() {
    if (!staging || discovery.tracks.length) return;
    const previews = await reviewTracks();
    assign(previews.map(track => ({track, home: previewStation(track) ?? "after-hours"})));
    for (const track of previews) byId.set(track.id, track);
    discovery.tracks = previews;
  }
  return { lineup, addPreviews };
}
