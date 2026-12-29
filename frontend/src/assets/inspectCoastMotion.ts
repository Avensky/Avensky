import { Group, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetReleaseId, assetUrl } from "./runtimeAssets";
import { deliveryModels, verifyStagingGlb } from "./fleetDeliveryCheck";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset";
import { prepareVillager } from "../game/characters/villagerModel";
import { createHubVehicleRig, type HubVehicleRig } from "../game/hub/hubVehicleRig";
import { createHubCharacterMotion } from "../game/hub/hubCharacterMotion";
import { createHubVehiclePerformance, HUB_ENTER_SECONDS, HUB_EXIT_SECONDS } from "../game/hub/hubVehiclePerformance";
import type { HubVehicleTransition } from "../game/hub/hubTransitionStore";
import { assembleCoast, followCoastDoors } from "../vehicles/tools/coastBody";
import { vehicleModelUrl } from "../vehicles/assetCatalog";

type Report = (step: string) => void;
type Kit = ReturnType<typeof assembleCoast>;

// Use the real character, cockpit and hinge controllers without joining a room,
// changing a saved appearance or sending any actor or vehicle input.
function replay(hero: Object3D, rig: HubVehicleRig, kit: Kit, side: 1 | -1,
  kind: "exit" | "enter", report: Report) {
  const ticks = Math.round((kind === "exit" ? HUB_EXIT_SECONDS : HUB_ENTER_SECONDS) * 60);
  const event: HubVehicleTransition = { id: 1, vehicle: "brz", side, kind, start_tick: 0, duration_ticks: ticks,
    stance: [side * 1.44, .025, -.65], yaw: -side * .59, position: [0, 0, 0], rotation: [0, 0, 0, 1] };
  const actor = { id: "driver", feet: event.stance, yaw: event.yaw, grounded: true, speed: 0 };
  const world = new Group(), avatar = new Group();
  world.add(avatar, rig.root, kit.root);
  avatar.add(hero);
  avatar.position.fromArray(event.stance);
  avatar.rotation.y = event.yaw;
  world.updateMatrixWorld(true);
  const moving = kit.doors.find(d => d.side === side);
  const opposite = kit.doors.find(d => d.side !== side);
  const feet = ["foot_l", "foot_r"].map(name => hero.getObjectByName(name));
  const head = hero.getObjectByName("head");
  if (!head || !moving || !opposite || !rig.door(side)) throw Error("Missing rig");
  const point = new Vector3();
  const standing = head.getWorldPosition(point).y;
  const rest = moving.pivot.position.clone();
  const motion = createHubCharacterMotion(hero);
  let play: ReturnType<typeof createHubVehiclePerformance>;
  try {
    play = createHubVehiclePerformance(hero, rig, event, actor, motion);
    if (!play) throw Error("Missing playback");
    let peak = 0;
    for (let frame = 0; frame <= ticks; frame++) {
      play.sample(frame / 60, 1 / 60);
      followCoastDoors(kit.doors, rig.root, rig.hinges);
      const hinge = moving.pivot;
      hinge.updateWorldMatrix(true, false);
      const swing = -side * hinge.rotation.y;
      peak = Math.max(peak, swing);
      if (!hinge.visible || !hinge.matrixWorld.elements.every(Number.isFinite) || swing < 0 ||
          opposite.pivot.rotation.y !== 0 || !Number.isFinite(head.getWorldPosition(point).y)) {
        report("Unexpected panel or driver motion at frame " + frame);
        throw Error();
      }
      if (kind === "exit" && frame === 225 && !feet.every(foot => foot && foot.getWorldPosition(point).x * side > 1)) {
        report("Check both feet before the door closes");
        throw Error();
      }
    }
    if (!(peak > .6) || Math.abs(moving.pivot.rotation.y) > .001 || moving.pivot.position.distanceTo(rest) > .001) {
      report("Check door opening and return to rest");
      throw Error();
    }
    const drop = standing - head.getWorldPosition(point).y;
    if (kind === "enter" ? drop < .2 : Math.abs(drop) > .15) {
      report("Check the final driver pose");
      throw Error();
    }
    return ticks + 1;
  } finally {
    play?.stop();
    motion.dispose();
    followCoastDoors(kit.doors, rig.root, rig.hinges);
    hero.removeFromParent();
    world.clear();
  }
}

export async function inspectCoastMotion(report: Report) {
  const release = assetReleaseId;
  if (!release) throw Error("Missing staging release");
  const decoder = new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(2);
  const loader = new GLTFLoader().setDRACOLoader(decoder).setMeshoptDecoder(MeshoptDecoder);
  const sources: Group[] = [];
  async function component(label: string) {
    report("Verifying " + label);
    const pin = deliveryModels.find(p => p.label === label);
    if (!pin || !release) throw Error("Missing package");
    let scene: Group | undefined;
    await verifyStagingGlb(pin, release, fetch, async bytes => {
      scene = (await loader.parseAsync(bytes, "")).scene;
      sources.push(scene);
    });
    if (!scene) throw Error("Missing scene");
    return scene;
  }
  let kit: Kit | undefined, rig: HubVehicleRig | undefined;
  let samples = 0, runs = 0;
  try {
    kit = assembleCoast(await component("Coast 86 core"), await component("Coast 86 panels"));
    report("Preparing the BRZ cockpit");
    const stock = (await loader.loadAsync(assetUrl(vehicleModelUrl("brz")))).scene;
    sources.push(stock);
    rig = createHubVehicleRig(stock, "brz");
    for (const female of [true, false]) {
      report(female ? "Preparing driver one" : "Preparing driver two");
      const source = (await loader.loadAsync(assetUrl(female ? __VILLAGER_MODEL_URL__ : __ROOK_MODEL_URL__))).scene;
      try {
        const model = prepareVillager(source, { female });
        try {
          for (const variant of [4, 8]) {
            kit.choose(variant, 0);
            for (const side of [1, -1] as const) for (const kind of ["exit", "enter"] as const) {
              const step = [model.root.userData.animationRigName, variant === 4 ? "V1" : "V2",
                side > 0 ? "driver door" : "passenger door", kind].join(" · ");
              report(step);
              await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
              samples += replay(model.root, rig, kit, side, kind, message => report(step + " · " + message));
              runs++;
            }
          }
        } finally { model.dispose(); }
      } finally { disposeVehicleAsset(source); }
    }
    return runs + " replays passed · " + samples + " frames · both drivers, both doors, V1 and V2. Checked motion, foot placement on exit, final pose and door closure.";
  } finally {
    rig?.dispose();
    kit?.dispose();
    sources.forEach(scene => disposeVehicleAsset(scene));
    decoder.dispose();
  }
}
