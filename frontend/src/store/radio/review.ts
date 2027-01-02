import type stations from "./stations.json";

export const REVIEW_ID = "review-896";
export const REVIEW_KEY = "avensky.radio.review896.v1.";

// Fixed, interleaved order. No reshuffle when a rating arrives or a tab reloads.
export async function reviewTracks(): Promise<typeof stations[number]["tracks"]> {
  const { default: previews } = await import("./previews.json");
  return previews.map((row, i) => {
    const [id, title, artist, source, license, lane, production] = row.map(String);
    numbers.set(id, i + 1);
    const code = license === "CC0 1.0" ? "publicdomain/zero/1.0" : "licenses/by/" + license.split(" ").at(-1);
    return {
      id, title, artist, source, license, licenseUrl: "https://creativecommons.org/" + code + "/",
      content: lane + " · MP3 excerpt with fades", file: "/models/radio-review/" + id + ".bin", production,
    };
  });
}

export function reviewIndex(profile: string, count: number) {
  try {
    const n = Number(localStorage.getItem(REVIEW_KEY + profile));
    return Number.isInteger(n) && n >= 0 && n < count ? n : 0;
  } catch { return 0; }
}

export const isPreview = (track: { id: string }) => track.id.startsWith("review-");
const numbers = new Map<string, number>();
export const previewNumber = (id: string) => numbers.get(id);

// Editorial placements use the stable Discovery numbers. These are programming
// choices (including adjacent styles), not changes to the source genre tags.
const placements = new Map<number, string>();
function feature(station: string, ...numbers: number[]) {
  for (const n of numbers) placements.set(n, station);
}
feature("perreo", 29, 102, 144, 213, 326, 333, 380, 393, 511, 520, 528, 586, 651);
feature("la-desvelada", 313, 382, 515, 619, 629, 644, 851);
feature("midnight-pass", 143, 217, 261, 293, 322, 329, 353, 435, 555, 792, 850);
feature("neon-seoul", 7, 40, 522, 806, 878);
feature("soft-landing", 195, 258, 394, 514, 566, 687, 818, 870, 887);
const lanes: Record<string, string> = {
  Dance: "switchyard", Pop: "mainline-pop", Rap: "block-party",
  "After hours": "after-hours", "Global dance": "global-dance", "Familiar tracks": "open-line",
};
export function previewStation(track: { id: string; title: string; content: string }) {
  const number = previewNumber(track.id);
  if (!number) return;
  return placements.get(number) ?? (/jazz|bossa/i.test(track.title)
    ? "velvet" : lanes[track.content.split(" · ")[0]]);
}
