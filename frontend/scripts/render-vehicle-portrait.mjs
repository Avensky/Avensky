// Browser half of the private, offline roster builder. No world or account state.
import { prepareParkedTires } from '../src/vehicles/tools/packedRoadWheels.ts';
import { hasStockRubber } from "../src/vehicles/tools/stockRubber.ts";
import { ACESFilmicToneMapping, Box3, DirectionalLight, Group, HemisphereLight, PMREMGenerator,
  Scene, Vector3, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { embeddedTextureImages } from '../src/assets/embeddedTextureImages.ts';
import { prepareVehicleVisual } from '../src/vehicles/tools/vehicleMaterials.ts';
import { applyWindowTone, DEFAULT_WINDOW_TONE } from '../src/game/preview/windowTones.ts';
import { applyShowroomHighlights, applyShowroomPaint, prepareGarageVehiclePaint } from '../src/game/preview/garageVehiclePaint.ts';
import { prepareHarborRib } from '../src/vehicles/harborRibModel.ts';
import { roadMetadata, stagingTestVehicle } from '../src/vehicles/stagingTestVehicles.ts';
import { prepareTrialSurfaces } from '../src/vehicles/tools/trialSurfaces.ts';
import { prepareWorkshopHubs } from '../src/vehicles/tools/workshopHubs.ts';
import { fitParkedPandem, pandemId } from '../src/vehicles/tools/pandemWheels.ts';
import { fitBajaCoilovers } from '../src/vehicles/tools/bajaWheels.ts';
import { fitMiataCabin } from '../src/vehicles/tools/miataCabin.ts';
import { fitMiataBody } from '../src/vehicles/tools/miataBody.ts';
import { isMiata } from '../src/vehicles/miataBase.ts';
import { fitFleetPopups } from '../src/vehicles/tools/fleetPopups.ts';
import { fitWreckerPaint } from '../src/vehicles/tools/wreckerPaint.ts';
import { fitWreckerBumper } from '../src/vehicles/tools/wreckerBumper.ts';
import { mountRecoveryBar } from '../src/vehicles/tools/wreckerBar.ts';
import { garageAlloy } from '../src/game/preview/garageAlloy.ts';
import { vehiclePortraitCamera, vehiclePortraitForwardYaw, VEHICLE_PORTRAIT } from '../src/game/preview/vehiclePortraitCamera.ts';
import { disposeVehicleAsset } from '../src/game/preview/disposeVehicleAsset.ts';

const renderer = new WebGLRenderer({alpha:true, antialias:true, preserveDrawingBuffer:true});
// A valid frame and nonzero triangle count can still hide a failed wheel
// shader. Abort this bake before a partial vehicle reaches the manifest.
renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
  throw Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)].join('\n'));
};
renderer.setSize(VEHICLE_PORTRAIT.width, VEHICLE_PORTRAIT.height);
renderer.toneMapping = ACESFilmicToneMapping;
const scene = new Scene();
const room = new RoomEnvironment();
const pmrem = new PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(room, .035, .1, 100, {size: 64}).texture;
room.dispose();
pmrem.dispose();
const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/').setWorkerLimit(1))
  .setMeshoptDecoder(MeshoptDecoder).register(embeddedTextureImages);
scene.add(new HemisphereLight(0xe1f0ff, 0x614936, 1.22));
for (const [color, power, x, y, z] of [
  [0xfff3e1, 2.1, 4, 7, 6], [0xc9e6ff, 3.1, -2, 5, -6], [0xb4dfff, .82, -6, 3, 2],
]) {
  const key = new DirectionalLight(color, power);
  key.position.set(x, y, z);
  scene.add(key);
}

export async function portrait({id, model, exposure, trophy}) {
  const data = await (await fetch('/source.glb')).arrayBuffer();
  const source = (await loader.parseAsync(data, '')).scene;
  const craft = stagingTestVehicle(id);
  const prepared = model ? prepareVehicleVisual(source, model) : undefined;
  const root = id === 'stage-harbor-rib' ? prepareHarborRib(source) : prepared?.root ?? source;
  const pivot = new Group();
  let releaseSurfaces;
  try {
    if (prepared) {
      prepareGarageVehiclePaint(root, model);
      applyShowroomPaint(root, model, 'factory');
      applyShowroomHighlights(root, .45, 'gloss', .38, model);
      applyWindowTone(prepared.glassMaterials, DEFAULT_WINDOW_TONE);
    } else if (!craft || craft.motion === 'ground') {
      prepareParkedTires(root,id);
      if (id === 'stage-supra-1998') prepareWorkshopHubs(root, 'supra-1998');
      if (id === pandemId) fitParkedPandem(root);
      if (trophy) fitBajaCoilovers(root);
      releaseSurfaces = prepareTrialSurfaces(id,root);
      if (fitFleetPopups(id,root,()=>{}) && isMiata(id)) {
        fitMiataCabin(id,root);
        fitMiataBody(root);
      }
      const road = roadMetadata.get(id);
      if (craft) garageAlloy(root, craft, road && road.kind !== 'Motorcycle' ? {value:1} : undefined);
      if (id === 'review-w09-wrecker' || id === 'review-w09-trx-recovery') {
        fitWreckerPaint(root);
        if (id === 'review-w09-wrecker') fitWreckerBumper(root);
        mountRecoveryBar(root);
      }
    }
    const box = new Box3().setFromObject(root,true);
    const center = box.getCenter(new Vector3());
    if (box.isEmpty() || !Number.isFinite(center.length())) throw Error('Missing geometry on '+id);
    root.position.sub(center);
    pivot.add(root);
    scene.add(pivot);
    const direction = vehiclePortraitForwardYaw(model ?? id, craft?.transform?.yaw);
    const camera = vehiclePortraitCamera(box.translate(center.negate()), direction);
    renderer.toneMappingExposure = exposure ?? .82;
    renderer.render(scene,camera);
    let rubberMeshes = 0;
    root.traverse(mesh => { if (mesh.isMesh && hasStockRubber(mesh)) rubberMeshes++; });
    const stats = {rubberMeshes, yaw:direction, triangles:renderer.info.render.triangles, motion:craft?.motion};
    if (renderer.getContext().isContextLost() || !stats.triangles) throw Error('No draw for '+id);
    return {...stats, image:renderer.domElement.toDataURL('image/png').split(',')[1]};
  } finally {
    scene.remove(pivot);
    releaseSurfaces?.();
    prepared?.dispose();
    disposeVehicleAsset(source);
  }
}
