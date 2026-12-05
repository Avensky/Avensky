import test from "node:test";
import assert from "node:assert/strict";
import { requestSong } from "../src/store/radio/dedications.ts";

const song = id => ({ id, title: id });
const partner = { romance: "dating", mood: "close", name: "Private name" };
const friend = { romance: "none", rapport: 36 };
const contacts = { inez: partner, ren: friend, dev: partner, sol: { ...friend, romance: "ex" } };

test("dedications rotate partners and friends across retunes and isolate careers", () => {
  const get = (id, minutes, es = false) => requestSong("first", contacts, song(id), 1, es, minutes * 60000);
  const first = get("one", 0);
  assert.equal(first.speaker, "Inez");
  assert.match(first.text, /love this one/);
  assert.doesNotMatch(first.text, /Private/);
  assert.equal(get("two", 14, true), undefined);
  assert.equal(get("one", 16), undefined);
  assert.equal(get("two", 16, true).speaker, "Ren");
  assert.equal(get("three", 31).speaker, "Dev");
  assert.match(get("four", 46, true).text, /trofeo/);
  assert.equal(requestSong("other", contacts, song("one"), 0, true, 1).sender, "inez");
});

test("exes, strangers, previews, disliked songs and missing careers are excluded", () => {
  const excluded = { ren: { ...friend, rapport: 35 }, dev: { ...partner, romance: "ex" } };
  assert.equal(requestSong("B", excluded, song("track"), 0, false), undefined);
  assert.equal(requestSong("B", contacts, song("review-123"), 0, false), undefined);
  assert.equal(requestSong("B", contacts, song("track"), -1, false), undefined);
  assert.equal(requestSong("", contacts, song("track"), 0, false), undefined);
  const missing = { sol: { ...partner, mood: "missing" } };
  assert.match(requestSong("B", missing, song("track"), 0, true).text, /Te extraño/);
});
