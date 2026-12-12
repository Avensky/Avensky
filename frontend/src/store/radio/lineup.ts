import stations from "./stations.json";
import { previewStation, reviewTracks, REVIEW_ID, isPreview } from "./review";

type Track = typeof stations[number]["tracks"][number];
const full = stations.flatMap(s => s.tracks);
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
  function assign(rows: {track: Track; home: string}[]) {
    // Larger original libraries get the remainder when totals are uneven.
    const order = [...lineup].sort((a,b) => rows.filter(r => r.home === b.id).length - rows.filter(r => r.home === a.id).length);
    const open = new Map(order.map((s,i) => [s.id, Math.floor(rows.length / lineup.length) + Number(i < rows.length % lineup.length)]));
    const place = (track: Track, id: string) => {
      const n = open.get(id);
      if (!n) return false;
      lineup.find(s => s.id === id)!.tracks.push(track);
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
  if (staging) {
    const previews = reviewTracks();
    assign(previews.map(track => ({track,home:previewStation(track) ?? "after-hours"})));
    lineup.push({id: REVIEW_ID, name:"Discovery 896", label:"Review 896", tracks:previews});
  }
  return lineup;
}
