import { useInstalledNitrous } from "./cabinLayout";
import {EngineHud} from "./EngineShop";
import {TuningHud} from "./GarageTuner";
import {hasProfile} from "../../vehicles/tuning/geometry";
import { observeSuspension, suspensionDirty, suspensionView } from "../preview/suspensionPreview";
import { stockTires, tiresFor } from "../../net/tireSetup";
import { hasChassisOffsets, observeTune, savedTune } from "../../vehicles/tuning/store";
import { buildFor, subscribeRide } from "../../net/rideSetup";
import { VEHICLE_APPEARANCE_TABS, STOCK_VEHICLE_SUMMARY, vehicleStudioSection } from "./vehicleStudioTabs";
import { observeWorkshopViewport } from "../preview/workshopViewport";
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { GameButton } from "../../components/GameButton";
import { SecondaryTabRow } from "../../components/menus/SecondaryTabRow";
import { MenuPanelHeading } from "../../components/menus/CollapsibleMenuPanel";
import type { VehicleStudioTab } from "./vehicleStudioStore";
import { getPerformanceReadouts, getVehicleStockPerformance, getVehicleTuningLimits, type VehiclePerformanceSummary } from "./vehiclePerformance";

import { VehicleGarageIcon } from "./VehicleGarageIcon";
import { VehicleDrivetrainSummary } from "./VehicleDrivetrainSummary";
import { UpgradePreviewContext, type UpgradePreview } from "./upgradePreviewContext";
import { VehicleUpgradeProgress } from "./VehicleMods";
import { garageSpec, subscribeGarageSpecs } from "../../net/garageSpecs";
import catalog from "../../../../avenlab-server/src/assets/vehicle-mods.json";
import { vehicleSystems } from "../../vehicles/vehicleSystems";
import { PreviewZoom } from "../preview/PreviewZoom";

type GarageStat = { key: string; label: string; valueText: string; ratio: number; title?: string };

function GarageStatCell({ row, stock }: { row: GarageStat; stock?: GarageStat }) {
  const changed = Boolean(stock && stock.valueText !== row.valueText);
  const timed = row.key === "acceleration" || row.key === "quarter_mile";
  const improved = changed && stock && row.ratio > stock.ratio;
  const lower = changed && stock && row.ratio < stock.ratio;
  return <div className="hud-stat" data-stat={row.key}
    data-change={improved ? "gain" : lower ? "loss" : undefined}
    title={stock ? `${row.label} · Stock ${stock.valueText}` : row.title}>
    <VehicleGarageIcon name={row.key} />
    <span>{row.label}</span>
    <strong>{changed && (improved || lower) && <i aria-label={improved ? "Better than stock" : "Below stock"}>{(timed ? lower : improved) ? "▲" : "▼"}</i>}{row.valueText}</strong>
    <div className="hud-track" aria-hidden="true">
      <i style={{ width: Math.min(100, row.ratio * 80) + "%" }} />
      {changed && stock && <b style={{ left: stock.ratio * 80 + "%" }} />}
    </div>
  </div>;
}

function OverlayHeading({ title, label, open, target, toggle }: {
  title: string; label?: string; open: boolean; target: string; toggle: () => void;
}) {
  return <div data-controller-row><button type="button" className="hud-heading" onClick={toggle}
    aria-label={`${open ? "Minimize" : "Expand"} ${title.toLowerCase()}`} aria-controls={target} aria-expanded={open}>
    <span>{title}</span>{label && <strong>{label}</strong>}
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d={open ? "M3 10l5-5 5 5" : "M3 6l5 5 5-5"} />
    </svg>
  </button></div>;
}

