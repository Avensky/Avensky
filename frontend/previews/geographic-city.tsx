import { advanceCruise, startCruise } from "./scenicTraffic";
import { streetControls } from "../src/worldBuilder/roads/streetControls";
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
import { scenicRoutes, scenicCourse, torreyCoastDrive } from "./scenicDrive";
import type { V3 } from "../src/worldBuilder/document/layoutDocument";

const lenses: Record<string, number> = { terrace: 62, descent: 64, curb: 51, cove: 22, gardens: 43, shoal: 39, pocket: 57, shores: 53, aquarium: 61, campus: 53, torrey: 55, gliderport: 55 };
const stations: Record<string, CameraStation> = {
  interchange: { eye: [-483,21,-658], target: [-424,5,-712] },
  parkway: { eye: [-490,4.08,-703], target: [-419,4,-708] },
  circle: { eye: [-337,17,-683], target: [-301,2.4,-715] },
  campus: { eye: [-895, 26.55, -2309], target: [-873.25, 34.45, -2283.35] },
  torrey: { eye: [-905.898, 36.369, -2269.300], target: [-907.701, 36.572, -2280.150] },
  gliderport: { eye: [-1025, 29.2, -2401.7], target: [-1120, 22, -2450] },
  pocket: { eye: [-1294.1, 6.79, -1849.4], target: [-1259.1, .95, -1858.5] },
  shores: { eye: [-1075, 2.95, -1958.8], target: [-1101, 1.3, -1967.4] },
  aquarium: { eye: [-1010.7, 13.35, -2057.8], target: [-1027.6, 10.3, -2068.3] },
  shoal: { eye: [-1173.3, -1.1, -1884.4], target: [-1177.2, -1.14, -1885.3] },
  gardens: { eye: [-186.5, 3.65, 470.4], target: [-199.0, 1.65, 459.8] },
  cove: { eye: [-1151, 2.25, -1878], target: [-1186, .45, -1895] },
  terrace: { eye: [-1048, 57.66, -1707.3], target: [-1099, 50.55, -1705] },
  descent: { eye: [-1005.6, 59.44, -1682.7], target: [-1085, 53, -1742] },
  curb: { eye: [-50, 4.7, 43.5], target: [-16, 6.8, 63] },
  market: { eye: [-48, 4.9, 44.5], target: [-185, 5.5, 20] },
  sunset: { eye: [-933, 91, -1660], target: [-1600, 81, -1550] },
  east: { eye: [-200, 102, 110], target: [2600, 154, -650] },
  bay: { eye: [-375, 71, 195], target: [70, 22, -70] },
};
async function start(controls: HTMLDetailsElement) {
  useGLTF.setDecoderPath("/draco/");
  const url = new URL(location.href);
  // Local files can update their fragment in place. Hosted views use ordinary query links.
  const fileView = url.protocol === "file:";
  function cameraParams() {
    return fileView && url.hash ? new URLSearchParams(url.hash.slice(1)) : new URLSearchParams(url.search);
  }
  const params = cameraParams();
  const mapId = params.get("map") || "mini_san_diego";

  const info = document.querySelector<HTMLOutputElement>("#status")!;
  const form = document.querySelector<HTMLFormElement>("#compass")!;
  const preset = document.querySelector<HTMLSelectElement>("#view")!;
  const conditions = document.querySelector<HTMLSelectElement>("#conditions")!;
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

  if (!/^[a-z0-9_-]+$/.test(mapId)) throw Error("Invalid map identifier.");
  const result = await fetch("/world-builder/" + mapId + "_colliders.json");
  if (!result.ok) throw Error("The installed map could not be loaded.");
  const map: MapSnapshot = await result.json();
  const layout = map.authored_layout;
  if (!layout) throw Error("Choose a map with an authored layout to preview it.");
  const surveyed = map.map_id === "mini_san_diego";
  const welcome = surveyed && !["view","drive","eye","target","lon","lat"].some(key => params.has(key));
  const view = params.get("view") || (welcome ? "terrace" : "market");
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
  useRenderSettingsStore.setState({ cityQuality: "balanced", cityViewDistance: "auto", reflections: params.get("reflections") !== "off" });
  const initialTimes: Record<string, number> = { interchange: 270, parkway: 270, circle: 270, campus: 1140, torrey: 1140, gliderport: 1140, pocket: 1170, shores: 1140, aquarium: 180, cove: 1140, shoal: 1140, gardens: 270 };
  const seconds = Number(params.get("time") ?? (welcome ? 1170 : initialTimes[name] ?? 0));
  if (!Number.isFinite(seconds)) throw Error("Choose a finite simulation time.");
  const clock = document.querySelector<HTMLInputElement>("#clock")!;
  clock.checked = params.get("clock") === "live" || (!params.has("clock") && !params.has("time") && !params.has("clean"));
  let simulationTime = seconds;
  let sampledAt = performance.now();
  function publishTime() {
    useNetworkStore.setState({ snapshot: { tick: Math.round(simulationTime * 60), simulation_time_s: simulationTime, entities: [] } });
  }
  function setTime(value: number) {
    simulationTime = value;
    sampledAt = performance.now();
    publishTime();
    conditions.value = Array.from(conditions.options).some(o => o.value === String(value)) ? String(value) : "custom";
  }
  setTime(seconds);
  window.setInterval(() => {
    const now = performance.now();
    if (clock.checked && !document.hidden) {
      simulationTime += Math.max(0, Math.min(.5, (now-sampledAt)/1000));
      publishTime();
    }
    sampledAt = now;
  }, 100);
  clock.onchange = () => {
    sampledAt = performance.now();
    const next = cameraParams();
    next.set("clock", clock.checked ? "live" : "held");
    next.set("time", simulationTime.toFixed(2));
    updateUrl(next);
    setTime(simulationTime);
  };
  const requestedLens = Number(params.get("fov"));
  function lens(selected: string) {
    return Number.isFinite(requestedLens) && requestedLens > 0 && requestedLens < 179 ? requestedLens : (lenses[selected] ?? 55);
  }
  const camera = { position: station.eye, near: .15, far: 6500, fov: lens(name) };
  const root = createRoot(document.querySelector("main")!);
  const shadows = document.querySelector<HTMLInputElement>("#shadows")!;
  shadows.checked = params.get("shadows") === "on";
  let activeStation = station;
  let activeView = name;
  function show(next: CameraStation, selected: string) {
    activeStation = next;
    activeView = selected;
    preset.value = selected;
    if (surveyed) {
      const values = describeStation(frame, layout!.objects, next);
      for (const key of compassKeys) {
        const precision = key === "lat" || key === "lon" ? 9 : 5;
        field(key).value = Number.isFinite(values[key]) ? String(+values[key].toFixed(precision)) : "";
      }
    }
    root.render(<Canvas shadows={shadows.checked} dpr={1} gl={{ antialias: true, preserveDrawingBuffer: true }} camera={camera}>
      <GeographicCityView map={map} eye={next.eye} target={next.target} fov={lens(selected)} shadows={shadows.checked} />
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
    if (!next.has("time")) next.set("time", String(seconds));
    if (clock.checked) next.set("clock","live");
    for (const key of [...compassKeys, "eye", "target", "view", "drive", "metres"]) next.delete(key);
    return next;
  }
  const road = document.querySelector<HTMLSelectElement>("#road")!;
  const cruise = document.querySelector<HTMLButtonElement>("#cruise")!;
  const traffic=layout.objects.flatMap(streetControls);
  const routes = scenicRoutes(layout.objects);
  const courses = new Map<string, NonNullable<ReturnType<typeof scenicCourse>>>();
  for (const [id, route] of routes) {
    const path = scenicCourse(route.pieces, undefined, id==="sd-valley-parkway" ? 3.35 : undefined);
    if (!path) continue;
    courses.set(id, path);
    road.add(new Option(route.name, id));
  }
  const coastDrive = torreyCoastDrive(routes, layout.objects);
  if (coastDrive) {
    courses.set("torrey-coast", coastDrive);
    road.add(new Option("La Jolla Shores → UC San Diego → Gliderport", "torrey-coast"), 0);
  }
  function coastStart(selected: string) {
    if (!coastDrive || !["campus", "torrey", "gliderport", "aquarium", "shores"].includes(selected)) return;
    const [x,,z] = stations[selected].eye;
    let closest = 0, distance = Infinity;
    for (let at = 0; at <= coastDrive.length; at += 2) {
      const [roadX,,roadZ] = coastDrive.station(at).eye;
      const gap = Math.hypot(roadX-x, roadZ-z);
      if (gap < distance) { closest = at; distance = gap; }
    }
    return closest;
  }
  const parkwayView=(name:string)=>["interchange","parkway","circle"].includes(name) && courses.has("sd-valley-parkway");
  const startingPlace = coastStart(view);
  const linkedRoad = params.get("drive");
  road.value = linkedRoad && courses.has(linkedRoad) ? linkedRoad : parkwayView(view) ? "sd-valley-parkway" : startingPlace !== undefined ? "torrey-coast" : courses.has("sd-summit") ? "sd-summit" : road.options[0]?.value ?? "";
  document.getElementById("ride")!.hidden = !courses.size;
  let course = courses.get(road.value);
  let metres = Math.min(course?.length ?? 0, Math.max(0, params.has("metres")
    ? Number(params.get("metres")) || 0 : linkedRoad ? 0 : startingPlace ?? 0));
  let animation = 0;
  let driving = false;
  const setStation = (position: CameraStation) => {
    (window as Window & {renderStation?: (eye: V3, target: V3) => void}).renderStation?.(position.eye, position.target);
  };
  function rememberDrive() {
    const next = clearCameraParams();
    next.set("drive", road.value);
    next.set("metres", metres.toFixed(2));
    updateUrl(next);
  }
  function stopDrive(save = true) {
    cancelAnimationFrame(animation);
    if (save && driving && course) {
      rememberDrive();
      show(course.station(metres), "custom");
    }
    driving = false;
    cruise.textContent = course && metres >= course.length ? "Drive again" : metres > 0 ? "Resume drive" : "Drive this road";
  }
  road.onchange = () => {
    stopDrive(false);
    course = courses.get(road.value);
    metres = 0;
    cruise.disabled = !course;
    cruise.textContent = "Drive this road";
    if (course) {
      rememberDrive();
      show(course.station(0), "custom");
    }
  };
  cruise.onclick = () => {
    if (!course) return;
    if (driving) { stopDrive(); return; }
    if (metres >= course.length) metres = 0;
    driving = true;
    cruise.textContent = "Pause drive";
    rememberDrive();
    show(course.station(metres), "custom");
    let last = performance.now();
    const motion=startCruise();
    const frame = (now: number) => {
      if (!course || !driving) return;
      const dt=Math.min(.25,(now-last)/1000), here=course.station(metres);
      const {step,held}=advanceCruise(motion,traffic,here.eye,here.target,simulationTime,dt);
      metres=Math.min(course.length,metres+step);
      info.textContent=held==="stop" ? "Stopped at the sign" : held ?
        (clock.checked ? "Waiting for green" : "Waiting for green · enable Live clock") : "";
      last = now;
      setStation(course.station(metres));
      if (metres >= course.length) { stopDrive(); return; }
      animation = requestAnimationFrame(frame);
    };
    animation = requestAnimationFrame(frame);
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopDrive(); });
  document.querySelector<HTMLButtonElement>("#copy")!.addEventListener("click", () => { if (driving) rememberDrive(); }, { capture: true });
  cruise.disabled = !course;
  if (course && linkedRoad === road.value && !params.has("eye") && !params.has("lon")) {
    station = course.station(metres);
    name = "custom";
    stopDrive();
  }
  shadows.onchange = () => {
    const next = cameraParams();
    if (shadows.checked) next.set("shadows", "on");
    else next.delete("shadows");
    updateUrl(next);
    show(driving && course ? course.station(metres) : activeStation, activeView);
  };
  conditions.onchange = () => {
    const next = cameraParams();
    next.set("time", conditions.value);
    if (clock.checked) next.set("clock", "live");
    updateUrl(next);
    setTime(Number(conditions.value));
  };
  preset.onchange = () => {
    const selected = preset.value;
    if (!Object.hasOwn(stations, selected)) return;
    stopDrive(false);
    const at = coastStart(selected);
    if (at !== undefined) {
      road.value = "torrey-coast";
      course = coastDrive;
    } else if(parkwayView(selected)) {
      road.value="sd-valley-parkway";
      course=courses.get(road.value);
    }
    metres = at ?? 0;
    cruise.textContent = "Drive this road";
    const next = clearCameraParams();
    next.set("view", selected);
    updateUrl(next);
    show(stations[selected], selected);
  };
  form.onsubmit = event => {
    event.preventDefault();
    const next = clearCameraParams();
    for (const key of compassKeys) next.set(key, field(key).value);
    try {
      const position = readCompass(next)!;
      const custom = compassStation(frame, layout.objects, position);
      stopDrive(false);
      metres = 0;
      cruise.textContent = "Drive this road";
      updateUrl(next);
      show(custom, "custom");
    } catch (error) {
      info.textContent = error instanceof Error ? error.message : "Could not position the camera.";
    }
  };
  show(station, name);
}
// The staging build shares modules with the game. Only this preview owns the camera controls.
const preview = document.querySelector<HTMLDetailsElement>("[data-geographic-camera]");
if (preview) start(preview).catch(error => {
  document.querySelector("main")!.textContent = error.message;
  preview.hidden = true;
});
