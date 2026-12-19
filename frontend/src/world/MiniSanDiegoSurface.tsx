import { MissionValleyTraffic } from "../audio/MissionValleyTraffic";
import { windsockSwivel } from "../worldBuilder/generation/torreyOverlook";
import { GliderportWindsock } from "./props/GliderportWindsock";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BayDetailContext } from "../worldBuilder/scene/southBaySurface";
import { MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from "three";
import { useRenderSettingsStore } from "../store/presentation/renderSettingsStore";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument";
import { CoastalWater } from "./props/CoastalWater";
import { ShoreBreak } from "./props/ShoreBreak";
import { CoastalWildlife } from "./props/CoastalWildlife";
import { CoastalKelp } from "./props/CoastalKelp";
import { isRegionalLand, isRegionalWater, oceanHorizon, regionalLandGeometry } from "./regionalSurfaceGeometry";
import { addRegionalGroundDetail, type GroundDetail } from "./regionalTerrainMaterial";

import regionFrame from "../worldBuilder/generation/binationalFrame.json";
import { geographicFrame } from "../worldBuilder/generation/geographicFrame";
const binationalBounds = geographicFrame(regionFrame).bounds;
const binationalImage = new URL("../assets/worlds/binational-satellite.webp", import.meta.url).href;
const binationalCover = new URL("../assets/worlds/binational-cover.webp", import.meta.url).href;
const satelliteImage = new URL("../assets/worlds/mini-san-diego-satellite.webp", import.meta.url).href;
const coverImage = new URL("../assets/worlds/mini-san-diego-cover.webp", import.meta.url).href;
const grassImage = new URL("../assets/terrain/grass.webp", import.meta.url).href;
const soilImage = new URL("../assets/terrain/soil.webp", import.meta.url).href;
const rockImage = new URL("../assets/terrain/rock.webp", import.meta.url).href;
const detailRanges = { fast: 130, balanced: 235, original: 320 };

export function MiniSanDiegoSurface({ objects, binational = false, children }: {
  objects: LayoutObject[]; binational?: boolean; children?:ReactNode;
}) {
  const gl = useThree(state => state.gl);
  const quality = useRenderSettingsStore(state => state.cityQuality);
  const bounds = binational ? binationalBounds : undefined;
  const land = useMemo(() => regionalLandGeometry(objects.filter(isRegionalLand), bounds), [objects, bounds]);
  const swivel = useMemo(() => {
    const lookout = objects.find(o => o.id === "sd-gliderport-overlook");
    return lookout && windsockSwivel(lookout);
  }, [objects]);
  const water = useMemo(() => oceanHorizon(objects.filter(isRegionalWater), bounds), [objects, bounds]);
  const [imagery, setImagery] = useState<Texture | null>(null);
  const [detail, setDetail] = useState<GroundDetail | null>(null);
  useEffect(() => () => land.dispose(), [land]);
  useEffect(() => {
    let mounted = true;
    const textures: Texture[] = [];
    const loader = new TextureLoader();
    const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    function load(url: string, repeated: boolean, color: boolean) {
      return new Promise<Texture>((resolve, reject) => {
        const texture = loader.load(url, resolve, undefined, reject);
        if (repeated) texture.wrapS = texture.wrapT = RepeatWrapping;
        if (color) texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = anisotropy;
        textures.push(texture);
      });
    }
    void load(binational ? binationalImage : satelliteImage, false, true).then(map => {
      if (mounted) setImagery(map);
    }).catch(() => { /* A missing mosaic leaves the soil base and local detail available. */ });
    void Promise.all([load(binational ? binationalCover : coverImage, false, false), load(grassImage, true, true),
      load(soilImage, true, true), load(rockImage, true, true)]).then(([cover, grass, soil, rock]) => {
      if (mounted) setDetail({cover, grass, soil, rock});
    }).catch(() => { /* A missing detail map leaves the geographic mosaic visible. */ });
    return () => { mounted = false; textures.forEach(texture => texture.dispose()); };
  }, [gl, binational]);
  const material = useMemo(() => {
    const surface = new MeshStandardMaterial({ color: imagery ? "white" : "#838466", map: imagery, roughness: 1 });
    if (detail) addRegionalGroundDetail(surface, detail, detailRanges[quality]);
    return surface;
  }, [imagery, detail, quality]);
  useEffect(() => () => material.dispose(), [material]);
  return <>
    <mesh name={binational ? "binational-survey" : "mini-san-diego-survey"} geometry={land} material={material} receiveShadow />
    {children && <BayDetailContext.Provider value={detail}>{children}</BayDetailContext.Provider>}
    {!binational && <MissionValleyTraffic objects={objects}/>}
    {swivel && <GliderportWindsock position={swivel}/>}
    {water.length > 0 && <>
      <CoastalWater tiles={water} />
      {!binational && <>
        <ShoreBreak objects={objects} />
        <CoastalKelp tiles={water} />
        <CoastalWildlife tiles={water} />
      </>}
    </>}
  </>;
}
