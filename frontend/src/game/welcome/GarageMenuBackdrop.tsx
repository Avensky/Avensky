import { useLayoutEffect, useRef } from "react";
import { MenuLoadingStatus } from "../../components/menus/MenuLoadingStatus";
import { holdGarageFrame, mountGarage } from "../preview/LiveGarage";
import { useGarageParking } from "../preview/garageParkingStore";
import { useGarageResidence } from "../preview/useGarageResidence";
import { entryAssets } from "./config";

export function GarageMenuBackdrop({ visible, hold = false, previewCareer }: {
  visible: boolean; hold?: boolean; previewCareer?: string | null;
}) {
  const arriving = useGarageParking(state => state.departurePhase === "arriving");
  const frozen = hold || arriving;
  useGarageResidence(visible && !arriving, previewCareer);
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slot = host.current!;
    let room = document.querySelector<HTMLElement>("[data-live-garage]");
    if (!room) {
      room = document.createElement("div");
      room.className = "garage-entry-scene";
      room.dataset.liveGarage = "";
    }
    // The public form, startup shell and menus pass this exact mounted root forward.
    if (room.parentElement !== slot) slot.append(room);
    mountGarage(room);
  }, []);
  useLayoutEffect(() => {
    if (!frozen) return;
    holdGarageFrame(true);
    return () => holdGarageFrame(false);
  }, [frozen]);
  return <>
    <link rel="stylesheet" href={entryAssets + "/garage-entry.css"} />
    <div ref={host} className="garage-menu-backdrop" hidden={!visible} aria-hidden="true" />
    {visible && frozen && <div className="garage-handoff-progress">
      <MenuLoadingStatus>Entering the world…</MenuLoadingStatus>
    </div>}
  </>;
}
