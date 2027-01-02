import { useLayoutEffect, useState } from "react";
import { FullCanvas } from "../../FullCanvas";
import { HEROES, useAlphaStore } from "../../store/alpha/alphaStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useAppTheme } from "../../theme";
import "../../theme/theme.css";
import { HeroWorkshop } from "../heroes/HeroWorkshop";
import { GarageMenuBackdrop } from "../welcome/GarageMenuBackdrop";
import { ae86ReviewStyle } from "../../vehicles/ae86Installed";
import { coastInstalled } from "../../vehicles/coastInstalled";
import { VehiclePreview } from "./VehiclePreview";
import { GarageRoom } from "./GarageMenuFurnishings";

import { useTrialPortraitKey } from "../../vehicles/cosmetics/useTrialPaint";
import { usePatrolPortrait } from "./patrolPortraitStore";
import { AMBULANCE_ID } from "../../vehicles/emergency/emergencyLenses";

// Inspection replaces the catalog. Wait for this finish to be captured
// before leaving Exterior, then verify the actual card back in the catalog.
function PortraitReady({ model }: { model: string }) {
  const key = useTrialPortraitKey(model);
  const ready = usePatrolPortrait(s => s.keys[model] === key && !!s.fleet[model]);
  return <span hidden data-portrait-ready={ready ? model : undefined}/>;
}

// Staging visual check. Use the real station, camera and released vehicle
// assets without mounting the network client or selecting a character.
export default function VehicleReview({model}:{model:string}) {
  useAppTheme();
  const [ready,setReady]=useState(false);
  const [active,setActive]=useState(false);
  // Preserve old review links as one-off looks on the same hero. Nothing
  // is added to the roster or written to the signed-in player's account.
  const kit: "v1" | "v2" | undefined = model === "stage-coast-86-v1" ? "v1" : model === "stage-coast-86-v2" ? "v2" : undefined;
  const ae86 = ae86ReviewStyle(model);
  const body = ae86 ?? (coastInstalled && (kit || model === "gt86" || model === "frs" || model === "fr-s")
    ? {coast_base: model === "frs" || model === "fr-s" ? "frs" : "gt86", coast_kit: kit ?? "stock"} as const
    : undefined);
  const id=HEROES.find(h=>h.vehicle===(ae86 ? "ae86" : body ? "brz" : model))?.id ?? HEROES[0].id;
  useLayoutEffect(()=>{
    useUIStore.setState({screen:"heroes",workshopEntry:"vehicle",overlay:null});
    useAlphaStore.getState().preview(id);
    document.getElementById("startup-screen")?.remove();
    // Let external store initialization finish before mounting the review.
    let current = true;
    queueMicrotask(() => { if (current) setActive(true); });
    return () => { current = false; };
  },[id]);
  return <div className="canvas-container"><div className="game-viewport">
    <GarageMenuBackdrop visible/>
    {active && <>
      {!body && (model.startsWith("review-") || model===AMBULANCE_ID) && <PortraitReady model={model}/>}
      <HeroWorkshop reviewHero={id} reviewTrial={body ? undefined : model} reviewBody={body}/>
      <FullCanvas preview paused room={<GarageRoom mode="workshop" />} roomReady={ready}>
        <VehiclePreview reviewModel={body ? HEROES.find(hero=>hero.id===id)?.vehicle : model} previewScreen="heroes" stationary heroLayout awaitingHero onRoomReadyChange={setReady}/>
      </FullCanvas>
    </>}
  </div></div>;
}
