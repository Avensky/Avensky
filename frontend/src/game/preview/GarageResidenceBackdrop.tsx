import { useLayoutEffect, useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import { paintGarageResidence, type GarageResidence } from "./garageResidenceArt";
import { garageResidencePanels } from "./garageResidencePanels";

export type { GarageResidence } from "./garageResidenceArt";

export function GarageResidenceBackdrop({ residence }: { residence: GarageResidence }) {
  const geometry = useMemo(() => garageResidencePanels(), []);
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) return null;
    paintGarageResidence(context, residence);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    return map;
  }, [residence]);
  useLayoutEffect(() => () => texture?.dispose(), [texture]);
  useLayoutEffect(() => () => geometry.dispose(), [geometry]);
  if (!texture) return null;
  return <mesh geometry={geometry} name={`garage-residence-${residence}`} raycast={() => {}}>
    <meshBasicMaterial map={texture} toneMapped={false} />
  </mesh>;
}
