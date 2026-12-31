import { useLayoutEffect, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import { useScoreboardVisible } from "../game/stats/useScoreboardVisible";
import { useGarageParking } from "../game/preview/garageParkingStore";
import { useHubStore } from "../game/hub/hubStore";
import { useAlphaStore } from "../store/alpha/alphaStore";
import { useUIStore } from "../store/menus/uiStore";
import { useNetworkStore } from "../store/session/networkStore";
import { useMotionView } from "../store/session/networkViews";
import { useSocialStore } from "../store/social/socialStore";
import { useWorldStore } from "../store/world/worldStore";
import { observeRegionalRenderedFrame } from "../world/regionalRenderedFrame";
import { saveLive } from "./archive";
import { admittedSurfaces, copyFrame, driveFrame, type DriveFrame } from "./driveFrame";
import "./driveCapture.css";

// Read the actual game render before WebGL discards the drawing buffer.
// No extra camera, preserveDrawingBuffer, HUD, or second game connection.
export function DriveWebGL() {
  const get = useThree(state => state.get);
  const scene = useThree(state => state.scene);
  const gl = useThree(state => state.gl);
  useLayoutEffect(() => observeRegionalRenderedFrame(scene, gl, () => get().camera, () => {
    if (!driveFrame.next || gl.getContext().isContextLost()) return;
    const map = useWorldStore.getState().map;
    driveFrame.next(gl.domElement, map ? admittedSurfaces.get(map) : undefined);
  }), [scene, gl, get]);
  return null;
}

function driving() {
  const net = useNetworkStore.getState(), car = net.getMe();
  const map = useWorldStore.getState().map;
  const ui = useUIStore.getState(), hub = useHubStore.getState();
  const view = useSocialStore.getState().view;
  const active = view?.alpha?.active;
  const mode = active?.world_id === net.room_id ? active.mode : useAlphaStore.getState().mode;
  if (!view || !net.connected || !car?.vehicle_id || !net.room_id || net.room_id !== car.room_id ||
      !map?.map_revision || map.combat_world_id !== net.room_id || map.map_id !== net.worldMap ||
      ui.screen !== "sandbox" || ui.overlay || ui.isModeLoading || useGarageParking.getState().committingDeparture ||
      mode !== "sandbox" || (hub.world === net.room_id && hub.actors[net.playerId])) return null;
  return { car, world: net.room_id, revision: map.map_revision };
}

function FrameButtons({ world, revision }: { world: number; revision: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => pending.current?.abort(), []);

  function save() {
    if (pending.current || driveFrame.next) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setMessage("Waiting for a live frame…");
    function finish(text: string) {
      if (request.signal.aborted) return;
      request.abort();
      setBusy(false);
      setMessage(text);
    }
    const timer = window.setTimeout(() => finish("No live frame. Try again."), 4000);
    const capture: DriveFrame = async (canvas, surface) => {
      delete driveFrame.next;
      clearTimeout(timer);
      try {
        const state = driving();
        const receipt = useNetworkStore.getState().snapshot?.received_at_ms;
        if (!state || state.world !== world || state.revision !== revision || receipt === undefined ||
            performance.now() - receipt > 3000 || (surface && surface.map_revision !== revision))
          return finish("The drive changed. Try again.");
        const { position: [x, y, z], speed, wheels } = state.car;
        const mph = Math.abs(speed) * 2.236936;
        if (![x, y, z, mph].every(Number.isFinite)) return finish("Waiting for vehicle data. Try again.");
        const grounded = wheels?.length === 4 && wheels.every(w => typeof w.grounded === "boolean")
          ? wheels.filter(w => w.grounded).length : undefined;
        const jpeg = await copyFrame(canvas);
        if (request.signal.aborted) return;
        await saveLive({ jpeg, revision, world, x, y, z, mph, grounded,
          ...(surface && { manifest: surface.manifest_sha256, collision: surface.collision_sha256 }) });
        finish("Saved on this device.");
      } catch {
        finish("Couldn’t save this frame. Check browser storage and retry.");
      }
    };
    driveFrame.next = capture;
    request.signal.addEventListener("abort", () => {
      clearTimeout(timer);
      if (driveFrame.next === capture) delete driveFrame.next;
      pending.current = null;
    }, { once: true });
  }

  return <div className="drive-review" onPointerDown={event => event.stopPropagation()}>
    <button type="button" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save frame"}</button>
    <a aria-disabled={busy} href={busy ? undefined : "/reviews?live"}>Return to reviews</a>
    <span role="status">{message}</span>
  </div>;
}

export default function DriveCapture() {
  const covered = useScoreboardVisible();
  const car = useMotionView(s => s.connected && s.getMe()?.vehicle_id);
  const player = useMotionView(s => s.playerId);
  const room = useMotionView(s => s.room_id);
  const walking = useHubStore(s => s.world === room && Boolean(s.actors[player]));
  const revision = useWorldStore(s => s.map?.map_revision);
  const active = useSocialStore(s => s.view?.alpha?.active);
  const mode = useAlphaStore(s => s.mode);
  if (covered || !car || walking || !revision || (active?.world_id === room ? active.mode : mode) !== "sandbox") return null;
  const state = driving();
  return state && <FrameButtons key={state.world + revision} world={state.world} revision={revision} />;
}
