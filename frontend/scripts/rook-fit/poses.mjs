// Offline only. Use the same prepared actor, gait compiler and vehicle IK as the game.
import { AnimationMixer, Vector3 } from "three";
import {
  createHubCharacterEmotes,
  createHubCharacterMotion,
  measureHubGait,
} from "../../src/game/hub/hubCharacterMotion";
import { buildEmoteClips } from "../../src/game/characters/garageEmotes";
import {
  createHubVehiclePerformance,
  HUB_ENTER_SECONDS,
  HUB_EXIT_SECONDS,
} from "../../src/game/hub/hubVehiclePerformance";
import { prepareLocalHeroSeat } from "../../src/vehicles/drivers/localHeroSeat";

// Measure before any offline cloth correction. These are joint distances,
// independent of hidden body masks and of which vest is being reviewed.
export function reachSample(root, handle, tick) {
  const local = (node) => root.worldToLocal(node.getWorldPosition(new Vector3()));
  const joint = (name) => local(root.getObjectByName(name));
  const spine = joint("spine_02"),
    wrist = joint("hand_l"),
    elbow = joint("lowerarm_l");
  const knuckle = joint("middle_01_l");
  return {
    tick,
    gripGapM: knuckle.distanceTo(local(handle)),
    wristAxisM: Math.hypot(wrist.x - spine.x, wrist.z - spine.z),
    armAxisM: Math.min(
      ...[elbow, wrist, knuckle, elbow.clone().lerp(wrist, 0.5)].map((p) => Math.hypot(p.x - spine.x, p.z - spine.z)),
    ),
    feetWorld: ["foot_l", "foot_r"].map((name) => root.getObjectByName(name).getWorldPosition(new Vector3()).toArray()),
  };
}

export function* samplePoses(root, rig, checkTransition) {
  const parent = root.parent;
  const gait = createHubCharacterEmotes(measureHubGait(root)).filter((e) =>
    ["hub-idle", "hub-walk", "hub-run"].includes(e.id),
  );
  // No standalone hub crouch on this branch. Exercise planted-foot IK on the live rig.
  const crouch = {
    id: "crouch-probe",
    name: "Crouch stress test",
    duration: 2,
    keys: Array.from({ length: 33 }, (_, i) => {
      const x = Math.sin((i * Math.PI) / 32) ** 2;
      return [
        i / 32,
        {
          rise: -0.36 * x,
          travel: -0.14 * x,
          torso: [0.48 * x, 0, 0],
          head: [-0.24 * x, 0, 0],
          left: [
            [0.22, -1, 0.26 * x],
            [0.2, -0.8, 0.8 * x],
          ],
          right: [
            [-0.22, -1, 0.26 * x],
            [-0.2, -0.8, 0.8 * x],
          ],
        },
      ];
    }),
  };
  const mixer = new AnimationMixer(root);
  for (const clip of buildEmoteClips(root, [...gait, crouch])) {
    const kind = clip.name.split(" ")[0].replace("hub-", "");
    const action = mixer.clipAction(clip).play();
    const samples = kind === "idle" ? 1 : kind === "crouch-probe" ? 8 : 16;
    for (let i = 0; i < samples; i++) {
      mixer.setTime((i / samples) * clip.duration);
      yield [kind, i / samples];
    }
    action.stop();
  }
  mixer.uncacheRoot(root);
  const seat = prepareLocalHeroSeat(root, "brz");
  if (!seat) throw Error("Missing BRZ seat or driver joints");
  yield ["sit", 0];
  for (let i = -8; i <= 8; i++) {
    seat.update(false, i / 8);
    yield ["steer", i / 8];
  }
  seat.stop();
  const stance = [1.44, 0.025, -0.65],
    yaw = -0.59;
  parent.position.fromArray(stance);
  parent.rotation.y = yaw;
  parent.updateMatrixWorld(true);
  const motion = createHubCharacterMotion(root);
  for (const kind of ["enter", "exit"]) {
    const transition = { vehicle: "brz", kind, side: 1, stance, yaw };
    const actor = { id: "fit", feet: stance, yaw, speed: 0, grounded: true };
    const playback = createHubVehiclePerformance(root, rig, transition, actor, motion);
    if (!playback || !rig.door(1)?.handle || !rig.door(1)?.interiorHandle) throw Error("Incomplete BRZ door");
    const trace = [];
    const duration = kind === "enter" ? HUB_ENTER_SECONDS : HUB_EXIT_SECONDS;
    for (let tick = 0; tick <= Math.round(duration * 60); tick++) {
      playback.sample(tick / 60, 1 / 60);
      if (kind === "enter" && tick >= 39 && tick <= 114) trace.push(reachSample(root, rig.door(1).handle, tick));
      // The glass can pass through a cuff between two garment samples.
      const nearDoor = kind === "enter" ? tick >= 59 && tick <= 110 : tick >= 256 && tick <= 308;
      checkTransition?.(tick, nearDoor);
      if (tick % 12 === 0 || tick === Math.round(duration * 60)) yield [kind, tick / 60, trace.splice(0)];
    }
    playback.stop();
  }
  motion.dispose();
  parent.position.set(0, 0, 0);
  parent.rotation.y = 0;
}
