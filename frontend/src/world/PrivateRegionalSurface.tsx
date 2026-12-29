import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { admittedSurfaces } from "../reviews/driveFrame";
import { useFrame } from "@react-three/fiber";
import { DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { stagingAssetsEnabled } from "../assets/runtimeAssets";
import { requestSocial } from "../net/socialClient";
import type { MapSnapshot } from "../store/world/worldStore";
import { privateSurfaceEnabled, matchesRoom, selectSurfacePin, validManifest, type SurfaceManifest } from "./regionalSurface";
import { readSurface, streamRoadSectors } from "./roadViewSurface";

const pin = import.meta.env.VITE_PRIVATE_REGIONAL_SURFACE_SHA256;

function Stream({ manifest }: { manifest: SurfaceManifest }) {
  const group = useRef<Group>(null);
  const cameraPosition = useRef(new Vector3());
  const update = useRef<((x: number, z: number) => void) | null>(null);
  useEffect(() => {
    const root = group.current;
    if (!root) return;
    const materials = [new MeshStandardMaterial({color: "#bba984"}),
      new MeshStandardMaterial({color: "#414647", polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1}),
      new MeshStandardMaterial({color: "#e9e6cd", roughness: 1, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
      new MeshStandardMaterial({color: "#e4b638", roughness: 1, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
      new MeshStandardMaterial({color: "#989563", roughness: 1}),
      new MeshStandardMaterial({color: "#367a89", roughness: .47})];
    const life = new AbortController();
    const loaded = new Map<string, Mesh[]>();
    const road = streamRoadSectors(manifest, life.signal, (key, layers) => {
      for (const mesh of loaded.get(key) ?? []) root.remove(mesh);
      loaded.delete(key);
      if (!layers.length) return;
      const meshes = layers.map(({layer, geometry}) => new Mesh(geometry, materials[layer - 1]));
      root.add(...meshes);
      loaded.set(key, meshes);
    });
    let lastUpdate = -Infinity;
    update.current = (x, z) => {
      const now = performance.now();
      if (now - lastUpdate < 180) return;
      lastUpdate = now;
      road.update(x, z);
    };
    return () => {
      update.current = null;
      life.abort();
      materials.forEach(material => material.dispose());
    };
  }, [manifest]);
  useFrame(({camera}) => {
    const p = camera.getWorldPosition(cameraPosition.current);
    update.current?.(p.x, p.z);
  });
  return <group ref={group} name="reviewed-regional-surface" />;
}

export function PrivateRegionalSurface({ map, visible }: { map: MapSnapshot; visible: boolean }) {
  return privateSurfaceEnabled(map.map_id, visible, stagingAssetsEnabled, pin) ? <AdmittedSurface map={map} /> : null;
}

function AdmittedSurface({ map }: { map: MapSnapshot }) {
  const world = map.combat_world_id, revision = map.map_revision;
  const [manifest, setManifest] = useState<SurfaceManifest | null>(null);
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
        if ((receipt.native as {source?: string})?.source !== "regional_mixed") {
          setManifest(null);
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
  return manifest && manifest.map_revision === revision ? <Stream manifest={manifest} /> : null;
}
