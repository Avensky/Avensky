import { useEffect, useRef } from "react";
import { useGarageParking } from "../preview/garageParkingStore";
import { announceGarageOrigin } from "../preview/garageOrigin";
import type { GarageDepartureTarget } from "../preview/garageDepartureTarget";
import { worldEntrySession } from "./tools/worldEntryReadiness";
import { publishSnapshotForRender } from "../../net/rustSocket";
import { requestSocial } from "../../net/socialClient";
import { useNetworkStore, type PhysicsEntitySnapshot } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useInputStore } from "../../store/input/inputStore";
import { drawRoadView } from "../../world/RegionalRoadView";
import { driveFrame } from "../../reviews/driveFrame";
import { openRoadViewSurface } from "../../world/roadViewSurface";
import "./regionalRoadCamera.css";

function pose(car: PhysicsEntitySnapshot) {
  const [x,y,z] = car.position;
  const [i,j,k,w] = car.rotation;
  return { x,y,z, yaw: Math.atan2(2*(i*k+w*j), 1-2*(i*i+j*j)) };
}

/** One camera for the normal signed-in sandbox when the Garage has no WebGL.
 * Keep the normal input sender, live player identity and the server's BRZ.
 * A receipt without a drawn sector is never enough to release the player. */
export default function RegionalRoadCamera({target}: {target: GarageDepartureTarget}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const speed = useRef<HTMLSpanElement>(null);
  const contacts = useRef<HTMLSpanElement>(null);
  const menu = useUIStore(state => state.overlay !== null);
  useEffect(() => {
    const life = new AbortController();
    const { signal } = life;
    const node = canvas.current!;
    const ctx = node.getContext("2d", {alpha:false});
    const revision = useWorldStore.getState().map?.map_revision;
    let frame = 0, timer = 0, lastStream = -Infinity, lastFrame = -Infinity;
    let road: Awaited<ReturnType<typeof openRoadViewSurface>> | undefined;
    let painted = false;
    const cleanup = () => {
      life.abort();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
    function fail(message: string) {
      if (signal.aborted || useUIStore.getState().screen !== "sandbox") return;
      cleanup();
      useInputStore.getState().releaseControls();
      useGarageParking.getState().completeDeparture();
      useUIStore.getState().finishModeLoading();
      useUIStore.getState().setScreen("main");
      useUIStore.setState({mainWorldError:message});
    }

    async function verify() {
      try {
        if (!ctx || !revision) throw Error();
        const receipt = await requestSocial("regional_installation_get", {world_id:target.worldId});
        if (signal.aborted) return;
        if (receipt.main_world_id !== target.worldId || worldEntrySession(target) !== "ready") throw Error();
        if (!road) road = await openRoadViewSurface(receipt, target.worldId, revision, signal);
        else if (!road.matches(receipt)) throw Error();
        if (!signal.aborted) timer = window.setTimeout(verify,12000);
      } catch {
        fail("The live road surface could not be verified. Try Enter World again.");
      }
    }
    function render(now:number) {
      if (signal.aborted) return;
      frame = requestAnimationFrame(render);
      if (!ctx || !road || now-lastFrame < 32) return;
      lastFrame = now;
      publishSnapshotForRender();
      if (worldEntrySession(target) !== "ready" || useWorldStore.getState().map?.map_revision !== revision)
        return fail("The driving session changed. Try Enter World again.");
      const net = useNetworkStore.getState(), car = net.getMe();
      if (!car || car.vehicle_id !== target.vehicle || car.id !== target.playerId) {
        if (painted) fail("The active vehicle changed. Return to the Garage.");
        return;
      }
      const point = pose(car);
      if (now-lastStream >= 180) {
        lastStream = now;
        road.update(point.x, point.z);
      }
      if (!road.ready(point.x,point.z)) {
        if (painted) fail("The road could not load ahead of the BRZ. Try Enter World again.");
        return;
      }
      if (!node.clientWidth || !node.clientHeight) return;
      if (node.width !== node.clientWidth || node.height !== node.clientHeight) {
        node.width = node.clientWidth;
        node.height = node.clientHeight;
      }
      const others = net.getOthers().filter(other => other.vehicle_id && other.room_id === car.room_id);
      try {
        drawRoadView(ctx, road.layers(), point, others.map(pose),
          driveFrame.next && (() => driveFrame.next?.(node, road?.manifest)));
      } catch {
        return fail("The road view could not draw this sector. Try Enter World again.");
      }
      if (speed.current) speed.current.textContent = String(Math.round(Math.abs(car.speed)*2.236936));
      const wheels = car.wheels;
      if (contacts.current) contacts.current.textContent = wheels?.length === 4 && wheels.every(w => typeof w.grounded === "boolean")
        ? wheels.filter(w => w.grounded).length + "/4 tires grounded" : "";
      if (!painted) {
        painted = true;
        if (useUIStore.getState().isModeLoading) useUIStore.getState().finishModeLoading();
        useGarageParking.getState().completeDeparture();
        announceGarageOrigin(target.origin);
      }
    }
    void verify();
    frame = requestAnimationFrame(render);
    return cleanup;
  }, [target]);

  return <div className="regional-road-camera">
    <canvas ref={canvas} aria-label="Live road view from above the BRZ" />
    {!menu && <>
      <div className="road-camera-location">San Diego–Baja <span>Free Drive · World {target.worldId}</span></div>
      <div className="road-camera-speed"><span>Subaru BRZ</span><strong ref={speed}>—</strong> MPH
        <span ref={contacts} /></div>
      <div className="road-camera-guide">WASD to drive · Esc for menu</div>
      <button type="button" className="road-camera-map" onClick={() => {
        const ui = useUIStore.getState();
        if (ui.isModeLoading || ui.overlay !== null) return;
        useInputStore.getState().releaseControls();
        ui.setOverlay("survey_map");
      }}>Map · M</button>
    </>}
  </div>;
}