export function VehicleStudioTabIcon({tab}:{tab:VehicleStudioTab}) {
  const paths:Record<VehicleStudioTab,string>={
    engine:"M7 3h8M11 3v4M2 9v7m0-4h3m0-5h10l2 3h2V8h3v10h-3v-2h-2l-2 4H8l-3-4Z",
    tuning:"M3 5h3m4 0h11M3 12h11m4 0h3M3 19h6m4 0h8M6 3h4v4H6zM14 10h4v4h-4zM9 17h4v4H9z",
    abilities:"M13 2 4 14h7l-1 8 10-12h-7l1-8Z",
    performance:"M4 20V11M9 20V5M14 20v-8M19 20V8M2 20h20",
    paint:"m14 6 4 4M4 20l4-1 11-11a2.8 2.8 0 0 0-4-4L4 15l-1 5Z",
    body:"M3 14h18l-1.5-5a2 2 0 0 0-2-1.5h-9A2 2 0 0 0 6.5 9L5 14Zm1 0v4h2m14-4v4h-2M7 18h10m-9-2.5h.01m10 0h.01",
    lighting:"M3 10a6 6 0 0 1 0 4h8V10H3Zm11-1 7-4m-7 7h8m-8 3 7 4",
    studio:"M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21a8 8 0 0 1 16 0Z",
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[tab]}/></svg>;
}

