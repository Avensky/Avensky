import { useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useThree } from "@react-three/fiber";
import type { Mesh, MeshStandardMaterial } from "three";
import { AuthoredWorld } from "../src/world/AuthoredWorld";
import { WorldAtmosphere } from "../src/world/WorldAtmosphere";
import { useWorldStore, type MapSnapshot } from "../src/store/world/worldStore";
import { useNetworkStore } from "../src/store/session/networkStore";
import { useEditorPreferences } from "../src/worldBuilder/state/editorPreferences";
import { useRenderSettingsStore } from "../src/store/presentation/renderSettingsStore";
import { installCityModels } from "../src/worldBuilder/models/triCityArt";
import type { V3 } from "../src/worldBuilder/document/layoutDocument";

const params = new URLSearchParams(location.search);
const mapId = params.get("map") || "mini_san_diego";
const stations: Record<string, [V3, V3]> = {
  market: [[-48, 4.9, 44.5], [-185, 5.5, 20]],
  sunset: [[-933, 91, -1660], [-1600, 81, -1550]],
  east: [[-200, 102, 110], [2600, 154, -650]],
  bay: [[-375, 71, 195], [70, 22, -70]],
};
const station = stations[params.get("view") || "market"] || stations.market;

function vectorParam(name: string, fallback: V3): V3 {
  const values = params.get(name)?.split(",").map(Number);
  return values?.length === 3 && values.every(Number.isFinite) ? [values[0], values[1], values[2]] : fallback;
}

const eye = vectorParam("eye", station[0]);
const target = vectorParam("target", station[1]);
const picker = document.querySelector<HTMLInputElement>("input")!;
const info = document.querySelector<HTMLSpanElement>("#status")!;
picker.onchange = async () => {
  try {
    await installCityModels(Array.from(picker.files || []));
    info.textContent = "Import complete";
  } catch (error) {
    info.textContent = error instanceof Error ? error.message : "Could not import the selected city art.";
  }
};
if (params.has("clean")) document.getElementById("kit")!.hidden = true;

function View({ map }: { map: MapSnapshot }) {
  const { camera, scene, gl } = useThree();
  useLayoutEffect(() => {
    function renderStation(position: V3, lookAt: V3) {
      camera.position.fromArray(position);
      camera.lookAt(...lookAt);
      camera.updateMatrixWorld();
    }
    renderStation(eye, target);
    Object.assign(window, {
      renderStation,
      captureCity: () => {
        gl.render(scene, camera);
        return gl.domElement.toDataURL("image/png");
      },
      cityFrame: () => {
        const ground = scene.getObjectByName("mini-san-diego-survey") as Mesh | undefined;
        return {
          calls: gl.info.render.calls, triangles: gl.info.render.triangles, eye: camera.position.toArray(),
          imageryReady: !!(ground?.material as MeshStandardMaterial | undefined)?.map?.image,
        };
      },
    });
  }, [camera, scene, gl]);
  return <>
    <WorldAtmosphere preset={map.sky ?? "foggy_day"} shadows={false} detailedReflections />
    <AuthoredWorld layout={map.authored_layout!} mode="glb" tileX={0} tileZ={0} cell={map.cell} surface={map.surface?.road_y ?? 0} />
  </>;
}

async function start() {
  if (!/^[a-z0-9_-]+$/.test(mapId)) throw new Error("Invalid map identifier.");
  const result = await fetch("/world-builder/" + mapId + "_colliders.json");
  if (!result.ok) throw new Error("Map is missing. Run the map catalog sync.");
  const map: MapSnapshot = await result.json();
  useWorldStore.setState({ map });
  useEditorPreferences.setState({ detail: "high" });
  useRenderSettingsStore.setState({ cityQuality: "balanced", cityViewDistance: "auto" });
  const seconds = Number(params.get("time") || 0);
  useNetworkStore.setState({ snapshot: { tick: Math.round(seconds * 60), simulation_time_s: seconds, entities: [] } });
  createRoot(document.querySelector("main")!).render(
    <Canvas dpr={1} gl={{ antialias: true, preserveDrawingBuffer: true }} camera={{ position: eye, near: .15, far: 6500, fov: Number(params.get("fov") || 55) }}>
      <View map={map} />
    </Canvas>
  );
}
start().catch(error => { document.querySelector("main")!.textContent = error.message; });
