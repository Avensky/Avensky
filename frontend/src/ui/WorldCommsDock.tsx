import { useLayoutEffect, useRef } from "react";
import { usePerformanceOverlayStore } from "../performance/performanceOverlayStore";
import { CommsLauncher } from "./Tactical/TacticalWheel";
import { layoutWorldComms } from "./worldCommsLayout";
import "./worldComms.css";

/** A single Comms entry survives optional HUD, vehicle and input-device changes. */
export function WorldCommsDock() {
  const root = useRef<HTMLDivElement>(null);
  const inspector = usePerformanceOverlayStore(state => state.focused);
  useLayoutEffect(() => root.current ? layoutWorldComms(root.current) : undefined, []);
  return <div ref={root} className="world-comms-dock" data-driving-controls inert={inspector}
    onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <CommsLauncher />
  </div>;
}