export function VehicleStudio({
  name,
  role,
  note,
  vehicleId,
  speedUnit,
  stages = {},
  summary = STOCK_VEHICLE_SUMMARY,
  tab,
  footer,
  preview,
  controls,
  appearanceHud,
  changeTab,
  children,
}: {
  name: string;
  role: string;
  note: string;
  vehicleId: string;
  speedUnit: "kmh" | "mph";
  stages?: Record<string, number>;
  summary?: VehiclePerformanceSummary;
  tab: VehicleStudioTab;
  changeTab: (tab: VehicleStudioTab) => void;
  footer?: ReactNode;
  preview?: ReactNode;
  controls?: ReactNode;
  appearanceHud?: ReactNode;
  children: ReactNode;
}) {
  type Panel = VehicleStudioTab | "stats" | "drivetrain";
  const [collapsedPanels, setCollapsedPanels] = useState<Partial<Record<Panel, boolean>>>({});
  const [draft, showPreview] = useState<UpgradePreview | null>(null);
  const [more, setMore] = useState(false);
  const [readings, setReadings] = useState(false);
  const projected = tab === "performance" && !collapsedPanels.performance ? draft : null;
  const displaySummary = projected?.summary ?? summary;
  const displayStages = projected?.stages ?? stages;
  const inspector = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (inspector.current) inspector.current.scrollTop = 0;
  }, [tab, vehicleId]);
  const collapsed = Boolean(collapsedPanels[tab]);
  const toggle = (panel: Panel) => {
    if (panel === "drivetrain") { setMore(false); setReadings(false); }
    if (panel === "stats") setReadings(false);
    setCollapsedPanels(previous => ({ ...previous, [panel]: !previous[panel] }));
  };
  const toggleReadings = () => {
    // On short landscape displays, leave a single tap target for the other overlay.
    if (window.matchMedia?.("(orientation: landscape) and (max-height: 560px)").matches) {
      setCollapsedPanels(previous => ({ ...previous, drivetrain: !readings }));
    }
    setReadings(!readings);
    setMore(false);
  };
  const contentId = useId();
  const zoom = preview ? null : <PreviewZoom vertical />;

  const section = vehicleStudioSection(tab);
  const limits = getVehicleTuningLimits(vehicleId);
  const systems = vehicleSystems(vehicleId);
  const bottle = useInstalledNitrous(vehicleId);
  const marine = systems === "marine";
  const drivetrainTitle = marine ? "Propulsion" : "Drivetrain";
  const stage = (id: string) => Math.max(0, Math.min(limits.maxStage, displayStages[id] ?? 0));
  const spec = useSyncExternalStore(subscribeGarageSpecs, () => garageSpec(vehicleId));
  const ride = useSyncExternalStore(observeSuspension, () => suspensionView(vehicleId).road);
  const roadMM = useSyncExternalStore(observeSuspension, () => suspensionView(vehicleId).roadMM);
  const ridePreview = useSyncExternalStore(observeSuspension, () => suspensionDirty(vehicleId));
  const gearbox = useSyncExternalStore(subscribeRide, () => buildFor(vehicleId).gearbox);
  const layout = marine ? "PROP & RUDDER" : systems === "tracked" ? "TRACK DRIVE"
    : spec?.diff === "auto4" ? "RWD → 4WD" : spec?.drive ?? "—";
  // Reapply the same stage effects as the server even outside the Mods tab.
  const resolved = spec ? {
    ...displaySummary,
    mu_base: spec.mu * (1 + stage("tires") * catalog.tires.effects.mu_base),
    suspension_damping_ratio: spec.damping * (1 + stage("suspension") * catalog.suspension.effects.suspension_damping_ratio),
  } : displaySummary;
  const rows = getPerformanceReadouts(resolved, speedUnit, vehicleId)
    .filter(row => systems !== "road" || spec || row.key !== "mu_base");
  const stockRows = getPerformanceReadouts(getVehicleStockPerformance(vehicleId, spec), speedUnit, vehicleId);
  const keys = marine ? ["engine_force", "max_speed", "hull_hp", "mass", "length", "beam"]
    : ["engine_force", "max_speed", "acceleration", "quarter_mile", "mu_base", "brake_force"];
  const readouts = rows.filter(row => keys.includes(row.key)).sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
  const hasDetails = marine || Boolean(spec || rows.some(row => row.key === "fuel_economy"));
  const customTires = useSyncExternalStore(subscribeRide, () => tiresFor(vehicleId) !== stockTires);
  const customChassis = useSyncExternalStore(observeTune, () => hasChassisOffsets(savedTune(vehicleId)));
  const tuned = customTires || customChassis || Object.values(stages).some(value => value > 0) || gearbox !== "stock" || Object.values(ride).some(value => value !== 0);
  const stockCooling = getVehicleStockPerformance(vehicleId).cooling_multiplier ?? 1;
  const coolingBonus = Math.round(((displaySummary.cooling_multiplier ?? stockCooling) / stockCooling - 1) * 100);
  const indicators: GarageStat[] = [
    ...(systems === "road" && bottle ? [{ key: "nitrous", label: "NITROUS", valueText: stage("nitrous") ? `STAGE ${stage("nitrous")}` : "STOCK", ratio: stage("nitrous") / limits.maxStage * 1.25, title: "Selected nitrous upgrade stage" }] : []),
    { key: "intercooler", label: "COOLING", valueText: coolingBonus ? `+${coolingBonus}%` : "STOCK", ratio: 1 + coolingBonus / 100, title: "Cooling capacity relative to stock" },
  ];
  const styling = Boolean(appearanceHud) && section === "paint";
  const panelTitle = styling ? "Appearance" : tab === "engine" ? "Powertrain" : tab === "tuning" ? "Chassis" : tab === "performance" ? "Upgrades" : VEHICLE_APPEARANCE_TABS.find(item => item.id === tab)?.label ?? "Abilities";
  const panelOwner = !styling && section === "paint" ? "vehicle-appearance-tab-" + tab : "vehicle-studio-tab-" + tab;

  return (
    <div className={`vehicle-studio${tab === "abilities" ? " vehicle-studio--abilities" : ""}`}>
      <div className="vehicle-studio-main" data-performance={tab === "performance" || tab === "tuning" || tab === "engine" || undefined} data-styling={styling || undefined}>
        <div className="vehicle-studio-preview-area" ref={observeWorkshopViewport} data-workshop-viewport>{preview}{controls}</div>
        <div className="vehicle-studio-inspector" ref={inspector} data-studio-tab={tab}>
          {!styling && section === "paint" && <SecondaryTabRow className="workshop-appearance-tabs" aria-label="Vehicle appearance" data-controller-tab-only>
            {VEHICLE_APPEARANCE_TABS.map(item => <GameButton key={item.id} variant="custom" role="tab"
              id={`vehicle-appearance-tab-${item.id}`} aria-selected={item.id === tab} aria-controls="vehicle-studio-tab-panel"
              onPress={() => changeTab(item.id)}>{item.label}</GameButton>)}
          </SecondaryTabRow>}
          {tab === "abilities" ? <section className="vehicle-studio-reference" role="tabpanel" id="vehicle-studio-tab-panel" aria-labelledby={panelOwner}>{children}</section>
          : <section className={styling ? "vehicle-studio-panel appearance-gallery" : tab === "performance" || tab === "tuning" || tab === "engine" ? "vehicle-studio-panel performance-gallery" : "vehicle-studio-panel menu-panel-frame"} data-collapsed={collapsed}
            role="tabpanel" id="vehicle-studio-tab-panel" aria-labelledby={panelOwner}>
            <MenuPanelHeading title={panelTitle} contentId={contentId} collapsed={collapsed} toggle={() => toggle(tab)}>
              {tab === "performance" && <>
                <span className="gallery-limit">{limits.className} · Max stage {limits.maxStage}</span>
                <VehicleUpgradeProgress vehicle={vehicleId} stages={stages} maxStage={limits.maxStage} />
              </>}
            </MenuPanelHeading>
            <div id={contentId} hidden={collapsed} className="vehicle-studio-panel-content" data-controller-row={tab !== "paint" && tab !== "performance" && tab !== "tuning" && tab !== "engine" || undefined} data-controller-columns="1"
              onFocus={event => (event.target as HTMLElement).scrollIntoView?.({ block: "nearest", inline: "nearest" })}>
              <UpgradePreviewContext.Provider value={{ showPreview, speedUnit }}>{children}</UpgradePreviewContext.Provider>
            </div>
            {!collapsed && footer && <div className="vehicle-studio-panel-actions" data-controller-row>{footer}</div>}
          </section>}
        </div>
        {styling && appearanceHud}
        {tab === "engine" && <EngineHud vehicle={vehicleId} name={name}/>}
        {tab === "tuning" && hasProfile(vehicleId) && <TuningHud vehicle={vehicleId} name={name}/>}
        {tab === "performance" && <aside className="vehicle-studio-details" aria-label="Vehicle details and performance"
          data-preview={projected || ridePreview ? "true" : undefined} data-readings={readings} data-more={more}>
          <header className="hud-id" title={`${role} · ${note}`}>
            <h2>{name}</h2>
            <span>{projected || ridePreview ? "Preview" : tuned ? "Tuned" : "Stock"}</span>
          </header>
          <section className="vehicle-studio-baseline" aria-label="Stats">
            <OverlayHeading title="Stats" open={!collapsedPanels.stats} target={contentId + "-stats"} toggle={() => toggle("stats")} />
            <div className="stats-readings" id={contentId + "-stats"} hidden={collapsedPanels.stats}>
              <div className="hud-readouts" aria-label="Vehicle performance statistics">
                {readouts.map(row => <GarageStatCell key={row.key} row={row} stock={stockRows.find(item => item.key === row.key)} />)}
              </div>
              <div className="hud-indicators">{indicators.map(row => <span key={row.key} data-stat={row.key} title={row.title}>
                <VehicleGarageIcon name={row.key} /><span>{row.label}</span><strong>{row.valueText}</strong></span>)}
              </div>
              <div className="hud-only-small" data-controller-row><button type="button" className="hud-more"
                aria-expanded={readings} onClick={toggleReadings}>{readings ? "Fewer stats" : "All stats"}</button></div>
            </div>
          </section>
          <section className="vehicle-studio-drivetrain" aria-label={drivetrainTitle}>
            <OverlayHeading title={drivetrainTitle} label={layout === "—" ? undefined : layout} open={!collapsedPanels.drivetrain}
              target={contentId + "-drivetrain"} toggle={() => toggle("drivetrain")} />
            <div className="drivetrain-readings" id={contentId + "-drivetrain"} hidden={collapsedPanels.drivetrain}>
              <VehicleDrivetrainSummary id={contentId + "-specs"} vehicle={vehicleId} speedUnit={speedUnit} weight={rows.find(row => row.key === "mass")?.valueText ?? "—"}
                economy={rows.find(row => row.key === "fuel_economy")?.valueText}
                spec={spec && { ...spec, sag: Math.round(spec.sag / (1 + ride.spring / 10)), clearance: spec.clearance + roadMM }}
                layout={layout} damping={resolved.suspension_damping_ratio} yawDamping={displaySummary.angular_damping}
                expanded={hasDetails && more}
                heading={hasDetails && <OverlayHeading title="Full specs" open={more} target={contentId + "-specs"}
                  toggle={() => { setMore(!more); setReadings(false); }} />} />
            </div>
          </section>
        </aside>}
      </div>
      {zoom}
    </div>
  );
}
