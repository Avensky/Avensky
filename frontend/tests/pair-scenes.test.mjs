import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isPairScene, motions, pairFrame, pairActions, previewTransition, previewReply } from "../src/game/social/pairMotion.ts";

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const { version, cast, scenes } = read("../../avenlab-server/src/server/pair-scenes.v1.json");

test("the review has two adult stand-ins, a matching Vesper set and both dialogue branches", () => {
  assert.equal(version, 1);
  assert.equal(cast.A.rig, "mara-vega");
  assert.equal(cast.B.rig, "jules-okafor");
  assert.ok(cast.A.age >= 18 && cast.B.age >= 18);
  const outfits = read("../../packages/wardrobe-catalog/swimwear-exports.json");
  for (const slot of ["bra","briefs"]) {
    assert.equal(outfits.find(o => o.id === cast.A[slot])?.slot, slot);
  }
  assert.ok(scenes.every(isPairScene));
  assert.equal(new Set(scenes.map(s => s.id)).size, scenes.length);
  assert.deepEqual(new Set(scenes.map(s => s.category)),
    new Set(["friendly", "cordial", "professional", "romantic", "rivalry"]));
  assert.deepEqual(new Set(scenes.map(s => s.motion)), new Set(motions));
  for (const s of scenes) {
    assert.notEqual(s.b, s.no);
    assert.notEqual(s.after, s.respect);
    assert.equal(isPairScene({...s, no: ""}), false);
  }
});

test("contact requires an affirmative take and stops immediately on reset or refusal", () => {
  for (const s of scenes) {
    for (const reply of ["waiting", "no", "yes"]) {
      let last = 88;
      for (let frame = 0; frame <= 360; frame++) {
        const pose = pairFrame(s.motion, reply, frame / 60);
        assert.ok(Math.abs(pose.gap - last) < 1);
        last = pose.gap;
        if (reply !== "yes" || s.category !== "romantic") {
          assert.equal(pose.contact, false);
          assert.equal(pose.reach + pose.approach + pose.lean, 0);
          assert.ok(pose.gap >= 88);
        }
      }
    }
  }
  assert.equal(pairFrame("kiss","yes",3).lean, 1);
  assert.equal(pairFrame("peck","yes",3.8).lean < .1, true);
  assert.equal(pairFrame("hold","yes",12).reach, 1);
  assert.equal(pairFrame("hold","waiting",12).reach, 0);
  assert.equal(pairFrame("sway","yes",0).reach, 0);
});

test("a named invitation and one accept start the gesture without a dialogue event", () => {
  const gestures = scenes.filter(s => pairActions[s.motion]);
  assert.ok(gestures.length >= 11);
  assert.notEqual(pairActions.peck, pairActions.kiss);
  for (const scene of gestures) {
    for (const line of [scene.a, scene.b, scene.after]) {
      assert.doesNotMatch(line, /^(yes|sure|of course|please|can i|may i)\b/i);
    }
    const offer = previewTransition("ready", "invite");
    assert.equal(offer, "offered");
    const accepted = previewTransition(offer, "accept");
    assert.equal(previewReply(accepted), "yes");
    const declined = previewTransition(offer, "decline");
    assert.equal(previewReply(declined), "no");
    for (const phase of ["ready", offer, declined, previewTransition(accepted, "stop"),
      previewTransition(offer, "stop"), previewTransition(declined, "accept"),
      previewTransition("ready", "accept")]) {
      const frame = pairFrame(scene.motion, previewReply(phase), 3);
      assert.equal(frame.contact, false);
      assert.equal(frame.reach + frame.lean + frame.beat, 0);
    }
  }
});
