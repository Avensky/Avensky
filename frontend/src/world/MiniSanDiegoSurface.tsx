import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { SRGBColorSpace, TextureLoader, type Texture } from "three";
import type { LayoutObject } from "../worldBuilder/document/layoutDocument";
import { CoastalWater } from "./props/CoastalWater";
import { isRegionalLand, isRegionalWater, oceanHorizon, regionalLandGeometry } from "./regionalSurfaceGeometry";

const satelliteImage = new URL("../assets/worlds/mini-san-diego-satellite.webp", import.meta.url).href;

export function MiniSanDiegoSurface({ objects }: { objects: LayoutObject[] }) {
  const gl = useThree(state => state.gl);
  const land = useMemo(() => regionalLandGeometry(objects.filter(isRegionalLand)), [objects]);
  const water = useMemo(() => oceanHorizon(objects.filter(isRegionalWater)), [objects]);
  const [imagery, setImagery] = useState<Texture | null>(null);
  useEffect(() => () => land.dispose(), [land]);
  useEffect(() => {
    let mounted = true;
    const tile = new TextureLoader().load(satelliteImage, texture => {
      if (!mounted) return;
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
      setImagery(texture);
    });
    return () => { mounted = false; tile.dispose(); };
  }, [gl]);
  return <>
    <mesh name="mini-san-diego-survey" geometry={land} receiveShadow>
      <meshStandardMaterial key={imagery ? "satellite" : "soil"} color={imagery ? "white" : "#838466"} map={imagery} roughness={1} />
    </mesh>
    {water.length > 0 && <CoastalWater tiles={water} />}
  </>;
}
