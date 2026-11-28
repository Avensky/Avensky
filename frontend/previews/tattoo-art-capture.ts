// Offline preview recipe. Materialize the existing female portrait and
// gothic-02.mobile.glb, then run scripts/build-wardrobe-pieces.mjs to provide
// vesper-body.glb. Start Vite and open /previews/tattoo-art-capture.html.
// The download links save the two 384 × 288 WebPs used by TattooPreview.
// Only these raster crops ship; this page is not a production build entry.
import { ACESFilmicToneMapping, DirectionalLight, HemisphereLight, Mesh, OrthographicCamera, Scene, Vector3, WebGLRenderer } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { prepareBodyTattoo } from "../src/game/characters/bodyTattoo";
import type { SkinnedMesh } from "three";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const [{scene: actor}, {scene: donor}] = await Promise.all([
  loader.loadAsync("/models/characters/villagers/villager-female/villager-female.portrait.glb"),
  loader.loadAsync("/models/characters/female/wardrobe/vesper-body.glb"),
]);
const stock = actor.getObjectByName("BODY_OUTFIT_CUT") as SkinnedMesh;
const body = donor.getObjectByName("BODY_WARDROBE") as SkinnedMesh;
body.material = (Array.isArray(stock.material) ? stock.material[0] : stock.material).clone();
donor.traverse(part => { if (part instanceof Mesh) part.visible = part === body; });
donor.updateMatrixWorld(true);
const shoulder = body.skeleton.bones.find(bone => bone.name === "upperarm_l")!.getWorldPosition(new Vector3());
const elbow = body.skeleton.bones.find(bone => bone.name === "lowerarm_l")!.getWorldPosition(new Vector3());
const target = shoulder.clone().lerp(elbow, .45);
const length = shoulder.distanceTo(elbow);
// Rear shoulder crop keeps the outer arm and shoulder clear, without
// bringing the chest or an outfit's collar into this feature thumbnail.
const direction = new Vector3(0, .07, -1).normalize();
const halfHeight = length * .62;
const camera = new OrthographicCamera(-halfHeight*4/3, halfHeight*4/3, halfHeight, -halfHeight, .001, 10);
camera.position.copy(target).addScaledVector(direction, 1.0);
camera.lookAt(target);
camera.updateProjectionMatrix();
const scene = new Scene();
scene.add(donor);
const key = new DirectionalLight(0xffedda, 2.2);
key.position.copy(target).add(new Vector3(-.2, 1, 2));
const fill = new DirectionalLight(0xd6dfff, .8);
fill.position.copy(target).add(new Vector3(1, .5, -1));
scene.add(key, fill, new HemisphereLight(0xfff4e4, 0x65594b, 1.6));
const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(384, 288);
renderer.toneMapping = ACESFilmicToneMapping;
renderer.setClearColor(0, 0);
document.body.append(renderer.domElement);
const setTattoo = prepareBodyTattoo(body);
if (!setTattoo) throw Error("The reference actor cannot render upper-arm tattoos.");
const pictures: Record<string, string> = {};
for (const style of ["none", "twin-band"]) {
  setTattoo(style);
  renderer.render(scene, camera);
  pictures[style] = renderer.domElement.toDataURL("image/webp", .90);
  const download = document.createElement("a");
  download.href = pictures[style];
  download.download = `tattoo-${style}.webp`;
  download.textContent = style === "none" ? "Download bare arm" : "Download twin bands";
  download.style.cssText = "display:inline-block;margin:12px;padding:8px;color:#fff";
  document.body.append(download);
}
Object.assign(window, { tattooPictures: pictures, tattooCapture: { shoulder: shoulder.toArray(), elbow: elbow.toArray(), target: target.toArray() } });
