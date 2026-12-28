import { useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../assets/runtimeAssets";
import { requestSocial } from "../net/socialClient";
import type { MapSnapshot } from "../store/world/worldStore";
import { checkedBytes, decodeSector, privateSurfaceEnabled, matchesRoom, sectorsNear, selectSurfacePin, validManifest, type SurfaceManifest } from "./regionalSurface";

const base = "/models/regional-surface/";
const assetPath = (hash: string) => base + hash + ".bin";
async function surfaceBytes(hash: string, signal: AbortSignal) {
  const path = assetPath(hash);
  if (!assetAvailable(path)) throw Error("Private surface absent from this release");
  return checkedBytes(assetUrl(path), hash, signal);
}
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
      new MeshStandardMaterial({color: "#e9e6cd", roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}),
      new MeshStandardMaterial({color: "#e4b638", roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2})];
    const paintBySurface = new Map(Object.entries(manifest.road_paint ?? {}).map(([key, paint]) => [manifest.sectors[key][0], paint]));
    const paintFiles = new Set(paintBySurface.values());
    const loaded = new Map<string, Mesh[]>();
    const loading = new Map<string, AbortController>();
    const retry = new Map<string, number>();
    let lastUpdate = -Infinity;
    const remove = (meshes: Mesh[]) => meshes.forEach(mesh => { root.remove(mesh); mesh.geometry.dispose(); });
    update.current = (x, z) => {
      const now = performance.now();
      if (now - lastUpdate < 250) return;
      lastUpdate = now;
      const surfaces = sectorsNear(manifest, x, z);
      const wanted = new Set(surfaces);
      for (const surface of surfaces) {
        const paint = paintBySurface.get(surface);
        if (paint) wanted.add(paint);
      }
      for (const [key, meshes] of loaded) if (!wanted.has(key)) { remove(meshes); loaded.delete(key); }
      for (const [key, request] of loading) if (!wanted.has(key)) request.abort();
      for (const key of wanted) {
        if (loading.size >= 4) break;
        if (loaded.has(key) || loading.has(key) || (retry.get(key) ?? 0) > now) continue;
        const request = new AbortController();
        loading.set(key, request);
        surfaceBytes(key, request.signal).then(data => {
          if (request.signal.aborted) return;
          const paint = paintFiles.has(key);
          const palette = paint ? [materials[1], materials[2], materials[3]] : materials;
          const meshes = decodeSector(data, paint).map(({layer, geometry}) => new Mesh(geometry, palette[layer - 1]));
          root.add(...meshes);
          loaded.set(key, meshes);
        }).catch(() => { if (!request.signal.aborted) retry.set(key, performance.now() + 5000); })
          .finally(() => loading.delete(key));
      }
    };
    return () => {
      update.current = null;
      loading.forEach(request => request.abort());
      loaded.forEach(remove);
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
          const bytes = await surfaceBytes(selected, controller.signal);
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
