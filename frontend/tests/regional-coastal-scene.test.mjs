import test from "node:test";
import assert from "node:assert/strict";
import { coastalScene } from "../src/world/coastalScene.ts";

test("relief updates only on movement or a sector change and never owns a road", async () => {
  for (const distant of [false, true]) {
    const signal = new AbortController(), sectors = new Map(), positions = [], shown = [];
    let disposed = 0;
    const load = async () => (x, z, snapshot, far) => {
      assert.deepEqual([...snapshot], [...sectors.values()]);
      assert.equal(far, distant);
      positions.push([x, z]);
      return [{layer:5,geometry:{dispose(){ disposed++; }}}];
    };
    const scene = coastalScene(signal.signal, sectors, distant ? (k,v) => shown.push([k,v.length]) : undefined, load);
    await Promise.resolve();
    scene.tick(1, 2, 0);
    assert.equal(scene.current().length,0);
    const native = [{layer:2}];
    sectors.set("road", native);
    scene.tick(1,2,1);
    scene.tick(30,9,250);
    scene.tick(34,9,251);
    scene.invalidate();
    scene.tick(34,9,252);
    scene.tick(34,9,451);
    assert.deepEqual(positions, [[0,0],[64,0],[64,0]]);
    assert.deepEqual([...sectors.values()], [native]);
    assert.equal(disposed,2);
    signal.abort();
    scene.tick(80,9,800);
    assert.equal(disposed,3);
    assert.equal(scene.current().length,0);
    if (distant) assert.deepEqual(shown.at(-1),["coastal-relief",0]);
  }
});
