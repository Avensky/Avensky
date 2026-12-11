import assert from "node:assert/strict";
import test from "node:test";
import { LineCurve, Vector2 } from "three";
import { descentBudget } from "./fixtures/ysidro-side-budget.mjs";

test("a skew deck exit can exhaust one edge's descent run while the center fits", () => {
  const line = new LineCurve(new Vector2(0,0), new Vector2(40,0));
  const deck = p => p.x <= 20 + 2*p.y ? 2.3 : null;
  for (const offset of [-2,0,2]) {
    const track = descentBudget(line, offset, 400, deck, () => 0);
    assert.ok(Math.abs(track.marginM + 2*offset) < 0.101);
  }
  assert.throws(() => descentBudget(line, 0, 400, deck, () => null), /unsupported port toe/);
});
