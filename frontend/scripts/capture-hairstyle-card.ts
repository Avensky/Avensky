import { Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { CHARACTERS, characterAppearance, characterLook, ROOK_ID, VILLAGER_ID } from "../src/game/characters/characterCatalog";
import { prepareHairPortrait } from "../src/game/characters/hairPortraitOutfit";
import { frameHairThumbnail, type HairThumbnailView } from "../src/game/characters/hairThumbnail";
import { renderPortraitImage } from "../src/game/characters/portraitRendering";
import { requiresVillageBonnet } from "../src/game/characters/hairHeadwear";

export async function capture(id: string, mesh: string, yaw: number, view: HairThumbnailView = "front", size = 320, bangs = true, crownBraid = true) {
  const draco = new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(1);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(draco);
  const load = (name: string) => loader.loadAsync("/__hair-input/" + name).then(gltf => gltf.scene);
  try {
    const stock = id === "natural-female" || id === "natural-male";
    const bundled = stock || requiresVillageBonnet(id);
    const [actor, cut] = await Promise.all([load("actor"), bundled ? undefined : load("hair")]);
    const source = cut?.getObjectByName(mesh);
    if (!bundled && !source) throw Error("The private GLB is missing the catalog mesh.");
    const character = CHARACTERS.find(item => item.id === (id === "natural-male" ? ROOK_ID : VILLAGER_ID))!;
    const look = characterLook({ id: character.id, outfit: character.outfits[0].id,
      appearance: { ...characterAppearance(null), hair: stock ? "natural" : id,
        hair_groom: { pieces: {}, thickness: 0, volume: 0, bangs, crown_braid: crownBraid } } })!;
    const model = await prepareHairPortrait(actor, source, look, url => load(url.endsWith("pack7-top-05.glb") ? "top" : "body"));
    try {
      const hair = bundled ? model.root.getObjectByName(id === "natural-male" ? "HAIR_SHORT" : "HAIR_HAIR20") : model.fittedHair;
      if (!hair) throw Error("The selected hair does not bind to the portrait rig.");
      const head = model.root.getObjectByName("head");
      if (yaw && head?.parent) {
        const axis = new Vector3(0, 1, 0).applyQuaternion(head.parent.getWorldQuaternion(new Quaternion()).invert());
        head.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis, yaw * Math.PI / 180));
        model.root.updateMatrixWorld(true);
      }
      const parts = model.hat?.visible ? [hair, model.hat] : [hair];
      const camera = frameHairThumbnail(model.root, parts, model.hat?.visible ? "profile" : view);
      const photo = await renderPortraitImage(model.root, camera, size, "hair");
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.readAsDataURL(photo);
      });
    } finally { model.dispose(); }
  } finally { draco.dispose(); }
}
