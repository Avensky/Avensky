import { useMotionView } from "../../store/session/networkViews";
import { UtilityToggle } from "./UtilityToggle";
import { memo, useLayoutEffect, useRef, type CSSProperties } from "react";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useHudPanelsStore } from "../../store/hud/hudPanelsStore";
import { Minimap } from "../Minimap/Minimap";
import { TacticalLauncher } from "../Tactical/TacticalWheel";
import { ConsoleDisplay } from "../Cockpit/ConsoleDisplay";
import { ClimatePanel } from "../Cockpit/ClimatePanel";
import { CabinPerformance } from "./CabinPerformance";
import { HazardButton } from "../Cockpit/HazardButton";

import { observeHudLayout, setHudStyle } from "./observeHudLayout";
import "./utilityDock.css";

/** One layout owner packs GPS, media and HVAC. The map's height is a real grid
 * row, so media always drops below an open map and rises when it minimizes. */
export const UtilityDock = memo(function UtilityDock() {
  const root = useRef<HTMLElement>(null);
  const match = useMotionView((state) => Boolean(state.snapshot?.match_state));
  const reduced = usePreferencesStore((state) => state.reducedMotion);
  const groups = usePreferencesStore((state) => state.hudGroups);
  const scale = usePreferencesStore((state) => state.minimapScale);
  const climateSize = usePreferencesStore((state) => state.climateHudSize);
  const map = useHudPanelsStore((state) => state.map);
  const radio = useHudPanelsStore((state) => state.radio);
  const climate = useHudPanelsStore((state) => state.climate);
  const toggle = useHudPanelsStore.getState().toggle;
  const mapOpen = groups.minimap && map;
  const showRadio = groups.display,
    showMissions = groups.missions,
    showDisplay = showRadio || showMissions,
    showClimate = groups.climate;
  const inlinePerformance = groups.performance && showClimate && climate && climateSize === "compact";
  const separatePerformance = groups.performance && (!showClimate || (climate && climateSize === "full"));
  useLayoutEffect(() => {
    const element = root.current, hud = element?.closest('.driving-hud');
    if (!element || !hud) return;
    // Run only when the layout changes. Snapshot positions and telemetry never
    // poll geometry; gauges, the score and corner actions own space before
    // the utility column. Menu and Get Out remain reachable beside the map.
    const upperTargets = () => [...hud.querySelectorAll('.hud-top-left,.instrument-hud,.teammate-hud'), ...document.querySelectorAll('.ctf-match-hud,.touch-pause-button,.driving-essentials')];
    const physicalTargets = () => [...hud.querySelectorAll('.mechanical-shifter,.mechanical-handbrake,.driving-pedals,.wheel-hud,.ignition-hud,.console-foot-controls > .hud-group,.turret-aim-module,.turret-actions')];
    const readTargets = () => [element, ...upperTargets(), ...physicalTargets()];
    let baseline = 8;
    const resetBaseline = () => {
      // The CSS/safe-area anchor only changes on a real viewport/layout edit,
      // never on every ResizeObserver notification or telemetry sample.
      element.style.removeProperty('top');
      baseline = element.getBoundingClientRect().top;
    };
    const measure = () => {
      const bounds=element.getBoundingClientRect();
      let top=baseline;
      for (const node of upperTargets()) {
        if (node.matches('.driving-essentials') && window.innerWidth > 600) continue;
        const rect=node.getBoundingClientRect();
        if(!rect.width||!rect.height)continue;
        if(rect.right>bounds.left && rect.left<bounds.right)top=Math.max(top,rect.bottom+8);
      }
      // The driver's physical controls keep their full hit targets. Use the
      // first available vertical gap in this column, rather than covering a
      // shifter when the map/radio content is taller than a small phone allows.
      let bottom = window.innerHeight - 12;
      const blockers = physicalTargets().map(node => node.getBoundingClientRect())
        .filter(rect => rect.width && rect.height && rect.right > bounds.left && rect.left < bounds.right)
        .sort((a, b) => a.top - b.top);
      for (const rect of blockers) {
        if (rect.bottom + 8 <= top) continue;
        if (rect.top - 8 - top >= 44) { bottom = Math.min(bottom, rect.top - 8); break; }
        top = Math.max(top, rect.bottom + 8);
      }
      const available = Math.max(0, bottom - top);
      setHudStyle(element, 'top', `${top}px`);
      setHudStyle(element, 'max-height', `${available}px`);
      const scrollable = element.scrollHeight > available + 1;
      const value = String(scrollable);
      if (element.dataset.scrollable !== value) element.dataset.scrollable = value;
      element.tabIndex = scrollable ? 0 : -1;
    };
    resetBaseline();
    window.addEventListener('resize', resetBaseline);
    const stop = observeHudLayout(hud, readTargets, measure, hud.parentElement ?? hud);
    return () => {stop();window.removeEventListener('resize', resetBaseline);};
  }, [groups, radio, climate, climateSize, match]);
  if (!groups.minimap && !showDisplay && !showClimate && !groups.performance && !groups.hazards) return null;
  return (
    <aside
      ref={root}
      className="hud-utilities"
      data-reduced-motion={reduced}
      aria-label="Navigation and cabin widgets"
      data-map-open={mapOpen}
      data-radio-open={showDisplay && radio}
      data-panels-open={(showDisplay && radio) || (showClimate && climate)}
      style={{ "--minimap-scale": scale } as CSSProperties}
    >
      <span className="utility-scroll-cue" aria-hidden="true">Scroll controls ↕</span>
      <div className="utility-map-row">
        <Minimap />
        <div className="utility-launchers" data-on-rim={mapOpen}>
          {showDisplay && !radio && (
            <UtilityToggle
              key="radio-launcher"
              panel={showRadio ? "radio" : "missions"}
              open={false}
              onClick={() => toggle("radio")}
            />
          )}
          {showClimate && !climate && (
            <UtilityToggle
              key="climate-launcher"
              panel="climate"
              open={false}
              onClick={() => toggle("climate")}
            />
          )}
        </div>
      </div>
      <div className="utility-comms-row"><TacticalLauncher /></div>
      {showDisplay && radio && (
        <section
          className="hud-group utility-radio"
          data-hud-group={showRadio ? "display" : "missions"}
          aria-label="VEHICLE DISPLAY group"
        >
          <ConsoleDisplay showRadio={showRadio} showMissions={showMissions} onMinimize={() => toggle("radio")} />
        </section>
      )}
      {showClimate && climate && (
        <section
          className="hud-group hud-climate utility-climate"
          data-hud-group="climate"
          aria-label="CLIMATE group"
        >
          <ClimatePanel
            performanceReadout={inlinePerformance}
            size={climateSize}
            onToggleDensity={groups.performance ? () => usePreferencesStore.getState().update({
              climateHudSize: climateSize === "single" ? "compact" : "single",
            }) : undefined}
            showHazards={groups.hazards}
            onMinimize={() => toggle("climate")}
          />
        </section>
      )}
      {(separatePerformance || (groups.hazards && !showClimate)) && (
        <section className="utility-readouts" aria-label="Independent HUD readouts">
          {separatePerformance && <div data-hud-group="performance"><CabinPerformance /></div>}
          {groups.hazards && !showClimate && <div data-hud-group="hazards"><HazardButton round /></div>}
        </section>
      )}
    </aside>
  );
});
