import {
  ACESFilmicToneMapping, Box3, Color, DirectionalLight, HemisphereLight,
  LoadingManager, Mesh, PerspectiveCamera, Scene, Texture,
  Vector3, WebGLRenderer,
} from "three";
import type { Object3D } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { gunzipSync } from "fflate";
import { residenceSites } from "../src/worldBuilder/generation/residenceSites";

type HomeAsset = { modelGzip?: string; photo?: string; specs?: [string, string][]; status?: string };
type View = "street" | "garage" | "overhead";
const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const pack: { homes: Record<string, HomeAsset> } = JSON.parse(element("residence-pack").textContent || "null") ?? { homes: {} };
const photo = element<HTMLImageElement>("photo");
const mount = element("canvas-mount");
const picker = element("import").querySelector("input")!;
const files = new Map<string, File>();
const buttons = new Map<string, HTMLButtonElement>();
let site = residenceSites.find(entry => entry.id === "logan_home")!;
let generation = 0;
let house: Object3D | undefined;
let renderer: WebGLRenderer | undefined;
let controls: OrbitControls | undefined;
let view: View = "street";
const scene = new Scene();
const camera = new PerspectiveCamera(40, 1, 0.05, 1500);
const bounds = new Box3();

function draw() { renderer?.render(scene, camera); }

function resize() {
  if (!renderer || !mount.clientWidth || !mount.clientHeight) return;
  renderer.setSize(mount.clientWidth, mount.clientHeight, false);
  camera.aspect = mount.clientWidth / mount.clientHeight;
  camera.updateProjectionMatrix();
  if (house) setView(view);
}
new ResizeObserver(resize).observe(mount);

function prepareScene() {
  if (renderer) return;
  renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  mount.append(renderer.domElement);
  renderer.domElement.setAttribute("aria-label", "Orbit the selected house");
  scene.background = new Color(0xe0e6dd);
  scene.add(new HemisphereLight(0xfff4db, 0x899488, 1.9));
  const sun = new DirectionalLight(0xffedd1, 2.5);
  sun.position.set(5, 10, 7);
  scene.add(sun);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI * 0.498;
  controls.addEventListener("change", draw);
  resize();
}

function setView(preset: View) {
  if (!house || !controls) return;
  view = preset;
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const east = site.residence.front === "east";
  const direction = east ? new Vector3(1, 0.53, 0.65) : new Vector3(0.52, 0.53, 1);
  if (preset === "garage") {
    if (east) { center.x += size.x * 0.30; center.z += size.z * 0.23; }
    else { center.x -= size.x * 0.26; center.z += size.z * 0.23; }
    center.y = bounds.min.y + size.y * 0.18;
    direction.set(east ? 1 : 0.1, 0.26, east ? 0.12 : 1);
  }
  if (preset === "overhead") direction.set(0, 1, 0.001);
  const radius = size.length() / 2;
  const field = Math.min(1, camera.aspect) * Math.tan(camera.fov * Math.PI / 360);
  const distance = (preset === "garage" ? 0.47 : 1.06) * radius / field;
  camera.position.copy(center).addScaledVector(direction.normalize(), distance);
  camera.far = Math.max(150, radius * 35);
  camera.updateProjectionMatrix();
  controls.target.copy(center);
  controls.minDistance = Math.max(0.5, radius * 0.035);
  controls.maxDistance = Math.max(distance * 4, radius * 9);
  controls.update();
  for (const id of ["street", "garage", "overhead"]) {
    element(id).setAttribute("aria-pressed", String(id === preset));
  }
  draw();
}

function disposeHouse(object: Object3D) {
  const textures = new Set<Texture>();
  object.traverse(child => {
    if (!(child instanceof Mesh)) return;
    child.geometry.dispose();
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
      material.dispose();
    }
  });
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
  }
}

function showPhoto(message = "") {
  ++generation;
  if (house) { scene.remove(house); disposeHouse(house); house = undefined; }
  const asset = pack.homes[site.id];
  mount.hidden = true;
  if (asset?.photo) photo.src = asset.photo;
  else photo.removeAttribute("src");
  photo.hidden = !asset?.photo;
  photo.alt = site.residence.name + ", exterior and garage";
  element("empty").hidden = Boolean(asset?.photo);
  for (const id of ["street", "garage", "overhead", "photo-button"]) element(id).hidden = true;
  element("orbit").hidden = false;
  element("orbit").textContent = asset?.modelGzip || files.has(site.id) ? "Explore in 3D" : "Open 3D model";
  element("message").textContent = message;
}

async function loadModel() {
  const file = files.get(site.id);
  const data = pack.homes[site.id]?.modelGzip;
  if (!file && !data) { picker.click(); return; }
  const ticket = ++generation;
  element("message").textContent = "Opening house…";
  element("orbit").hidden = true;
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  try {
    const bytes = file ? await file.arrayBuffer() : gunzipSync(Uint8Array.from(atob(data!), c => c.charCodeAt(0))).buffer as ArrayBuffer;
    if (ticket !== generation) return;
    const manager = new LoadingManager();
    manager.setURLModifier(url => {
      if (url.startsWith("blob:") || url.startsWith("data:")) return url;
      throw new Error("The house model needs to contain its textures.");
    });
    const result = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, "");
    if (ticket !== generation) { disposeHouse(result.scene); return; }
    house = result.scene;
    bounds.setFromObject(house);
    if (bounds.isEmpty()) throw new Error("empty model");
    mount.hidden = false;
    prepareScene();
    scene.add(house);
    resize();
    setView("street");
    photo.hidden = true;
    element("empty").hidden = true;
    element("photo-button").hidden = !pack.homes[site.id]?.photo;
    for (const id of ["street", "garage", "overhead"]) element(id).hidden = false;
    element("message").textContent = "";
  } catch {
    if (ticket === generation) showPhoto("3D could not open. Check WebGL and use a GLB with embedded textures.");
  }
}

function select(id: string) {
  site = residenceSites.find(entry => entry.id === id) ?? residenceSites.find(entry => entry.id === "logan_home")!;
  const home = site.residence;
  const asset = pack.homes[site.id];
  for (const [key, button] of buttons) button.setAttribute("aria-pressed", String(key === site.id));
  for (const [key, value] of Object.entries({
    design: home.design, name: home.name, address: home.street, description: home.description,
    bay: home.garage, checked: asset?.status ?? home.access_status,
  })) element(key).textContent = value;
  const rows = (asset?.specs ?? []).map(([label, value]) => {
    const row = document.createElement("div");
    const metric = document.createElement("span"); metric.textContent = label;
    const detail = document.createElement("strong"); detail.textContent = value;
    row.append(metric, detail);
    return row;
  });
  element("specs").replaceChildren(...rows);
  picker.value = "";
  showPhoto();
}
for (const entry of [...residenceSites].sort((a, b) => Number(b.id === "logan_home") - Number(a.id === "logan_home"))) {
  const button = document.createElement("button");
  button.textContent = entry.residence.name;
  button.onclick = () => { window.location.hash = entry.id; };
  element("houses").append(button);
  buttons.set(entry.id, button);
}
window.addEventListener("hashchange", () => select(window.location.hash.slice(1)));
element("orbit").onclick = loadModel;
element("photo-button").onclick = () => showPhoto();
for (const preset of ["street", "garage", "overhead"] as const) element(preset).onclick = () => setView(preset);
picker.onchange = () => {
  const file = picker.files?.[0];
  if (file) { files.set(site.id, file); showPhoto(); void loadModel(); }
};
select(window.location.hash.slice(1));
