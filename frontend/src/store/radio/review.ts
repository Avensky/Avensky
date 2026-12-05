import previews from "./previews.json";
import type stations from "./stations.json";

export const REVIEW_ID = "review-896";
export const REVIEW_KEY = "avensky.radio.review896.v1.";

// Fixed, interleaved order. No reshuffle when a rating arrives or a tab reloads.
export function reviewTracks(): typeof stations[number]["tracks"] {
  return previews.map(row => {
    const [id, title, artist, source, license, lane, production] = row.map(String);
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
