import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import stations from "../src/store/radio/stations.json" with { type: "json" };
import { songRotation } from "../src/store/radio/rotation.ts";

test("the server accepts precisely the built-in song IDs", () => {
  const ids = stations.flatMap(station => station.tracks.map(t => t.id)).sort();
  const server = readFileSync(new URL("../../avenlab-server/src/social/radio_tracks.txt", import.meta.url), "utf8");
  assert.deepEqual(server.trim().split(/\r?\n/), ids);
});

test("heart adds a spaced replay and dislike sits out without muting the station", () => {
  const songs = stations.find(s => s.id === "mainline-pop").tracks;
  const favorite = "meng-zhong-de-ni";
  const other = songs.find(t => t.id !== favorite).id;
  for (let trial = 0; trial < 50; trial++) {
    const ids = songRotation(songs, { [favorite]: { mine: 1 }, [other]: { mine: -1 } }).map(t => t.id);
    assert.equal(ids.filter(id => id === favorite).length, 2);
    assert.ok(ids.lastIndexOf(favorite) - ids.indexOf(favorite) >= 3);
    assert.ok(!ids.includes(other));
    assert.equal(new Set(ids).size, songs.length - 1);
  }
  const all = Object.fromEntries(songs.map(t => [t.id, { mine: -1 }]));
  assert.equal(songRotation(songs, all).length, songs.length);
  assert.equal(songRotation(songs, { [other]: { mine: 0, hearts: 10 } }).length, songs.length);
});
