import { createRoot } from "react-dom/client";
import { Canvas } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { GeographicCityView } from "./GeographicCityView";
import { useWorldStore, type MapSnapshot } from "../src/store/world/worldStore";
import { useNetworkStore } from "../src/store/session/networkStore";
import { useEditorPreferences } from "../src/worldBuilder/state/editorPreferences";
import { useRenderSettingsStore } from "../src/store/presentation/renderSettingsStore";
import { installCityModels } from "../src/worldBuilder/models/triCityArt";
import frame from "../src/worldBuilder/generation/miniSanDiegoFrame.json";
import { compassKeys, compassStation, describeStation, readCompass, type CameraStation } from "../src/worldBuilder/generation/geographicCamera";
import type { V3 } from "../src/worldBuilder/document/layoutDocument";

useGLTF.setDecoderPath("/draco/");

const stations: Record<string, CameraStation> = {
  market: { eye: [-48, 4.9, 44.5], target: [-185, 5.5, 20] },
  sunset: { eye: [-933, 91, -1660], target: [-1600, 81, -1550] },
  east: { eye: [-200, 102, 110], target: [2600, 154, -650] },
  bay: { eye: [-375, 71, 195], target: [70, 22, -70] },
};
const url = new URL(location.href);
// Local files can update their fragment in place. Hosted views use ordinary query links.
const fileView = url.protocol === "file:";
function cameraParams() {
  return fileView && url.hash ? new URLSearchParams(url.hash.slice(1)) : new URLSearchParams(url.search);
}
const params = cameraParams();
const mapId = params.get("map") || "mini_san_diego";

const controls = document.querySelector<HTMLDetailsElement>("#camera")!;
const info = document.querySelector<HTMLOutputElement>("#status")!;
const form = document.querySelector<HTMLFormElement>("#compass")!;
const preset = document.querySelector<HTMLSelectElement>("#view")!;
const picker = document.querySelector<HTMLInputElement>("#art")!;
const field = (key: string) => form.elements.namedItem(key) as HTMLInputElement;
controls.hidden = params.has("clean");
picker.onchange = async () => {
  try {
    picker.disabled = true;
    info.textContent = "Verifying model files…";
    const message = await installCityModels(Array.from(picker.files || []));
    info.textContent = message || "Import complete";
  } catch (error) {
    info.textContent = error instanceof Error ? error.message : "Could not import the selected city art.";
  } finally {
    picker.value = "";
    picker.disabled = false;
  }
};

document.querySelector<HTMLButtonElement>("#copy")!.onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    info.textContent = "View link copied.";
  } catch {
    info.textContent = "Copy the view link from the address bar.";
  }
};

function vectorParam(name: string, fallback: V3): V3 {
  const fields = params.get(name)?.split(",");
  if (fields?.length !== 3 || fields.some(v => !v.trim())) return fallback;
  const [x, y, z] = fields.map(Number);
  return [x, y, z].every(Number.isFinite) ? [x, y, z] : fallback;
}

async function start() {
  if (!/^[a-z0-9_-]+$/.test(mapId)) throw Error("Invalid map identifier.");
  const result = await fetch("/world-builder/" + mapId + "_colliders.json");
  if (!result.ok) throw Error("The installed map could not be loaded.");
  const map: MapSnapshot = await result.json();
  const layout = map.authored_layout;
  if (!layout) throw Error("Choose a map with an authored layout to preview it.");
  const surveyed = map.map_id === "mini_san_diego";
  const view = params.get("view") || "market";
  let name = surveyed && Object.hasOwn(stations, view) ? view : "market";
  const [x, y, z] = layout.spawns?.[0]?.position ?? [0, map.surface?.road_y ?? 0, 0];
  const initial = surveyed ? stations[name] : { eye: [x - 18, y + 8, z + 25] as V3, target: [x, y + 1, z] as V3 };
  let station = { eye: vectorParam("eye", initial.eye), target: vectorParam("target", initial.target) };
  if (params.has("eye") || params.has("target")) name = "custom";
  if (surveyed) {
    try {
      const position = readCompass(params);
      if (position) {
        station = compassStation(frame, layout.objects, position);
        name = "custom";
      }
    } catch (error) {
      controls.open = true;
      controls.hidden = false;
      info.textContent = error instanceof Error ? error.message : "Invalid geographic camera link.";
    }
  } else {
    form.hidden = true;
    document.getElementById("preset")!.hidden = true;
    info.textContent = "This map uses local coordinates. Position the camera with eye and target in the URL.";
  }

  useWorldStore.setState({ map });
  useEditorPreferences.setState({ detail: "high" });
  useRenderSettingsStore.setState({ cityQuality: "balanced", cityViewDistance: "auto" });
  const seconds = Number(params.get("time") || 0);
  if (!Number.isFinite(seconds)) throw Error("Choose a finite simulation time.");
  useNetworkStore.setState({ snapshot: { tick: Math.round(seconds * 60), simulation_time_s: seconds, entities: [] } });
  const fov = Number(params.get("fov") || 55);
  const camera = { position: station.eye, near: .15, far: 6500, fov: Number.isFinite(fov) && fov > 0 && fov < 179 ? fov : 55 };
  const root = createRoot(document.querySelector("main")!);
  function show(next: CameraStation, selected: string) {
    preset.value = selected;
    if (surveyed) {
      const values = describeStation(frame, layout!.objects, next);
      for (const key of compassKeys) {
        const precision = key === "lat" || key === "lon" ? 9 : 5;
        field(key).value = Number.isFinite(values[key]) ? String(+values[key].toFixed(precision)) : "";
      }
    }
    root.render(<Canvas dpr={1} gl={{ antialias: true, preserveDrawingBuffer: true }} camera={camera}>
      <GeographicCityView map={map} eye={next.eye} target={next.target} />
    </Canvas>);
  }
  function updateUrl(next: URLSearchParams) {
    if (fileView) url.hash = next.toString();
    else url.search = next.toString();
    history.replaceState(null, "", url);
    info.textContent = "";
  }
  function clearCameraParams() {
    const next = cameraParams();
    for (const key of [...compassKeys, "eye", "target", "view"]) next.delete(key);
    return next;
  }
  preset.onchange = () => {
    if (!Object.hasOwn(stations, preset.value)) return;
    const next = clearCameraParams();
    next.set("view", preset.value);
    updateUrl(next);
    show(stations[preset.value], preset.value);
  };
  form.onsubmit = event => {
    event.preventDefault();
    const next = clearCameraParams();
    for (const key of compassKeys) next.set(key, field(key).value);
    try {
      const position = readCompass(next)!;
      const custom = compassStation(frame, layout.objects, position);
      updateUrl(next);
      show(custom, "custom");
    } catch (error) {
      info.textContent = error instanceof Error ? error.message : "Could not position the camera.";
    }
  };
  show(station, name);
}
start().catch(error => { document.querySelector("main")!.textContent = error.message; controls.hidden = true; });
