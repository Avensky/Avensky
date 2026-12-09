import { installedPlant, plantDigest, plantModel } from "../planting/catalog";
import { hasPlant, readPlant, usePlantPack } from "../planting/privatePlants";
import { FencePortrait } from "../fences/FenceLibrary";
import { useFenceKit } from "../fences/privateKit";
import { isFence } from "../fences/catalog";
import { useEffect, useRef, useState } from "react";
import type { Piece } from "../document/layoutDocument";
import { Thumbnail } from "./EditorArtwork";
import { objectPortrait, prefabPortrait, portraitSource } from "./prefabPortraits";

/** Lazy, cached asset portraits; keeps schematic art for authored box prefabs. */
export function PrefabPortrait({ piece, transportFile }: { piece: Piece; transportFile?: Blob }) {
  const fence=useFenceKit(isFence(piece.id))?.shapes.get(piece.id);
  const holder = useRef<HTMLSpanElement>(null);
  const [portrait, setPortrait] = useState<{ image: string; file?: Blob }>();
  const image = portrait?.file === transportFile ? portrait?.image : undefined;
  const plant=plantModel(piece.id);
  const {count}=usePlantPack(!!plant);
  const installed=!!plant && installedPlant(plant,count);
  const hasModel = Boolean(transportFile || portraitSource(piece) || (plant && hasPlant(plant,installed)));
  useEffect(() => {
    if (!hasModel || !holder.current) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        const model = piece.model;
        const picture = plant ? objectPortrait(plantDigest(plant,count),async()=>{
          const {releaseLocalScene}=await import("../scene/releaseLocalScene");
          const object=await readPlant(plant,installed);
          return {object,dispose:()=>releaseLocalScene(object)};
        }) : transportFile && model
          ? objectPortrait("transport-" + model.asset + "-" + model.source_sha256, async () => {
            const [{ readTransportScene }, { releaseLocalScene }] = await Promise.all([
              import("../models/transportArt"), import("../scene/releaseLocalScene"),
            ]);
            const object = await readTransportScene(model.asset, transportFile);
            return { object, dispose: () => releaseLocalScene(object) };
          }, { direction: [.65, .6, 1.5] })
          : prefabPortrait(piece);
        picture?.then(
          (value) => { if (active) setPortrait({ image: value, file: transportFile }); },
          () => { /* Preserve the schematic if a GLB is unavailable. */ },
        );
      },
      { rootMargin: "90px" },
    );
    observer.observe(holder.current);
    return () => { active = false; observer.disconnect(); };
  }, [piece, hasModel, transportFile, plant, installed, count]);
  if (fence) return <FencePortrait piece={piece} geometry={fence}/>;
  return (
    <span className="le-portrait" ref={holder}>
      {image ? (
        <img src={image} alt="" className="le-portrait-image" />
      ) : (
        <Thumbnail piece={piece} />
      )}
      {hasModel && <small className="le-portrait-kind">3D</small>}
    </span>
  );
}
