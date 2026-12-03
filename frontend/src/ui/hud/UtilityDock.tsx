import { useMotionView } from "../../store/session/networkViews";
import { UtilityToggle } from "./UtilityToggle";
import { memo, useLayoutEffect, useRef, type CSSProperties } from "react";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useHudPanelsStore } from "../../store/hud/hudPanelsStore";
import { Minimap } from "../Minimap/Minimap";
import { ConsoleDisplay } from "../Cockpit/ConsoleDisplay";
import { ClimatePanel } from "../Cockpit/ClimatePanel";
import { CabinPerformance } from "./CabinPerformance";
import { HazardButton } from "../Cockpit/HazardButton";
import { useDriverCockpit } from "../../vehicles/cockpit/cockpitProjection";
import { useCockpitView } from "../Cockpit/cockpitView";

import { observeHudLayout, setHudStyle } from "./observeHudLayout";
import "./utilityDock.css";

/** One layout owner packs GPS, media and HVAC. The map's height is a real grid
 * row, so media always drops below an open map and rises when it minimizes. */
export const UtilityDock = memo(function UtilityDock({ walking = false }: { walking?: boolean }) {
  const root = useRef<HTMLElement>(null);
  const match = useMotionView((state) => Boolean(state.snapshot?.match_state));
  const reduced = usePreferencesStore((state) => state.reducedMotion);
  const groups = usePreferencesStore((state) => state.hudGroups);
  const scale = usePreferencesStore((state) => state.minimapScale);
  const climateSize = usePreferencesStore((state) => state.climateHudSize);
  const map = useHudPanelsStore((state) => state.map);
  const radio = useHudPanelsStore((state) => state.radio);
  const displayTab = useHudPanelsStore((state) => state.displayTab);
  const climate = useHudPanelsStore((state) => state.climate);
  const integrated = useDriverCockpit(state => state.active);
  const consoleReady = useDriverCockpit(state => state.console);
  const consoleEnabled = useCockpitView(state => state.centerConsole);
  const inConsole = !walking && consoleReady && consoleEnabled;
  const toggle = useHudPanelsStore.getState().toggle;
  const showMap = !walking && groups.minimap && !inConsole;
  const mapOpen = showMap && map;
  const showRadio = !walking && groups.display && !inConsole,
    showMissions = groups.missions,
    showDisplay = showRadio || showMissions,
    showClimate = !walking && groups.climate && !integrated;
  const inlinePerformance = !walking && groups.performance && showClimate && climate && climateSize === "compact";
  const separatePerformance = !walking && groups.performance && (!showClimate || (climate && climateSize === "full"));
  const missionsOpen = showMissions && radio && (!showRadio || displayTab === "missions");
  useLayoutEffect(() => {
    const element = root.current, hud = element?.closest('.driving-hud,.hub-controls');
    if (!element || !hud) return;
    // Run only when the layout changes. Snapshot positions and telemetry never
    // poll geometry; gauges, the score and corner actions own space before
    // the utility column. Pause and the driving actions own their own space.
    const upperTargets = () => [...hud.querySelectorAll('.hud-top-left,.instrument-hud,.teammate-hud,.hub-target'), ...document.querySelectorAll('.ctf-match-hud,.gameplay-header')];
    const physicalTargets = () => [...hud.querySelectorAll('.mechanical-shifter,.mechanical-handbrake,.driving-pedals,.wheel-hud,.world-cockpit-wheel,.world-cockpit-console,.ignition-hud,.console-foot-controls > .hud-group,.turret-aim-module,.turret-actions,.drive-comms-slot,.hub-comms-slot,.hub-actions,.hub-move-stick,.hub-quest-dialogue')];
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
      // A deliberately selected Missions app keeps its opener and Clear ahead
      // of the map/media in a short physical-control gap. This is presentation
      // order only; it never changes map collapse or radio preferences.
      const priority = String(missionsOpen && available < 260);
      if (element.dataset.missionPriority !== priority) element.dataset.missionPriority = priority;
      const scrollable = element.scrollHeight > available + 1;
      const value = String(scrollable);
      if (element.dataset.scrollable !== value) element.dataset.scrollable = value;
      element.tabIndex = scrollable ? 0 : -1;
    };
    resetBaseline();
    window.addEventListener('resize', resetBaseline);
    const stop = observeHudLayout(hud, readTargets, measure, hud.parentElement ?? hud);
    return () => {stop();window.removeEventListener('resize', resetBaseline);};
  }, [groups, radio, climate, climateSize, match, walking, missionsOpen, integrated, inConsole]);
  if (!showMap && !showDisplay && !showClimate && !separatePerformance && (walking || !groups.hazards)) return null;
  return (
    <aside
      ref={root}
      className="hud-utilities"
      data-reduced-motion={reduced}
      aria-label={walking ? "Mission widgets" : "Navigation and cabin widgets"}
      data-walking={walking}
      data-map-open={mapOpen}
      data-radio-open={showDisplay && radio}
      data-panels-open={(showDisplay && radio) || (showClimate && climate)}
      style={{ "--minimap-scale": scale } as CSSProperties}
    >
      <span className="utility-scroll-cue" aria-hidden="true">Scroll controls ↕</span>
      <div className="utility-map-row">
        {showMap && <Minimap />}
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
      {(separatePerformance || (!walking && groups.hazards && !showClimate)) && (
        <section className="utility-readouts" aria-label="Independent HUD readouts">
          {separatePerformance && <div data-hud-group="performance"><CabinPerformance /></div>}
          {groups.hazards && !showClimate && <div data-hud-group="hazards"><HazardButton round /></div>}
        </section>
      )}
    </aside>
  );
});
