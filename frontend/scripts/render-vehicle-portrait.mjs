// Browser half of the offline portrait builder. No canvas is mounted in the game.
import {
  ACESFilmicToneMapping, Box3, DirectionalLight, Group, HemisphereLight, OrthographicCamera,
  PMREMGenerator, Scene, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { prepareHarborRib } from "../src/vehicles/harborRibModel.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { prepareGarageVehiclePaint, applyShowroomHighlights, applyShowroomPaint } from "../src/game/preview/garageVehiclePaint.ts";
import { applyWindowTone, DEFAULT_WINDOW_TONE } from "../src/game/preview/windowTones.ts";
import { fleetMiniature } from "../src/game/preview/fleetMiniature.ts";
import { disposeVehicleAsset } from "../src/game/preview/disposeVehicleAsset.ts";

const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(1024, 840);
renderer.toneMapping = ACESFilmicToneMapping;
const scene = new Scene();
const room = new RoomEnvironment();
const pmrem = new PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(room, .035).texture;
room.dispose();
pmrem.dispose();
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath("/draco/"));
scene.add(new HemisphereLight(0xe1f0ff, 0x614936, 1.22));
for (const [color, power, x, y, z] of [
  [0xfff3e1, 2.1, 4, 7, 6], [0xc9e6ff, 3.1, -2, 5, -6], [0xb4dfff, .82, -6, 3, 2],
]) {
  const light = new DirectionalLight(color, power);
  light.position.set(x, y, z);
  scene.add(light);
}

export async function portrait({ id, model, url, craft, angle, elevation, exposure }) {
  const source = url ? (await loader.loadAsync(url)).scene : fleetMiniature(craft);
  const prepared = model && (!craft || craft.motion === "ground") ? prepareVehicleVisual(source, model) : null;
  const body = id === "stage-harbor-rib" ? prepareHarborRib(source) : prepared?.root ?? source;
  const pivot = new Group();
  try {
    if (prepared) {
      prepareGarageVehiclePaint(body, model);
      applyShowroomPaint(body, model, "factory");
      applyShowroomHighlights(body, .45, "gloss", .38, model);
      applyWindowTone(prepared.glassMaterials, DEFAULT_WINDOW_TONE);
    }
    // Some untextured exports have a uniform pure-white surface. Preserve
    // modeled detail at thumbnail scale under the studio key and rim lights.
    if (model && craft && !prepared) {
      body.traverse(object => {
        if (!object.isMesh) return;
        for (const m of [object.material].flat()) {
          if (m.map || !m.color || m.transparent || Math.min(m.color.r, m.color.g, m.color.b) < .9) continue;
          m.color.setHex(craft.motion === "drone" ? 0x7eabc7 : 0x98aab9);
          m.roughness = .47;
          m.metalness = .35;
        }
      });
    }
    const bounds = new Box3().setFromObject(body, true);
    const size = bounds.getSize(new Vector3());
    body.position.sub(bounds.getCenter(new Vector3()));
    pivot.add(body);
    pivot.scale.setScalar(4.2 / size.length());
    pivot.rotation.y = angle * Math.PI / 180;
    scene.add(pivot);
    const camera = new OrthographicCamera(-2.56, 2.56, 2.1, -2.1, .1, 40);
    camera.position.set(0, 10 * Math.tan(elevation * Math.PI / 180), 10);
    camera.lookAt(0, 0, 0);
    renderer.toneMappingExposure = exposure;
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/png").split(",")[1];
  } finally {
    scene.remove(pivot);
    prepared?.dispose();
    disposeVehicleAsset(source);
  }
}
