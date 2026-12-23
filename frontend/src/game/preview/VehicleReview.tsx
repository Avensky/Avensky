import { useLayoutEffect, useState } from "react";
import { FullCanvas } from "../../FullCanvas";
import { HEROES, useAlphaStore } from "../../store/alpha/alphaStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useAppTheme } from "../../theme";
import "../../theme/theme.css";
import { HeroWorkshop } from "../heroes/HeroWorkshop";
import { GarageMenuBackdrop } from "../welcome/GarageMenuBackdrop";
import { VehiclePreview } from "./VehiclePreview";

// Staging visual check. Use the real station, camera and released vehicle
// assets without mounting the network client or selecting a character.
export default function VehicleReview({model}:{model:string}) {
  useAppTheme();
  const [ready,setReady]=useState(false);
  const [active,setActive]=useState(false);
  const id=HEROES.find(h=>h.vehicle===model)?.id ?? HEROES[0].id;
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
      <HeroWorkshop reviewHero={id} reviewTrial={model}/>
      <FullCanvas preview paused roomReady={ready}>
        <VehiclePreview previewScreen="heroes" stationary heroLayout awaitingHero onRoomReadyChange={setReady}/>
      </FullCanvas>
    </>}
  </div></div>;
}
