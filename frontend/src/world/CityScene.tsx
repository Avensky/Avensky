import { useDiagnosticsView } from "../store/session/networkViews";
import { SummitTrialGates } from "./SummitTrialGates";
import { StormFlash, StormFlashContext } from "./stormFlash";
import { Suspense, useRef } from "react";
import { useWorldStore } from "../store/world/worldStore";

import {
  assetKey,
  cityEnvironmentMode,
  chunkKey,
  useRenderSettingsStore,
} from "../store/presentation/renderSettingsStore";
import { DebugFlags, hasDebugFlag } from "../store/world/debugMasks";
import { DebugColliders } from "../components/debugger/DebugColliders";
import { CityChunk } from "./CityChunk";
import { AssetBoundary } from "../components/debugger/AssetBoundary";
import { CityStreaming } from "./CityStreaming";
import { PrivateRegionalSurface } from "./PrivateRegionalSurface";
import { AuthoredWorld } from "./AuthoredWorld";

import { WorldAtmosphere } from "./WorldAtmosphere";
import { StreetLampLighting } from "./StreetLampLighting";
import { TireSpray } from "./TireSpray";
import { TowYardScene } from "./TowYardScene";

export function CityScene() {
  const flash = useRef(new StormFlash());
  const map = useWorldStore((s) => s.map);
  const debugMask = useWorldStore((s) => s.debugMask);
  const settings = useRenderSettingsStore();
  const streamed =
    !map?.regional_manifest && settings.cityQuality !== "original" && Boolean(map?.collider_chunks);
  const anchor=map?.layout.kind==="fixed_grid"?map.layout.origin:[0,0];
  // Only the explicit diagnostics switch subscribes to per-tick block data.
  return (
    <StormFlashContext.Provider value={flash}>
    <StreetLampLighting>
    <group name="city-scene">
      {map && <WorldAtmosphere preset={map.sky ?? "starry_night"} shadows={settings.shadows} detailedReflections={settings.reflections} />}
      {map && import.meta.env.VITE_PRIVATE_REGIONAL_SURFACE_SHA256 && (
        <PrivateRegionalSurface key={`regional-${map.combat_world_id}-${map.map_revision}`} map={map}
          visible={(settings.chunkOverrides[chunkKey(anchor[0], anchor[1])] ?? cityEnvironmentMode(map.map_id, settings)) !== "hidden"} />
      )}
      {map && <TireSpray key={map.map_id} />}
      {map?.map_id === "harbor_loop" && map.land_tornado && settings.environmentMode !== "hidden" &&
        map.authored_layout?.objects.some(o => o.id === "tow-yard-apron") && <TowYardScene/>}
      {map?.chunks.map((chunk) => {
        const key = chunkKey(chunk.x, chunk.z);
        const mode = settings.chunkOverrides[key] ?? cityEnvironmentMode(map.map_id, settings);
        const boxes =
          map.collider_chunks?.find((c) => c.x === chunk.x && c.z === chunk.z)
            ?.boxes ?? [];
        return (
          <group key={key} name={`city-chunk-${key}`}>
            {map.authored_layout && (map.authored_layout.repeat!==false || (chunk.x===anchor[0] && chunk.z===anchor[1])) && (
              <group position={chunk.origin}>
                <AuthoredWorld
                  tileX={chunk.x} tileZ={chunk.z}
                  layout={map.authored_layout}
                  mode={mode}
                  cell={map.cell}
                  surface={map.surface.road_y}
                  regionalMap={map.regional_manifest ? map : undefined}
                />
              </group>
            )}
            {!map.regional_manifest && (mode === "collider" ||
              mode === "geometry" ||
              mode === "hybrid") && (
              <DebugColliders boxes={boxes} solid={mode === "geometry"} />
            )}
            {map.visuals.map((visual) => {
              if (streamed) return null;
              const show =
                settings.assetGlbs[assetKey(chunk.x, chunk.z, visual.id)] ??
                (mode === "glb" || mode === "hybrid");
              if (!show) return null;
              return (
                <AssetBoundary
                  key={visual.id}
                  fallback={<DebugColliders boxes={boxes} />}
                >
                  <Suspense fallback={<DebugColliders boxes={boxes} />}>
                    <group position={chunk.origin}>
                      <CityChunk
                        path={visual.asset}
                        position={visual.position}
                        quaternion={visual.rotation}
                        scale={visual.scale}
                      />
                    </group>
                  </Suspense>
                </AssetBoundary>
              );
            })}
          </group>
        );
      })}
      {map?.map_id==="mini_san_diego" && <SummitTrialGates map={map}/>}
      {streamed && map && (
        <CityStreaming
          key={`${map.map_id}/${settings.cityQuality}`}
          map={map}
          settings={settings}
        />
      )}
      {hasDebugFlag(debugMask, DebugFlags.BLOCKS) && <BlockDiagnostics />}
    </group>
    </StreetLampLighting>
    </StormFlashContext.Provider>
  );
}
function BlockDiagnostics() {
  const boxes = useDiagnosticsView((s) => s.debugOverlay?.block_boxes);
  return boxes ? <DebugColliders boxes={boxes} /> : null;
}
