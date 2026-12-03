import { memo, useId } from "react";
import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { useUIStore, type CockpitTab } from "../../store/menus/uiStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { toggleRadio, useRadioStore } from "../../store/radio/radioStore";
import { useVehicleTelemetryStore } from "../../store/telemetry/vehicleTelemetryStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { useDriverCockpit } from "../../vehicles/cockpit/cockpitProjection";
import { displayPower } from "../Dashboard/dashboardModel";
import { ConsoleNavigationGlance } from "../Minimap/Minimap";
import { RadioIcon } from "./RadioIcon";
import { useCockpitView, type CenterConsoleTab } from "./cockpitView";

const tabs: { id: CenterConsoleTab; label: string; page: CockpitTab }[] = [
  { id: "nav", label: "NAV", page: "navigation" },
  { id: "radio", label: "RADIO", page: "radio" },
  { id: "car", label: "CAR", page: "vehicle" },
];
const open = (page: CockpitTab) => {
  // The existing overlay remains the one owner of expanded controls.
  if (useUIStore.getState().overlay === null) useUIStore.getState().openCockpit(page);
};
const percent = (value: number | null) => value === null || !Number.isFinite(value) ? "—" : `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`;

const NavigationReadout = memo(function NavigationReadout() {
  const title = useNavigationStore(s => s.mission?.title ?? (s.destination ? "GPS DESTINATION" : "NAVIGATION"));
  const showMap = usePreferencesStore(s => s.hudGroups.minimap);
  return <div className="center-console-navigation">
    {showMap && <ConsoleNavigationGlance />}
    <button type="button" className="center-console-open" aria-label="Open center console navigation" onClick={() => open("navigation")}>
      <strong>{title}</strong><small>OPEN GPS ↗</small>
    </button>
  </div>;
});

const RadioReadout = memo(function RadioReadout() {
  const radio = useRadioStore();
  return <div className="center-console-radio">
    <button type="button" className="center-console-open" aria-label="Open center console radio" onClick={() => open("radio")}>
      <strong>{radio.powered ? radio.title || radio.track : "RADIO OFF"}</strong>
      <small>{radio.powered ? radio.artist || "SOURCE & VOLUME ↗" : "POWER & SOURCE ↗"}</small>
    </button>
    <button type="button" className="center-console-play" aria-label="Center console radio play or pause" aria-pressed={radio.playing}
      disabled={!radio.powered} onClick={() => void toggleRadio()}><RadioIcon name={radio.playing ? "pause" : "play"} /></button>
    <ScreenNotice message={radio.message} eventId={radio.messageId} />
    <ScreenNotice message={radio.equipmentNotice} />
  </div>;
});

const CarReadout = memo(function CarReadout() {
  const data = useVehicleTelemetryStore(s => s.data);
  const power = displayPower(data);
  const live = data.signal === "live" && (power === "on" || power === "cranking" || power === "running");
  const condition = live ? data.conditionFraction : null, nitrous = live ? data.boostFraction : null;
  const temperature = live && data.tempC !== null && Number.isFinite(data.tempC) ? `${Math.round(data.tempC)}°C` : "—";
  return <button type="button" className="center-console-open" aria-label="Open center console car controls" onClick={() => open("vehicle")}>
    <strong>{percent(condition)} CONDITION</strong>
    <small>ENGINE {temperature} · NITROUS {percent(nitrous)}</small>
  </button>;
});

/** A compact real head unit: small faces keep three full-size launch targets;
 * larger projections add a live page. Expanded reading uses the existing menu. */
export const CenterConsoleDisplay = memo(function CenterConsoleDisplay() {
  const tab = useCockpitView(s => s.consoleTab);
  const readout = useDriverCockpit(s => s.consoleReadout);
  const id = useId();
  return <div className="center-console-display" data-readout={readout} aria-label="Center console">
    {readout && <div id={`${id}-page`} role="tabpanel" aria-labelledby={`${id}-${tab}`} className="center-console-page">
      {tab === "nav" ? <NavigationReadout /> : tab === "radio" ? <RadioReadout /> : <CarReadout />}
    </div>}
    <nav className="center-console-tabs" role="tablist" aria-label="Center console pages" onKeyDown={event => {
      const index = tabs.findIndex(item => item.id === tab);
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "ArrowRight" ? (index + 1) % tabs.length : -1;
      if (next < 0) return;
      event.preventDefault(); event.stopPropagation();
      useCockpitView.setState({ consoleTab: tabs[next].id });
      event.currentTarget.querySelector<HTMLButtonElement>(`[data-console-tab="${tabs[next].id}"]`)?.focus();
    }}>
      {tabs.map(item => <button key={item.id} id={`${id}-${item.id}`} data-console-tab={item.id} type="button" role="tab"
        aria-selected={tab === item.id} aria-controls={readout ? `${id}-page` : undefined} tabIndex={tab === item.id ? 0 : -1}
        aria-label={readout ? item.label : `Open ${item.label === "NAV" ? "navigation" : item.label === "RADIO" ? "radio" : "car controls"}`}
        onClick={() => { useCockpitView.setState({ consoleTab: item.id }); if (!readout) open(item.page); }}>{item.label}</button>)}
    </nav>
  </div>;
});
