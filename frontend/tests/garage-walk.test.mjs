import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AnimationMixer, Group, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

test("the garage walk counter-swings the arms, holds the support shoe and lands in the door stance", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { prepareBrzGait } = await vite.ssrLoadModule("/src/game/preview/brzGait.ts");
    const { buildEmoteClips, garageBreathing } = await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    for (const gender of ["male", "female"]) {
      const { scene: driver } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${gender}-rig.json`, "utf8"), "");
      const car = new Group(), stand = new Group();
      car.position.set(1, 0, -4); car.rotation.y = .81;
      car.add(stand); stand.add(driver);
      car.updateMatrixWorld(true);
      const mixer = new AnimationMixer(driver);
      mixer.clipAction(buildEmoteClips(driver, [garageBreathing()])[0]).play(); mixer.update(0);
      const point = name => car.worldToLocal(driver.getObjectByName(name).getWorldPosition(new Vector3()));
      const feet = () => [point("foot_l"), point("foot_r")];
      const chest = driver.getObjectByName("spine_02"), rest = chest.quaternion.clone();
      const length = 1.8, facing = new Vector3(-.56, 0, .83).normalize();
      const gait = prepareBrzGait(driver, car, length, (d, at, heading) => {
        at.set(0, 0, d); heading.set(0, 0, 1);
      }, facing);
      assert.equal(gait.footfall(length), 4, "two passing steps between the shorter start and stop");
      let support = feet()[1], count = 0;
      for (let i = 0; i <= 180; i++) {
        const d = length * i / 180;
        stand.position.z = d;
        stand.rotation.y = Math.atan2(facing.x, facing.z) * Math.max(0, (d - length + .28) / .28);
        gait.sample(d);
        const now = feet();
        assert(now[(count + 1) % 2].distanceTo(support) < .002, `${gender} supporting foot at ${d}`);
        if (count !== gait.footfall(d)) {
          count++;
          support = now[(count + 1) % 2];
          if (count === 2) {
            assert(now[1].z > now[0].z, "right foot leads");
            assert(point("hand_l").z > point("hand_r").z + .10, "left hand counterbalances right foot");
            assert(chest.quaternion.angleTo(rest) > .02, "shoulders turn into the step");
          }
        }
      }
      const landed = feet();
      gait.stop();
      assert(chest.quaternion.angleTo(rest) < .001, "no residual shoulder twist at the door");
      for (const [i, foot] of feet().entries()) assert(foot.distanceTo(landed[i]) < .001, `${gender} handoff`);
    }
  } finally { await vite.close(); }
});
