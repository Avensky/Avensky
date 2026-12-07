import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { DataTexture, DoubleSide, FloatType, MeshStandardMaterial, RedFormat, type Mesh } from "three";
import { vehiclePresentationSeconds } from "../../hooks/usePhysicsInterpolator";
import { useNetworkStore } from "../../store/session/networkStore";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import { buildKelpBed, laJollaKelpBeds } from "../coastalKelp";
import { swellHeight } from "../coastalWaves";

function KelpBed({ bed, tiles, reach }: { bed: typeof laJollaKelpBeds[number]; tiles: LayoutObject[]; reach: number }) {
  const mesh = useRef<Mesh>(null);
  const { geometry, knots } = useMemo(() => buildKelpBed(bed, tiles), [bed, tiles]);
  const surface = useMemo(() => {
    const levels = new Float32Array(Math.max(1, knots.length));
    const texture = new DataTexture(levels, levels.length, 1, RedFormat, FloatType);
    texture.needsUpdate = true;
    const material = new MeshStandardMaterial({vertexColors: true, side: DoubleSide, roughness: .48});
    material.onBeforeCompile = shader => {
      shader.uniforms.kelpWater = {value: texture};
      shader.vertexShader = `uniform sampler2D kelpWater;
        attribute vec3 kelpKnots, kelpWeights;
        float knotHeight(float index) { return texelFetch(kelpWater, ivec2(int(index), 0), 0).r; }
        ` + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 waterLevel = vec3(knotHeight(kelpKnots.x), knotHeight(kelpKnots.y), knotHeight(kelpKnots.z));
        transformed.y += dot(waterLevel, kelpWeights);`);
    };
    material.customProgramCacheKey = () => "coastal-kelp";
    function followWater(seconds: number) {
      for (let i = 0; i < knots.length; i++) levels[i] = swellHeight(knots[i][0], knots[i][1], seconds);
      texture.needsUpdate = true;
    }
    return {texture, material, followWater};
  }, [knots]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => { surface.texture.dispose(); surface.material.dispose(); }, [surface]);
  const last = useRef(NaN);
  useFrame(({camera}) => {
    if (!mesh.current) return;
    const {x,y,z} = camera.position;
    mesh.current.visible = (x-bed.x)**2 + y*y + (z-bed.z)**2 < reach*reach;
    if (!mesh.current.visible) return;
    const seconds = vehiclePresentationSeconds(useNetworkStore.getState().snapshot);
    if (seconds === last.current) return;
    last.current = seconds;
    surface.followWater(seconds);
  });
  return <mesh ref={mesh} position={[bed.x,0,bed.z]} name="Giant kelp canopy"
    geometry={geometry} material={surface.material} receiveShadow />;
}

export function CoastalKelp({ tiles }: { tiles: LayoutObject[] }) {
  const quality = useRenderSettingsStore(s => s.cityQuality);
  return <>{laJollaKelpBeds.map(bed => <KelpBed key={bed.seed} bed={bed} tiles={tiles}
    reach={quality === "fast" ? 115 : 215}/>)}</>;
}
