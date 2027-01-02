import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { useMenuInputDevice } from "../../components/controller/useMenuInputDevice";
import { ControlGlyph } from "../../components/controller/ControlGlyph";
import { CommsLauncher } from "../../ui/Tactical/TacticalWheel";
import { UtilityDock } from "../../ui/hud/UtilityDock";
import { observeHudLayout, setHudStyle } from "../../ui/hud/observeHudLayout";
import { useUIStore } from "../../store/menus/uiStore";
import { useDispatchStore } from "../../store/missions/dispatchStore";
import { taxiStopName } from "../../store/missions/dispatchModel";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { benchAction } from "./hubBenches";
import { canServiceHood } from "./hoodService";
import { cancelBoarding, nearbyBoarding, interactInHub, jumpInHub, releaseHubMove, serviceHood, setHubClimb, setHubMove, toggleHubRun, useHubPaceStore } from "./hubControls";
import { useHubStore } from "./hubStore";
import { greetingChoice, greetingNames, greetingPeer } from "./hubGreetings";
import { NearbySpeech } from "./NearbySpeech";
import { HubQuestHud } from "./HubQuestHud";
import { useHubQuestStore } from "./hubQuestStore";
import { questAction } from "./hubQuestModel";
import { useBoundHubQuest } from "./hubQuestBinding";
import { useBoundUri } from "./uriPrologueBinding";
import { URI_ANCHOR, uriAction } from "./uriPrologueModel";
import { useUriStore } from "./uriPrologueStore";
import { HubUriHud } from "./HubUriHud";
import { cancelHubTransitionPreparation, hubTransitionLocked, useHubTransitionStore } from "./hubTransitionStore";
import "./hubControls.css";

// Actor and vehicle updates arrive independently. Only crossing the latch's
// reach boundary or changing hood state should invalidate the buttons.
function subscribeHood(notify: () => void) {
  const actor = useHubStore.subscribe(notify), vehicle = useNetworkStore.subscribe(notify);
  return () => { actor(); vehicle(); };
}
function hoodInReach() {
  const network = useNetworkStore.getState(), hub = useHubStore.getState();
  return network.connected && hub.world !== null && hub.world === network.room_id &&
    canServiceHood(hub.actors[network.playerId], network.getMe());
}
function HoodActions({ disabled }: { disabled: boolean }) {
  const nearby = useSyncExternalStore(subscribeHood, hoodInReach, () => false);
  if (!nearby) return null;
  return <div className="hub-hood-actions" role="group" aria-label="Loose hood">
    <button type="button" disabled={disabled} onClick={() => serviceHood("hood_tie")}>Tie down hood</button>
    <button type="button" disabled={disabled} onClick={() => serviceHood("hood_toss")}>Toss hood</button>
  </div>;
}

function MoveStick() {
  const pointer = useRef<number | null>(null);
  const [offset, setOffset] = useState([0, 0]);
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== pointer.current) return;
    event.stopPropagation();
    const bounds = event.currentTarget.getBoundingClientRect();
    const radius = bounds.width * .32;
    const dx = (event.clientX - bounds.left - bounds.width / 2) / radius;
    const dy = (event.clientY - bounds.top - bounds.height / 2) / radius;
    const magnitude = Math.hypot(dx, dy);
    const normalized = Math.max(1, magnitude);
    setOffset([dx / normalized * radius, dy / normalized * radius]);
    const strength = magnitude < .12 ? 0 : 1 / normalized;
    setHubMove("touch", dx * strength, -dy * strength);
  };
  const release = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== pointer.current) return;
    pointer.current = null;
    releaseHubMove("touch");
    setOffset([0, 0]);
  };
  useEffect(() => () => releaseHubMove("touch"), []);
  return <div className="hub-move-stick" role="group" aria-label="Move stick. Up and down move forward and backward; left and right turn. Use Run to change pace."
    onPointerDown={event => {
      if (pointer.current !== null || (hubTransitionLocked() && !cancelBoarding())) return;
      event.preventDefault();
      pointer.current = event.pointerId;
      event.currentTarget.setPointerCapture(event.pointerId);
      move(event);
    }}
    onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
    <span style={{ transform: `translate(${offset[0]}px, ${offset[1]}px)` }} />
    <small>Move / turn</small>
  </div>;
}

