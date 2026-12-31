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
import { readCockpitKeepouts, subscribeCockpitKeepouts } from "../../vehicles/cockpit/cockpitKeepouts";

import { observeHudLayout, setHudStyle } from "./observeHudLayout";
import { placeNativeUtility, type UtilityObstacle } from "./utilityPlacement";
import "./utilityDock.css";

/** One layout owner packs GPS, media and HVAC. The map's height is a real grid
 * row, so media always drops below an open map and rises when it minimizes. */
export const UtilityDock = memo(function UtilityDock({ walking = false, cockpitPresentation }: {
  walking?: boolean; cockpitPresentation?: { active: boolean; console: boolean };
}) {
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
  const liveIntegrated = useDriverCockpit(state => state.active);
  const liveConsoleReady = useDriverCockpit(state => state.console);
  const integrated = cockpitPresentation?.active ?? liveIntegrated;
  const consoleReady = cockpitPresentation?.console ?? liveConsoleReady;
  // Projection size and visibility change on every turn. The fitted console
  // owns the widgets for the whole driving session, including a look away.
  const inConsole = !walking && integrated && consoleReady;
  const toggle = useHudPanelsStore.getState().toggle;
  const showMap = !walking && groups.minimap && !inConsole;
  const mapOpen = showMap && map;
  const showRadio = !walking && groups.display && !inConsole,
    showMissions = groups.missions && (!inConsole || displayTab === "missions"),
    showDisplay = showRadio || showMissions,
    showClimate = !walking && groups.climate && !integrated;
  const inlinePerformance = !walking && groups.performance && showClimate && climate && climateSize === "compact";
  const separatePerformance = !walking && !inConsole && groups.performance && (!showClimate || (climate && climateSize === "full"));
  const separateHazards = !walking && !inConsole && groups.hazards && !showClimate;
  const missionsOpen = showMissions && radio && (!showRadio || displayTab === "missions");
  useLayoutEffect(() => {
    const element = root.current, hud = element?.closest('.driving-hud,.hub-controls');
    if (!element || !hud) return;
    // Run only when the layout changes. Snapshot positions and telemetry never
    // poll geometry; gauges, the score and corner actions own space before
    // the utility column. Pause and the driving actions own their own space.
    const upperTargets = () => [...hud.querySelectorAll('.hud-top-left,.instrument-hud,.teammate-hud,.hub-target'), ...document.querySelectorAll('.ctf-match-hud,.gameplay-header')];
    const physicalTargets = () => [...hud.querySelectorAll('.mechanical-shifter,.mechanical-handbrake,.driving-pedals,.wheel-hud,.ignition-hud,.console-foot-controls > .hud-group,.turret-aim-module,.turret-actions,.drive-comms-slot,.hub-comms-slot,.hub-actions,.hub-move-stick,.hub-quest-dialogue')];
    const readTargets = () => [element, ...upperTargets(), ...physicalTargets()];
    let selectedLeft: number | undefined;
    let measured: { left: number; right: number; alternateLeft: number; baseline: number;
      top: number; contentHeight: number; upper: UtilityObstacle[]; blockers: UtilityObstacle[] } | undefined;
    const place = () => {
      if (!measured) return;
      let top = measured.top, available: number;
      if (integrated && !walking) {
        // Physical part reservations never depend on hit-target rejection or
        // this panel's position. Motion consumes cached DOM geometry only.
        const native = readCockpitKeepouts().map(rect => ({ left: rect.x, right: rect.x + rect.width,
          top: rect.y, bottom: rect.y + rect.height }));
        const preferredLeft = selectedLeft ?? measured.left;
        const position = placeNativeUtility({ width: measured.right - measured.left,
          preferredLeft, alternateLeft: preferredLeft === measured.left ? measured.alternateLeft : measured.left, top: measured.baseline,
          bottom: window.innerHeight - 12, contentHeight: measured.contentHeight,
          blockers: [...measured.upper, ...measured.blockers, ...native] });
        top = position.top; available = position.available;
        selectedLeft = position.left;
        setHudStyle(element, 'left', `${position.left}px`);
        setHudStyle(element, 'right', 'auto');
      } else {
        // Ordinary HUD modes keep their existing right-column layout.
        let bottom = window.innerHeight - 12;
        for (const rect of measured.blockers) {
          if (rect.right <= measured.left || rect.left >= measured.right || rect.bottom + 8 <= top) continue;
          if (rect.top - 8 - top >= 44) { bottom = Math.min(bottom, rect.top - 8); break; }
          top = Math.max(top, rect.bottom + 8);
        }
        available = Math.max(0, bottom - top);
      }
      setHudStyle(element, 'top', `${top}px`);
      setHudStyle(element, 'max-height', `${available}px`);
      // A deliberately selected Missions app keeps its opener and Clear ahead
      // of the map/media in a short physical-control gap. This is presentation
      // order only; it never changes map collapse or radio preferences.
      const priority = String(missionsOpen && available < 260);
      if (element.dataset.missionPriority !== priority) element.dataset.missionPriority = priority;
      const scrollable = measured.contentHeight > available + 1;
      const value = String(scrollable);
      if (element.dataset.scrollable !== value) element.dataset.scrollable = value;
      element.tabIndex = scrollable ? 0 : -1;
    };
    const measure = () => {
      // Resolve both CSS safe-area edge anchors only on real layout changes.
      // Position writes below do not resize this owner or poll it each frame.
      element.style.removeProperty('top');
      element.style.removeProperty('left');
      element.style.removeProperty('right');
      const bounds = element.getBoundingClientRect();
      selectedLeft = undefined;
      let alternateLeft = bounds.left;
      if (integrated && !walking) {
        element.style.left = 'max(10px, env(safe-area-inset-left))';
        element.style.right = 'auto';
        alternateLeft = element.getBoundingClientRect().left;
      }
      const upper = upperTargets().map(node => node.getBoundingClientRect()).filter(rect => rect.width && rect.height);
      let top = bounds.top;
      for (const rect of upper) {
        if (rect.right > bounds.left && rect.left < bounds.right) top = Math.max(top, rect.bottom + 8);
      }
      measured = { left: bounds.left, right: bounds.right, alternateLeft, baseline: bounds.top,
        top, contentHeight: element.scrollHeight, upper,
        blockers: physicalTargets().map(node => node.getBoundingClientRect())
          .filter(rect => rect.width && rect.height)
          .sort((a, b) => a.top - b.top) };
      place();
    };
    const stop = observeHudLayout(hud, readTargets, measure, hud.parentElement ?? hud);
    const stopKeepouts = subscribeCockpitKeepouts(place);
    return () => {stopKeepouts();stop();};
  }, [groups, radio, climate, climateSize, match, walking, showDisplay, missionsOpen, integrated, inConsole]);
  if (!showMap && !showDisplay && !showClimate && !separatePerformance && !separateHazards) return null;
  return (
    <aside
      ref={root}
      className="hud-utilities"
      data-reduced-motion={reduced}
      aria-label={walking ? "Mission widgets" : "Navigation and cabin widgets"}
      data-walking={walking}
      data-native-console={inConsole}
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
          <ConsoleDisplay showRadio={showRadio} showMissions={showMissions} compactMissions={inConsole} onMinimize={() => toggle("radio")} />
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
      {(separatePerformance || separateHazards) && (
        <section className="utility-readouts" aria-label="Independent HUD readouts">
          {separatePerformance && <div data-hud-group="performance"><CabinPerformance /></div>}
          {separateHazards && <div data-hud-group="hazards"><HazardButton round /></div>}
        </section>
      )}
    </aside>
  );
});
