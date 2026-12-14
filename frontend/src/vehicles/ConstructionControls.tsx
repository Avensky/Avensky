import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useMotionView } from "../store/session/networkViews";
import { useInputStore } from "../store/input/inputStore";
import { PlayerFlags } from "../store/input/protocol/inputMasks";
import { useSocialStore } from "../store/social/socialStore";
import { useGameStore } from "../store/presentation/gameStore";
import { useUIStore } from "../store/menus/uiStore";
import { currentStagingMarina } from "../game/social/stagingFleet";
import { bayLabel, haulingOffers } from "../game/hub/jobsModel";
import { requestSocial } from "../net/socialClient";
import { assetAvailable } from "../assets/runtimeAssets";
import { stagingTestVehicle } from "./stagingTestVehicles";
import { activeConstructionVehicle, constructionActions, equipmentBindings, HAUL_TRUCK, type ConstructionVehicle } from "./construction";
import layout from "../../../avenlab-server/src/assets/staging-earthworks.json";
import "./constructionControls.css";

function HoldEquipment({ flag, label, keyHint }: { flag: number; label: string; keyHint: string }) {
  const pointer = useRef<number | null>(null);
  const setHeld = (held: boolean) => useInputStore.getState().setHeldPlayerFlag("touch-actions", flag, held);
  const press = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || pointer.current !== null) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    setHeld(true);
  };
  const release = (event?: PointerEvent<HTMLButtonElement>) => {
    if (event && pointer.current !== event.pointerId) return;
    pointer.current = null;
    setHeld(false);
  };
  const keyPress = (event: KeyboardEvent<HTMLButtonElement>, held: boolean) => {
    if (event.code !== "Space" && event.code !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) setHeld(held);
  };
  return <button type="button" onPointerDown={press} onPointerUp={release}
    onPointerCancel={release} onLostPointerCapture={release} onBlur={() => release()}
    onKeyDown={event => keyPress(event, true)} onKeyUp={event => keyPress(event, false)}>
    {label} <kbd>{keyHint}</kbd>
  </button>;
}

function HaulHandoff({ target, children }: { target: ConstructionVehicle; children: string }) {
  const world = useSocialStore(s => currentStagingMarina(s.view));
  const model = stagingTestVehicle(target);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  if (!world || !model || !assetAvailable(model.url)) return null;
  async function select(worldId: number) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    useInputStore.getState().releaseControls();
    try {
      await requestSocial("staging_fleet_select", { world_id: worldId, vehicle: target });
      if (currentStagingMarina(useSocialStore.getState().view)?.id === worldId) {
        useGameStore.setState({ camera: "DEFAULT" });
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <>
    <button type="button" className="construction-controls__handoff" disabled={busy}
      onClick={() => void select(world.id)}>{busy ? "Switching…" : children}</button>
    {error && <p role="alert">{error}</p>}
  </>;
}

export function ConstructionControls() {
  const tool = useMotionView(s => activeConstructionVehicle(s.snapshot?.construction?.equipment, s.playerId, s.getMe()?.vehicle_id));
  const active = useSocialStore(s => s.view?.profile.progression?.hauling?.active);
  const loaded = useMotionView(s => s.snapshot?.construction?.equipment?.loaded ?? false);
  const status = useMotionView(s => s.snapshot?.construction?.equipment?.status ?? "");
  const bucket = useMotionView(s => Math.round((s.snapshot?.construction?.equipment?.bucketSoil ?? 0) * 1000));
  const truck = useMotionView(s => Math.round((s.snapshot?.construction?.earthworks?.truckLoad ?? 0) * 1000));
  const dropping = useMotionView(s => Boolean(s.snapshot?.construction?.earthworks?.falling));
  const aligned = useMotionView(s => s.snapshot?.construction?.equipment?.dumpAligned ?? false);
  const haul = useMotionView(s => s.snapshot?.construction?.earthworks?.haul);
  const distance = useMotionView(s => {
    if (s.snapshot?.construction?.equipment?.vehicle !== HAUL_TRUCK) return undefined;
    const p = s.getMe()?.position;
    const bay = s.snapshot?.construction?.earthworks?.haul?.bay === "bulk" ? layout.bulkBay : layout.dumpBay;
    return p ? 5 * Math.round(Math.hypot(p[0] - bay.center[0], p[2] - bay.center[1]) / 5) : undefined;
  });
  useEffect(() => () => {
    for (const action of equipmentBindings) {
      useInputStore.getState().setHeldPlayerFlag("touch-actions", action.flag, false);
    }
  }, [tool]);
  if (!tool) return null;
  const forklift = tool === "stage-forklift";
  const driving = tool === HAUL_TRUCK;
  const excavator = !forklift && !driving;
  const delivered = Math.round((haul?.delivered ?? 0) * 1000);
  const bedUp = (haul?.bedAngle ?? 0) > 0.035;
  const bay = bayLabel(haul?.bay ?? "main");
  const title = haulingOffers.find(offer => offer.id === active?.offer)?.title ?? "Marina Fill Run";
  const haulHint = dropping ? "Dirt is unloading…"
    : haul?.paymentPending ? "Recording your delivery payment…"
    : status || (bedUp ? "Lower the bed before driving."
      : haul?.inBay ? (truck ? "Stop with the tailgate over the yellow bay, then raise the bed." : "The truck bed is empty.")
      : truck ? "Follow the yellow arrows to the aggregate yard."
      : "Load the Tatra with the excavator at the marina.");
  return <section className="construction-controls" aria-label={forklift ? "Forklift controls" : driving ? "Dump truck controls" : "Excavator controls"}>
    {haul && !forklift && <div className="construction-controls__jobs">
      <h2>{title}</h2>
      <button type="button" data-jobs-launcher onClick={() => {
        useInputStore.getState().releaseControls();
        useUIStore.getState().setOverlay("phone", "jobs");
      }}>Jobs</button>
    </div>}
    <div className="construction-controls__buttons">
      {constructionActions(tool).map(action => <HoldEquipment key={action.flag} flag={action.flag}
        label={action.flag === PlayerFlags.CARGO_GRIP && loaded ? "Release pallet" : action.label} keyHint={action.key}/>)}
    </div>
    {forklift && <p role="status">{status || (loaded ? "Pallet secured. Lower the forks where you want to set it down." : "Stop with the lowered forks under a pallet, then grip.")}</p>}
    {excavator && <>
      <p className="construction-controls__loads">Bucket <strong>{bucket} L</strong><span>Truck <strong>{truck} L</strong></span></p>
      <p role="status">{dropping ? "Dumping dirt…" : bucket > 0
        ? (aligned ? "Aligned over the truck. Open the bucket to dump."
          : "Raise the boom and swing left until the bucket is over the truck.")
        : status || "Open the bucket, lower it into the pile, then curl to scoop."}</p>
      {haul && truck > 0 && !dropping && <HaulHandoff target={HAUL_TRUCK}>Drive loaded Tatra</HaulHandoff>}
    </>}
    {driving && <>
      <p className="construction-controls__loads">Truck <strong>{truck} L</strong><span>Delivered <strong>{delivered} L</strong></span></p>
      <p role="status">{haulHint}</p>
      {truck > 0 && <p>Aggregate Yard · {bay}{distance !== undefined && !haul?.inBay ? ` · ${distance} m` : ""}</p>}
      {truck === 0 && !dropping && <HaulHandoff target="stage-zbl-excavator">Back to the excavator</HaulHandoff>}
    </>}
  </section>;
}

