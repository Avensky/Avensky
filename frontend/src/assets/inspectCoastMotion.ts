import type { Group } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetReleaseId, assetUrl } from "./runtimeAssets";
import { deliveryModels, verifyStagingGlb } from "./fleetDeliveryCheck";
import { disposeVehicleAsset } from "../game/preview/disposeVehicleAsset";
import { prepareVillager } from "../game/characters/villagerModel";
import { createHubVehicleRig, type HubVehicleRig } from "../game/hub/hubVehicleRig";
import { replayCoastMotion } from "./coastMotionReplay";
import { assembleCoast } from "../vehicles/tools/coastBody";
import { vehicleModelUrl } from "../vehicles/assetCatalog";

type Report = (step: string) => void;
type Kit = ReturnType<typeof assembleCoast>;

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
      const url = female ? __VILLAGER_MODEL_URL__ : __ROOK_MODEL_URL__;
      if (!url) throw Error("Character missing from release");
      const source = (await loader.loadAsync(assetUrl(url))).scene;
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
              samples += replayCoastMotion(model.root, rig, kit, side, kind, message => report(step + " · " + message));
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
