import { ACESFilmicToneMapping, Box3, DirectionalLight, HemisphereLight, Matrix4, Mesh, OrthographicCamera, Scene, Vector3, WebGLRenderer, type Object3D } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { packExportForUrl } from "./wardrobePack";
import { localHairUrl, restoreHairFile } from "./previewHairFile";
import { assetUrl } from "../../assets/runtimeAssets";
import { acceptsRookModel } from "./rookDorian";
import { waitForAuthoredEyes } from "./authoredEyes";

export async function loadPortraitAsset(loader: GLTFLoader, url: string): Promise<Object3D> {
  const visited = new Set<string>();
  let candidate: string | undefined = url;
  let failure: unknown = new Error("No compatible character portrait is available.");
  while (candidate && !visited.has(candidate)) {
    visited.add(candidate);
    try {
      const file = packExportForUrl(candidate);
      const source = file && await restoreHairFile(file) ? localHairUrl(file) : undefined;
      const scene = (await loader.loadAsync(source ?? assetUrl(candidate))).scene;
      if (!acceptsRookModel(candidate, scene)) throw new Error("The Rook replacement is incomplete.");
      return scene;
    } catch (error) {
      failure = error;
      candidate = __CHARACTER_MODEL_FALLBACKS__[candidate];
    }
  }
  throw failure;
}

/** Frame the chosen skinned meshes. A portrait can retain surrounding clothing in the image. */
export function framePortraitMeshes(root: Object3D, direction: Vector3, include: (part: Mesh) => boolean, { isolate = true, aspect = 1 } = {}) {
  const camera = new OrthographicCamera();
  direction.normalize();
  camera.position.copy(direction);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  root.updateMatrixWorld(true);
  const box = new Box3(), toCamera = new Matrix4(), vertex = new Vector3();
  root.traverseVisible(part => {
    if (!(part instanceof Mesh)) return;
    if (!include(part) || !part.layers.test(camera.layers)) {
      if (isolate) part.layers.disableAll();
      return;
    }
    toCamera.multiplyMatrices(camera.matrixWorldInverse, part.matrixWorld);
    for (let i = 0, count = part.geometry.getAttribute("position").count; i < count; i++) {
      box.expandByPoint(part.getVertexPosition(i, vertex).applyMatrix4(toCamera));
    }
  });
  if (box.isEmpty()) throw Error("The preview contains no visible meshes.");
  const center = box.getCenter(new Vector3()).applyMatrix4(camera.matrixWorld);
  const extent = box.getSize(vertex);
  const half = Math.max(.001, extent.x / aspect, extent.y) * .56;
  const distance = extent.z / 2 + half + .02;
  camera.left = -half * aspect;
  camera.right = half * aspect;
  camera.bottom = -half;
  camera.top = half;
  camera.near = .01;
  camera.far = distance + extent.z / 2 + half;
  camera.position.copy(center).addScaledVector(direction, distance);
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

export async function renderPortraitImage(root: Object3D, camera: OrthographicCamera, size: number | { width: number; height: number }, lighting: "standard" | "hair" = "standard") {
  const scene = new Scene();
  scene.add(root);
  const key = new DirectionalLight(0xffefe1, 2);
  key.position.set(3, 4, 5);
  if (lighting === "hair") {
    // Keep the fringe and braid lit in profile and rear views as well as frontal cuts.
    key.position.applyQuaternion(camera.quaternion);
    const rim = new DirectionalLight(0xffe4cd, 1.35);
    rim.position.set(-3, 3, -2).applyQuaternion(camera.quaternion);
    scene.add(rim);
  }
  scene.add(key, new HemisphereLight(0xe5eeff, 0x73685e, 1.25));
  const { width, height } = typeof size === "number" ? { width: size, height: size } : size;
  const canvas = new OffscreenCanvas(width, height);
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  try {
    renderer.setSize(width, height, false);
    renderer.toneMapping = ACESFilmicToneMapping;
    if (lighting === "hair") renderer.toneMappingExposure = 1.2;
    renderer.setClearColor(0, 0);
    await waitForAuthoredEyes(root);
    renderer.render(scene, camera);
    return await canvas.convertToBlob({ type: "image/webp", quality: .90 });
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
