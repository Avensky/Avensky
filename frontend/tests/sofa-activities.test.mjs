import test from "node:test";
import assert from "node:assert/strict";
import { expression, handTarget, partnerPose } from "../previews/home-greetings/motion.mjs";
import { onSurface, pageCorner, sofaAction, sofaPhase, sofaTakes } from "../previews/home-greetings/sofa-motion.mjs";

const distance = (a,b) => Math.hypot(...a.map((n,i) => n-b[i]));
const sample = (id,t,role) => {
  const pose = partnerPose(id,t,role,true);
  const hands = [false,true].map(right => handTarget(pose,right,1,.58,.046));
  return { pose, hands, face:expression(pose) };
};

for (const [id,take] of Object.entries(sofaTakes)) {
  test("Seated motion, hand return and reverse seek / " + id, () => {
    const end = take.duration;
    assert.equal(sofaPhase(id,end), "Rest");
    for (const role of take.solo ? [1] : [0,1]) {
      const first = sample(id,0,role);
      const middle = sample(id,end/2,role);
      let previous = first;
      for (let i=1; i<=Math.round(60*end); i++) {
        const current = sample(id,i/60,role);
        assert.deepEqual(current.pose.feet, [[0,0,0],[0,0,0]]);
        assert.deepEqual(current.pose.sofa, sofaAction(id,i/60));
        assert.ok(Object.values(current.face).every(Number.isFinite));
        current.hands.forEach((hand,j) => {
          assert.ok(distance(previous.hands[j].wrist,hand.wrist)<.021);
          assert.ok(Math.abs(distance(hand.palm,hand.wrist)-.046)<1e-7);
          assert.ok(Math.abs(Math.hypot(...hand.normal)-1)<1e-7);
        });
        previous = current;
      }
      assert.deepEqual(previous.hands,first.hands);
      assert.deepEqual(previous.pose.sofa.center,first.pose.sofa.center);
      assert.deepEqual(sample(id,end/2,role),middle);
    }
  });
}

test("One page crosses the spine, after the pointing hand clears", () => {
  for (const id of ["novel","story"]) {
    let last=0;
    for (let i=0; i<=sofaTakes[id].duration*60; i++) {
      const s=sofaAction(id,i/60);
      assert.ok(s.turn>=last && s.turn<=1);
      if (s.turn>0 && s.turn<1) {
        assert.equal(s.point,0);
        assert.equal(s.pageHand,1);
      }
      const [u,v,h]=pageCorner(s.turn);
      const corner=onSurface(s,u,v,h);
      assert.ok(Math.abs(distance(s.center,corner)-Math.hypot(u,v,h))<1e-7);
      last=s.turn;
    }
    assert.equal(last,1);
  }
  assert.ok(pageCorner(0)[0]>0 && pageCorner(1)[0]<0 && pageCorner(.5)[2]>.14);
});

test("Phone cues distinguish the shared photo, typing and the timed shutter", () => {
  assert.equal(sample("photo",3.8,0).hands[0].extend,1);
  assert.equal(sample("reply",3.8,1).hands[0].extend,1);
  assert.equal(sofaAction("selfie",3.5).frame,1);
  assert.equal(sofaAction("reply",3.5).share,0);
  assert.equal(sofaAction("photo",3.5).share,1);
});