function TaxiPassengerHud() {
  const ride = useDispatchStore(s => s.board?.taxi?.active);
  const confirmed = ride?.stage === "riding" ? ride : null;
  return <div className="hub-controls" data-walking="true">
    <div className="hub-actions taxi-passenger">
      <p role="status">{confirmed ? `Taxi to ${taxiStopName[confirmed.stop]}` : "Taxi in transit"}
        {confirmed && <small>{confirmed.provider === "player" ? "Riding with your driver" : confirmed.remaining_s > 0 ? `${Math.ceil(confirmed.remaining_s)}s to arrival` : "Waiting for a clear drop-off"}</small>}</p>
      <button type="button" onClick={() => useUIStore.getState().setOverlay("phone", "taxi")}>Ride details</button>
      <CommsLauncher />
    </div>
  </div>;
}

export function HubHud({ drivingVehicle, walking, showMissions = true }: { drivingVehicle: boolean; walking: boolean; showMissions?: boolean }) {
  const actions = useRef<HTMLDivElement>(null);
  const player = useNetworkStore(s => s.playerId);
  const riding = useHubStore(s => s.actors[player]?.taxi?.stage === "riding");
  const grounded = useHubStore(s => s.actors[player]?.grounded ?? false);
  const swimming = useHubStore(s => s.actors[player]?.swimming === true);
  const climbing = useHubStore(s => s.actors[player]?.climbing === true);
  const parkour = useHubStore(s => s.actors[player]?.parkour?.kind);
  const vaulting = useHubStore(s => s.actors[player]?.vaulting === true);
  const hanging = useHubStore(s => s.actors[player]?.climb_mode === "hanging");
  const cornering = useHubStore(s => s.actors[player]?.climb_mode === "cornering");
  const dead = useHubStore(s => s.actors[player]?.dead === true);
  const health = useHubStore(s => s.actors[player]?.health ?? 100);
  const grip = useHubStore(s => s.actors[player]?.grip_seconds ?? 17);
  const catchWindow = useHubStore(s => s.actors[player]?.catch_seconds ?? 0);
  const map = useWorldStore(s => s.map);
  const bench = useHubStore(s => walking ? benchAction(s, player, map) : undefined);
  const seated = bench === "bench:stand";
  const target = useHubStore(s => bench ? null : s.selected ?? s.nearby);
  const block = useHubStore(s => walking ? nearbyBoarding(s, player) : undefined);
  const blocking = useHubStore(s => !!block && s.actors[player]?.blocking === block);
  const peer = useHubStore(s => walking && !block ? greetingPeer(s, player) : undefined);
  const ownOffer = useHubStore(s => s.actors[player]?.greeting?.kind);
  const incoming = useHubStore(s => peer && s.actors[peer]?.greeting?.peer === player ? s.actors[peer]?.greeting?.kind : undefined);
  const paired = useHubStore(s => !!s.actors[player]?.partner);
  const pending = useHubStore(s => s.pending !== null);
  const locked = useHubTransitionStore(() => hubTransitionLocked(player));
  const preparing = useHubTransitionStore(s => s.preparing?.actorId === player);
  const boarding = useHubTransitionStore(s => Boolean(s.boarding[player] ||
    (s.awaiting?.actorId === player && s.awaiting.kind === "enter")));
  const runMode = useHubPaceStore(s => s.runMode), runHeld = useHubPaceStore(s => s.held);
  const quest = useBoundHubQuest();
  const questPending = useHubQuestStore(s => s.pending);
  const uri = useBoundUri(), uriPending = useUriStore(s => s.pending), handedKeys = useUriStore(s => s.line?.lineId === "uri.loan.001");
  const device = useMenuInputDevice();
  const touch = device === "touch";
  const contextual = walking && target?.kind === "quest" ? target.id === URI_ANCHOR && uri ? uriAction(uri, handedKeys) : quest ? questAction(quest, target.id, uri?.stage === "meet") : null : null;
  const helping = walking && target?.kind === "vehicle" && target.id !== player && target.rollover;
  const label = blocking ? "Blocking entry" : block ? "Block entry" : seated ? "Stand up" : bench ? "Sit on bench" : helping ? "Help flip car" :
    contextual?.label ?? (walking ? `Get in ${target?.kind === "vehicle" && target.id === player ? target.label : "your car"}` : "Get out");
  const reachable = !!block || !!bench || drivingVehicle || (grounded && !swimming && !climbing && !vaulting && !dead && Boolean(helping || (target?.reachable && (contextual ? contextual.action !== null : target.id === player))));
  const waiting = questPending || uriPending;
  const selectedGreeting = useHubPaceStore(s => s.greeting);
  const choosing = !!peer && !ownOffer && !incoming;
  const choice = useHubStore(s => peer && s.actors[player] && s.actors[peer]
    ? greetingChoice(s.actors[player], s.actors[peer], selectedGreeting) : undefined);
  const gesture = greetingNames[incoming ?? ownOffer ?? selectedGreeting].toLowerCase();
  const greetingLabel = choice === "cancel" ? paired ? "End greeting" : "Cancel offer"
    : incoming ? "Accept " + gesture : greetingNames[selectedGreeting];
  useLayoutEffect(() => {
    const rail = actions.current, root = rail?.closest<HTMLElement>(".hub-controls"), comms = rail?.querySelector(".hub-comms-slot");
    if (!walking || !rail || !root || !comms) return;
    // A wrapped interaction label or device switch can change the rail height.
    // Dialogue clears the real controls, without polling actor snapshots.
    const measure = () => {
      const top = Math.min(rail.getBoundingClientRect().top, comms.getBoundingClientRect().top);
      setHudStyle(root, "--hub-action-clearance", `${Math.max(0, root.getBoundingClientRect().bottom - top) + 8}px`);
    };
    measure();
    return observeHudLayout(root, () => [rail, comms], measure);
  }, [walking, riding]);
  if (walking && riding) return <TaxiPassengerHud />;
  if (!walking) return <div className="hub-controls" data-walking="false">
    <div className="hub-driving-stack">
      {preparing && <div className="hub-transition-preparation"><span>Preparing character…</span>
        <button type="button" onClick={cancelHubTransitionPreparation}><ControlGlyph controller="B" keyboard="Esc" />Cancel</button>
      </div>}
      <HubUriHud walking={false} />
      <HubQuestHud walking={false} />
    </div>
  </div>;
  return <div className="hub-controls" data-walking={walking} data-swimming={swimming || undefined}
    data-climbing={climbing || undefined} data-vaulting={vaulting || undefined} data-input-device={device}>
    <NearbySpeech />
    {showMissions && <UtilityDock walking />}
    <HubUriHud walking={walking} />
    <HubQuestHud walking={walking} />
    {walking && touch && (!locked || boarding) && !seated && <MoveStick />}
    {dead && <p className="hub-target" role="alert">Fatal fall · Recovering at your last safe ground.</p>}
    {!dead && vaulting && <p className="hub-target" role="status">
      Vaulting a low fence or rail · Landing must remain clear.
    </p>}
    {!dead && climbing && <p className="hub-target" role="status">
      {catchWindow>0 ? "Ledge caught!" :
        cornering ? "Turning a wall corner" : hanging ? "Hanging from ledge" : "Wall climbing"} · Grip {Math.ceil(grip)}s.
      {catchWindow>0 ? `Hold Jump now · ${catchWindow.toFixed(1)}s to secure your grip. Then W pulls up.` :
        cornering ? "Keep holding Jump and the same sideways direction. Release to fall." :
        hanging ? "Hold Jump and move sideways to shimmy. Add Run to jump a gap. Forward pulls up." :
        "Hold Jump. W / S climb up / down, A / D shimmy sideways. Release Jump to drop."}
    </p>}
    {parkour && <p className="hub-target" role="status">
      {parkour === "wall_run" ? "Wall run · Jump again to push off" :
        parkour === "ledge_leap" ? "Hold Jump to catch the next ledge" : "Wall kick"}
    </p>}
    {!dead && swimming && !climbing && <p className="hub-target hub-swim-status" role="status">Swimming · Aim for shore.
      Hold Jump and move toward a canal wall to climb. Shift swims faster.</p>}
    {!dead && health<100 && <p className="hub-target" role="status">Human health · {health}/100
      {health<35 ? " · Dangerous fall injuries" : ""}</p>}
    {peer && choice && !locked && <p className="hub-target" role="status">
      {paired ? "Greeting " + peer : ownOffer ? "Waiting for " + peer : incoming ? peer + " offers a " + gesture :
        peer + " · Choose a greeting"}
    </p>}
    {walking && target && !peer && !parkour && !swimming && !climbing && !vaulting && !dead &&
      <p className="hub-target" aria-live="polite">{target.label}</p>}
    {!touch && !seated && <div className="hub-foot-help" aria-label="On-foot controls">
      <span><ControlGlyph controller="LS" keyboard="W / S" />{climbing ? "Climb up / down" :
          device === "controller" ? "Move / turn" : "Forward / back"}</span>
      {device !== "controller" && <span><ControlGlyph keyboard="A / D" />{climbing ? "Shimmy" : "Strafe"}</span>}
      {device === "controller" ? <span><ControlGlyph controller="RS" />Look around</span> :
        !climbing && !vaulting && !locked && <span>Hold left mouse to turn</span>}
    </div>}
    <div className="hub-actions" ref={actions} onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <div className="hub-comms-slot">
        {!seated && <HoodActions disabled={pending || waiting || locked} />}
        <CommsLauncher />
      </div>
      {!seated && <button type="button" className="hub-run-action" disabled={locked || dead || vaulting} aria-pressed={choosing ? undefined : runMode} data-running={runMode || runHeld}
        aria-label={choosing ? "Next greeting" : `Run mode ${runMode ? "on" : "off"}. ${device === "keyboard" ? "Hold Shift to run, or activate to toggle." : "Activate to toggle."}`} onClick={toggleHubRun}>
        {!touch && <ControlGlyph controller="LS" keyboard="Shift" />}
        {choosing ? <span>Next greeting<small>{greetingNames[selectedGreeting]}</small></span> :
        <span>{climbing ? "Climb faster" : swimming ? "Swim faster" : "Run"}<small>{runHeld ? "Shift held" : runMode ? swimming ? "On · tap to tread" : "On · tap to walk" : device === "keyboard" ? "Hold or toggle" : device === "controller" ? "Press to toggle" : swimming ? "Tap for faster strokes" : "Tap to run"}</small></span>}
      </button>}
      {!seated && <button type="button" className="hub-jump-action" disabled={dead || locked || vaulting}
        onPointerDown={()=>setHubClimb("touch",true)}
        onPointerUp={()=>setHubClimb("touch",false)}
        onPointerCancel={()=>setHubClimb("touch",false)}
        onLostPointerCapture={()=>setHubClimb("touch",false)}
        onClick={jumpInHub}>
        {!touch && <ControlGlyph controller="A" keyboard="Space" />}{parkour === "wall_run" ? "Kick off" :
          parkour === "ledge_leap" ? "Hold to catch" : hanging ? "Hold: Hang / mantle" : climbing ? "Hold: Climb" :
          swimming ? "Hold: Climb wall" : "Jump / Hold: Climb"}
      </button>}
      {preparing || boarding ? <button type="button" className="hub-interact-action" onClick={cancelBoarding}>
        <ControlGlyph controller="B" keyboard="Esc" />{preparing ? "Cancel preparation" : "Cancel entry"}
      </button> : <button type="button" className="hub-interact-action" disabled={blocking || (!choice && !reachable) || pending || waiting || locked || dead || vaulting} onClick={interactInHub}>
        {!touch && <ControlGlyph controller="Y" keyboard="F" />}
        {dead ? "Recovering" : vaulting ? "Finish vaulting" : climbing ? "Finish climbing" : swimming ? "Reach safe ground" :
          locked ? "Getting ready…" : waiting ? "Waiting…" : choice ? greetingLabel : reachable ? label :
          contextual ? target?.reachable ? label : "Walk closer to interact" : "Walk to your parked car"}
      </button>}
    </div>
  </div>;
}
