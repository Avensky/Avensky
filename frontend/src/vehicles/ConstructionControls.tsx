import { forkliftId, type ForkTransfer } from "../net/workSnapshot";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { canDrive } from "../controls/inputRouting";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { semiControls } from "./semiControls";
import { useShallow } from "zustand/react/shallow";
import { useHubStore } from "../game/hub/hubStore";
import { hubTransitionLocked, useHubTransitionStore } from "../game/hub/hubTransitionStore";
import { passengerBus } from "../game/social/busSeat";
import { unpackCockpit } from "../store/input/protocol/cockpitMasks";
import { requestParkingStrength } from "../ui/Cockpit/mechanical/commands";
import { workControls } from "./workControls";
import { workTool } from "./tools/workVehicles";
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

function HoldEquipment({ flag, label, keyHint, disabled }: { flag: number; label: string; keyHint: string; disabled?: boolean }) {
  const hints = usePreferencesStore(p => p.drivingHints);
  const pointer = useRef<number | null>(null);
  const setHeld = (held: boolean) => useInputStore.getState().setHeldPlayerFlag("touch-actions", flag, held);
  useEffect(() => {
    // A disabled button may never receive the original pointerup.
    if (disabled) {
      pointer.current = null;
      useInputStore.getState().setHeldPlayerFlag("touch-actions", flag, false);
    }
  }, [flag, disabled]);
  const press = (event: PointerEvent<HTMLButtonElement>) => {
    if (disabled || event.button !== 0 || pointer.current !== null) return;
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
    if (!event.repeat && (!held || !disabled)) setHeld(held);
  };
  return <button type="button" disabled={disabled} onPointerDown={press} onPointerUp={release}
    onPointerCancel={release} onLostPointerCapture={release} onBlur={() => release()}
    onKeyDown={event => keyPress(event, true)} onKeyUp={event => keyPress(event, false)}>
    {label} {hints && <kbd>{keyHint}</kbd>}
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

function ParkedWorkControls() {
  const control = useMotionView(useShallow(s => {
    const me = s.connected && s.getMe();
    if (!me || me.id !== s.playerId || me.room_id !== s.room_id ||
        (me.work_pose === undefined && !me.fork_transfer && !me.trailer && !me.parked_semi) || passengerBus(s)) return;
    const semi = semiControls(me, stagingTestVehicle(me.vehicle_id)?.originY);
    if (semi) return { ...semi, kind: "semi" as const, player: me.id, room: me.room_id };
    if (me.parked_semi || me.trailer) return;
    const work = workControls(me);
    if (work) return { ...work, kind: "work" as const, player: me.id, room: me.room_id, brake: unpackCockpit(me.cockpit_mask).parking };
  }));
  const walking = useHubStore(s => !!control && s.world === control.room && !!s.actors[control.player]);
  const transferring = useHubTransitionStore(() => !!control && hubTransitionLocked(control.player));
  if (!control || walking || transferring) return null;
  const key = control.room + "/" + control.player + "/" + control.id;
  return control.kind === "semi" ? <SemiPanel key={key} {...control}/> : <WorkPanel key={key} {...control}/>;
}

function useReleaseEquipment(parked: boolean) {
  // Never carry a keyboard or touch hold into another vehicle or seat.
  useEffect(() => () => {
    for (const source of ["touch-actions", "keyboard"] as const) {
      const input = useInputStore.getState();
      input.setHeldPlayerFlag(source, PlayerFlags.EQUIPMENT_RAISE, false);
      input.setHeldPlayerFlag(source, PlayerFlags.EQUIPMENT_LOWER, false);
      input.setHeldPlayerFlag(source, PlayerFlags.CARGO_GRIP, false);
      input.setHeldPlayerFlag(source, PlayerFlags.STICK_OUT, false);
    }
  }, [parked]);
}

type SemiPanelState = NonNullable<ReturnType<typeof semiControls>> & { player: string; room: number };

function SemiPanel(s: SemiPanelState) {
  useReleaseEquipment(s.parked);
  const hints = usePreferencesStore(p => p.drivingHints);
  const bindings = usePreferencesStore(p => p.bindings);
  const hint = (key: number) => hints && !Object.values(bindings).includes("Digit" + key) && <kbd>{key}</kbd>;
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  function active() {
    const state = useMotionView.getState();
    const me = state.getMe();
    const age = performance.now() - (state.snapshot?.received_at_ms ?? -Infinity);
    return canDrive() && age >= 0 && age < 1000 && state.connected && state.room_id === s.room && state.playerId === s.player &&
      me?.id === s.player && me.vehicle_id === s.id && !passengerBus(state) && !hubTransitionLocked(s.player);
  }
  async function send(command?: string) {
    if (!command || pending.current || !active()) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await requestSocial("semi_hitch", { world: s.room, vehicle: s.id, command });
      if (typeof result.message === "string") setMessage(result.message);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const load = s.load === "empty" ? "Empty" : "2,400 kg · " + s.load;
  return <section className="construction-controls work-controls" data-driving-controls aria-label="Fifth wheel">
    <h2>{s.detached ? "Parked trailer" : "Trailer"} <span>· {load}</span>
      {s.distance && <span> · {s.distance}</span>}</h2>
    <div className="construction-controls__buttons">
      {s.stopped && (!s.parked || !s.pose) && <button type="button" data-semi-key="Digit5" disabled={busy}
        onClick={() => { if (active()) { setMessage(""); requestParkingStrength(s.parked ? 0 : 3); } }}>
        {s.parked ? "Release brake" : "Set parking brake"} {hint(5)}</button>}
      {s.stopped && s.parked && <>
        {s.pose !== undefined && <>
          <HoldEquipment flag={PlayerFlags.EQUIPMENT_RAISE} label="Open doors" keyHint="I"
            disabled={busy || !s.supported || s.pose === 255}/>
          <HoldEquipment flag={PlayerFlags.EQUIPMENT_LOWER} label="Close doors" keyHint="K" disabled={busy || !s.pose}/>
        </>}
        <button type="button" data-semi-key="Digit6" disabled={busy || !s.hitch}
          onClick={() => void send(s.hitch)}>{s.detached ? "Attach" : "Detach"} {hint(6)}</button>
        {!s.detached && <button type="button" data-semi-key="Digit7" disabled={busy || !s.cargo}
          onClick={() => void send(s.cargo)}>{s.cargo === "empty" ? "Unload" : s.cargo ? "Load " + s.cargo : "Load"} {hint(7)}</button>}
      </>}
    </div>
    <p role="status">{busy ? "Waiting for the truck…" : s.hint || message ||
      (s.parked ? s.pose !== undefined ? "Hold to move the doors." : "Release the accelerator." : "Set the brake to manage the trailer.")}</p>
  </section>;
}

const guidance: Record<ForkTransfer[2], string> = {
  idle: "Line up behind a Silverado on level ground.",
  align: "Center the forks behind the bed. Face the same direction.",
  approach: "Ease the forklift closer to the tailgate.",
  back_up: "Back the forklift away a little.",
  park: "Stop both vehicles and set both parking brakes.",
  open: "Open the Silverado bed all the way.",
  raise: "Raise the forks to bed height.",
  level: "Move both vehicles onto level ground.",
  blocked: "Clear the space between the pallet and the bed.",
  empty: "Both empty. Load the pumps from the Silverado first.",
  full: "Both loaded. Clear the bed first.",
  to_bed: "To bed · Hold O on the forklift and J in the Silverado.",
  to_forks: "To forks · Hold O on the forklift and J in the Silverado.",
  moving: "Keep holding together for 1.5 s. Release either control to cancel.",
  release: "Release both controls before another transfer.",
};

function WorkPanel({id, pose, stable, parked, brake, load, transferring, fork, paired, solo}: NonNullable<ReturnType<typeof workControls>> & {brake: boolean}) {
  const lift = id === forkliftId;
  const tool = lift ? { title: "Forklift", deploy: "Raise forks", stow: "Lower forks",
    position: (fork?.[1] ? "320 kg · " : "") + Math.round(pose * 110.5 / 255) + " cm" } : workTool(id, pose);
  useReleaseEquipment(parked);
  const pallet = load !== undefined && pose === 255;
  const grip = stable && (solo || (lift && paired));
  const accept = stable && paired && pallet;
  useEffect(() => {
    for (const source of ["touch-actions", "keyboard"] as const) {
      const input = useInputStore.getState();
      if (!grip) input.setHeldPlayerFlag(source, PlayerFlags.CARGO_GRIP, false);
      if (!accept) input.setHeldPlayerFlag(source, PlayerFlags.STICK_OUT, false);
    }
  }, [grip, accept]);
  const message = fork && (lift || fork[2] !== "idle") ? guidance[fork[2]] : undefined;
  if (!parked && !stable && (!pose || lift) && !message) return null;
  return <section className="construction-controls work-controls" data-driving-controls aria-label={tool.title}>
    <h2>{tool.title}{parked && <span> · {tool.position ?? Math.round(pose / 2.55) + "%"}</span>}</h2>
    {!parked ? pose && !lift ? <p role="status">Stowing… Release the accelerator before driving.</p> :
      <>{message && <p role="status">{message}</p>}
        {(!lift || stable) && <button type="button" onClick={() => requestParkingStrength(3)}>Set parking brake</button>}</>
    : <>
      <div className="construction-controls__buttons">
        <HoldEquipment flag={PlayerFlags.EQUIPMENT_RAISE} label={tool.deploy} keyHint="I" disabled={!stable || pose === 255 || transferring}/>
        <HoldEquipment flag={PlayerFlags.EQUIPMENT_LOWER} label={tool.stow} keyHint="K" disabled={pose === 0 || transferring || (lift && (!stable || pose <= 23))}/>
        {paired && <HoldEquipment flag={lift ? PlayerFlags.CARGO_GRIP : PlayerFlags.STICK_OUT}
          keyHint={lift ? "O" : "J"} disabled={!stable} label={transferring ? "Transferring" : fork?.[1] ? "Load bed" : "Take pallet"}/>}
        {solo && load !== undefined && <HoldEquipment flag={PlayerFlags.CARGO_GRIP} keyHint="O" disabled={!stable}
          label={transferring ? "Pallet " + Math.round(load / 2.55) + "%" : load === 255 ? "Unload pumps" : "Load & secure"}/>}
        {brake && (!pose || (lift && !transferring)) && <button type="button" onClick={() => requestParkingStrength(0)}>Release brake</button>}
      </div>
      <p role="status">{!stable ? "Stop on level ground with all wheels down." :
        message ? message : transferring ? "Keep holding to finish. Release to cancel." :
        load === 255 ? (pallet ? "320 kg secured. Hold to unload." : "320 kg secured.") :
        pallet ? "Practice load · 320 kg pumps. Hold for 1.5 s." :
        id === "stage-medium-truck" && pose === 158 ? "Release and hold again to continue." :
        "Hold to move. Release to stop."}</p>
    </>}
  </section>;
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
  if (!tool) return <ParkedWorkControls/>;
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
