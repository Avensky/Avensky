import { workshopStream } from "./ibWorkshops";
import { ibWorkshopInstallations } from "./regionalSurface";
import { archiveTreeMeshes } from "./palmPlacements.ts";
import { strandBatches } from "./strandFixtures";
import { bayLampBatches } from "./bayLampInstances";
import { createStationFleet } from "./stationFleet";
import { stationCars } from "./palmStation";
import { LoganShuttle } from "./LoganShuttle";
import { createHotelDelLandmark } from "./hotelDelLandmark";
import { createRegionalHorizon } from "./regionalHorizon";
import { bayColors, bayEmission } from "./bayColors";
import { detailPalmMaterials } from "./palmMaterials";
import { vehiclePresentationSeconds } from "../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../store/session/networkStore";
import { useWorldStore } from "../store/world/worldStore";
import { streetLampPower } from "../worldBuilder/scene/streetLampPower";
import { nightAt } from "./nightSky";
import { weatherAt } from "./weather";
import { createPalmSignalCycle } from "./palmSignalCycle";
import { createPalmStreetlights } from "./palmStreetlights";
import { createPalmSigns } from "./palmSigns";
import { createPalmVegetation } from "./palmVegetation";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { admittedSurfaces } from "../reviews/driveFrame";
import { useFrame, useThree } from "@react-three/fiber";
import { bindPrivateSurfaceEntry } from "../game/modes/tools/worldEntryReadiness";
import { useSocialStore } from "../store/social/socialStore";
import { DoubleSide, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from "three";
import { stagingAssetsEnabled } from "../assets/runtimeAssets";
import { requestSocial } from "../net/socialClient";
import type { MapSnapshot } from "../store/world/worldStore";
import { strandFurnitureInstallations, bindPalmInstallation, palmWestInstallations, palmCrossings, privateSurfaceEnabled, matchesRoom, selectSurfacePin, usesCoastalFrame, validManifest, type SurfaceManifest } from "./regionalSurface";
import { readSurface, streamRoadSectors } from "./roadViewSurface";

const pin = import.meta.env.VITE_PRIVATE_REGIONAL_SURFACE_SHA256;

type SectorReady = (x: number, z: number) => boolean;

function Stream({ manifest, readyRef }: { manifest: SurfaceManifest; readyRef: RefObject<SectorReady | null> }) {
  // A 2 km garage camera clips the district across the bay. Extend just
  // the active mixed-room perspective, and return ownership on departure.
  const get = useThree(state => state.get);
  useLayoutEffect(() => {
    const { camera } = get();
    if (!usesCoastalFrame(manifest) || !(camera instanceof PerspectiveCamera) || camera.far >= 3800) return;
    const prior = camera.far;
    camera.far = 3800;
    camera.updateProjectionMatrix();
    return () => {
      if (camera.far === 3800) {
        camera.far = prior;
        camera.updateProjectionMatrix();
      }
    };
  }, [get, manifest]);
  const group = useRef<Group>(null);
  const horizon = useRef<ReturnType<typeof createRegionalHorizon> | null>(null);
  const cameraPosition = useRef(new Vector3());
  const update = useRef<((x: number, z: number) => void) | null>(null);
  useEffect(() => {
    const root = group.current;
    if (!root) return;
    const materials = [new MeshStandardMaterial({color: "#bba984"}),
      new MeshStandardMaterial({color: "#414647", side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}),
      new MeshStandardMaterial({color: "#e9e6cd", roughness: 1, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
      new MeshStandardMaterial({color: "#e4b638", roughness: 1, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
      new MeshStandardMaterial({color: "#989563", roughness: 1}),
      new MeshStandardMaterial({color: "#367a89", roughness: .47}),
      ...bayColors.map(color => new MeshStandardMaterial({
        color, side: DoubleSide, roughness: .88,
        emissive: bayEmission(color), emissiveIntensity: .65,
      }))];
    const shoreWater = materials[5].clone();
    shoreWater.vertexColors = true;
    const releaseDetail = palmCrossings.has(manifest) ? detailPalmMaterials(materials) : undefined;
    const life = new AbortController();
    const signals = palmCrossings.has(manifest) ? createPalmSignalCycle(life.signal) : undefined;
    const lamps = palmCrossings.has(manifest) ? createPalmStreetlights(root,life.signal) : undefined;
    const signs = palmCrossings.has(manifest) ? createPalmSigns(root,life.signal) : undefined;
    const fleet = palmCrossings.has(manifest) ? createStationFleet(root,life.signal) : undefined;
    const planting = palmCrossings.has(manifest) || usesCoastalFrame(manifest)
      ? createPalmVegetation(root,life.signal) : undefined;
    const workshops=ibWorkshopInstallations.has(manifest)?workshopStream(root):undefined;
    const hotel = usesCoastalFrame(manifest) ? createHotelDelLandmark(root) : undefined;
    const loaded = new Map<string, Mesh[]>();
    const fixtures=strandFurnitureInstallations.has(manifest) ? strandBatches(root,materials) : undefined;
    const bayLamps=usesCoastalFrame(manifest) ? bayLampBatches(root,materials) : undefined;
    const road = streamRoadSectors(manifest, life.signal, (key, layers) => {
      if(key==="palm-rainbow")fixtures?.approach(!!layers.length);
      if(key==="coastal-relief") hotel?.replace(cameraPosition.current.x,cameraPosition.current.z,layers);
      if(key==="palm-station") fleet?.replace(key,layers.length?stationCars:[]);
      archiveTreeMeshes(layers);
      planting?.replace(key,layers);
      lamps?.replace(key,layers);
      signals?.replace(key,layers);
      signs?.replace(key,layers);
      for (const mesh of loaded.get(key) ?? []) root.remove(mesh);
      loaded.delete(key);
      if (!layers.length) return;
      const meshes = layers.map(({layer, geometry}) => {
        const material = layer === 6 && geometry.hasAttribute("color") ? shoreWater : materials[layer - 1];
        return new Mesh(geometry, signals?.materialFor(geometry) ?? material);
      });
      root.add(...meshes);
      loaded.set(key, meshes);
    },bayLamps?.replace);
    const mountains = usesCoastalFrame(manifest) ? createRegionalHorizon() : null;
    if (mountains) {
      root.add(mountains.mesh);
      horizon.current = mountains;
    }
    readyRef.current = road.ready;
    let lastUpdate = -Infinity;
    update.current = (x, z) => {
      const now = performance.now();
      if (now - lastUpdate >= 180) {
        lastUpdate = now;
        road.update(x, z);
        workshops?.update(x,z);
        fixtures?.update(x,z);
      }
      fleet?.tick(x,z);
      const snapshot = useNetworkStore.getState().snapshot;
      const time = vehiclePresentationSeconds(snapshot);
      planting?.tick(x,z,now,get().gl,snapshot ? time : undefined);
      if (lamps) {
        signals?.tick(snapshot ? time : NaN);
        fixtures?.tick(snapshot ? time : NaN);
        const map = useWorldStore.getState().map;
        const weather = weatherAt(time,x,z);
        const night = nightAt(map?.sky ?? "starry_night",map?.map_id,time);
        lamps.tick(x,z,now,streetLampPower(night,weather.cloud,weather.fog));
      }
    };
    return () => {
      readyRef.current = null;
      update.current = null;
      if (mountains) {
        horizon.current = null;
        root.remove(mountains.mesh);
        mountains.dispose();
      }
      workshops?.dispose();
      hotel?.dispose();
      life.abort();
      bayLamps?.dispose();
      fixtures?.dispose();
      shoreWater.dispose();
      materials.forEach(material => material.dispose());
      releaseDetail?.();
    };
  }, [get, manifest, readyRef]);
  useFrame(({camera, scene}, delta) => {
    const p = camera.getWorldPosition(cameraPosition.current);
    update.current?.(p.x, p.z);
    horizon.current?.update(p, scene.fog, delta);
  });
  return <>
    <group ref={group} name="reviewed-regional-surface" />
    {palmWestInstallations.has(manifest) && <LoganShuttle manifest={manifest}/>}
  </>;
}

export function PrivateRegionalSurface({ map, visible }: { map: MapSnapshot; visible: boolean }) {
  return privateSurfaceEnabled(map.map_id, visible, stagingAssetsEnabled, pin) ? <AdmittedSurface map={map} /> : null;
}

function AdmittedSurface({ map }: { map: MapSnapshot }) {
  const world = map.combat_world_id, revision = map.map_revision;
  const scene = useThree(state => state.scene);
  const regionalMain = useSocialStore(({ view }) => world != null &&
    view?.regional_world_id === world && view.main_world_id === world);
  const readyRef = useRef<SectorReady | null>(null);
  // null waits for verification or a retry. A different native provider
  // owns its own presentation and has no private road sectors to wait for.
  const [manifest, setManifest] = useState<SurfaceManifest | null | false>(null);
  useLayoutEffect(() => {
    if (!regionalMain || !revision || map.regional_manifest || manifest === false) return;
    return bindPrivateSurfaceEntry(scene, map, (x, z) =>
      manifest?.map_revision === revision && readyRef.current?.(x, z) === true);
  }, [scene, map, regionalMain, revision, manifest]);
  useLayoutEffect(() => {
    if (!manifest || manifest.map_revision !== map.map_revision) return;
    admittedSurfaces.set(map, manifest);
    return () => { admittedSurfaces.delete(map); };
  }, [manifest, map]);
  useEffect(() => {
    if (world == null || !revision) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let cached: { pin: string; manifest: SurfaceManifest } | null = null;
    async function enter() {
      try {
        const receipt = await requestSocial("regional_installation_get", {world_id: world});
        if (controller.signal.aborted) return;
        if (receipt.world_id !== world || receipt.map !== map.map_id || receipt.map_revision !== revision)
          throw Error("The regional installation changed");
        if ((receipt.native as {source?: string})?.source !== "regional_mixed") {
          setManifest(false);
          return;
        }
        const selected = selectSurfacePin(pin, receipt, world!, revision!);
        if (!selected) throw Error("Unverified regional installation");
        if (!cached || cached.pin !== selected) {
          if (cached) setManifest(null);
          const bytes = await readSurface(selected, controller.signal);
          const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
          if (!validManifest(data)) throw Error("Invalid private surface manifest");
          cached = { pin: selected, manifest: data };
        }
        if (controller.signal.aborted) return;
        cached.manifest = bindPalmInstallation(cached.manifest, receipt);
        setManifest(matchesRoom(cached.manifest, receipt, world!, revision!) ? cached.manifest : null);
        // The normal provider can halt a resident ring after admission.
        timer = setTimeout(enter, 12000);
      } catch {
        if (!controller.signal.aborted) {
          setManifest(null);
          timer = setTimeout(enter, 5000);
        }
      }
    }
    void enter();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [map.map_id, world, revision]);
  return manifest && manifest.map_revision === revision ? <Stream manifest={manifest} readyRef={readyRef} /> : null;
}
