import { useInstalledNitrous } from "./cabinLayout";
import { hasNitrousFit } from "../../vehicles/nitrousFits";
import { NitrousMounts, type NitrousEditor } from "./NitrousMounts";
import {projectBuild,installedEngine,kits} from "../../vehicles/engine/engineBuild";
import {hasProfile} from "../../vehicles/tuning/geometry";
import { upgradeDetail } from "../preview/vehicleDetailViews";
import { upgradeArt, upgradeGroups, type UpgradeGroup } from "./upgradeGroups";
import partsSheet from "./performanceParts.webp";
import { SuspensionShop, type RideView } from "./SuspensionShop";
import { usePreferencesStore } from "../../store/preferences";
import rideParts from "./suspensionParts.webp";
import "../../theme/suspensionShop.css";
import { resetChassisPreview } from "../../vehicles/tuning/store";
import { TireControls } from "./TireControls";
import { supportsTires, stockTires } from "../../net/tireSetup";
import { installedGear } from "./buildRecipe";
import { buildFor, saveBuild, subscribeRide, saveTires, saveRide, stockRide } from "../../net/rideSetup";
import { garageSpec, subscribeGarageSpecs } from "../../net/garageSpecs";
import { useContext, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type Ref, type CSSProperties, type ReactNode } from "react";
import catalog from "../../../../avenlab-server/src/assets/vehicle-mods.json";
import type { VehiclePerformanceSummary } from "./vehiclePerformance";
import { useVehicleStudioStore } from "./vehicleStudioStore";
import { drivetrainProfileFor } from "./vehicleDrivetrainOptions";
import { getVehicleTuningLimits } from "./vehiclePerformance";
import { vehicleSystems } from "../../vehicles/vehicleSystems";

import { StagePicker } from "./StagePicker";
import { UpgradePreviewContext } from "./upgradePreviewContext";
import { VehicleGarageIcon } from "./VehicleGarageIcon";

const PARTS = Object.entries(catalog);
const PARTS_BY_SYSTEM = {
  road: PARTS.filter(([,part]) => part.systems.includes("road")),
  tracked: PARTS.filter(([,part]) => part.systems.includes("tracked")),
  marine: PARTS.filter(([,part]) => part.systems.includes("marine")),
};

function upgradeStage(stages: Record<string, number>, id: string, maxStage: number) {
  return Math.max(0, Math.min(maxStage, stages[id] ?? 0));
}

function UpgradeBars({ value, max, label, bars = max }: { value: number; max: number; label: string; bars?: number }) {
  return (
    <span className="vehicle-upgrade-segments" role="meter" aria-label={label}
      aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} title={`${value} / ${max} stages`}>
      {Array.from({ length: bars }, (_, index) => (
        <i key={index} aria-hidden="true" style={{
          "--bar-fill": `${Math.max(0, Math.min(1, value * bars / max - index)) * 100}%`,
        } as CSSProperties} />
      ))}
    </span>
  );
}

export function VehicleUpgradeProgress({ vehicle, stages, maxStage }: { vehicle: string; stages: Record<string, number>; maxStage: number }) {
  const bottle = useInstalledNitrous(vehicle);
  const parts = PARTS_BY_SYSTEM[vehicleSystems(vehicle)].filter(([id]) => id !== "nitrous" || bottle);
  const installed = parts.reduce((total, [id]) => total + upgradeStage(stages, id, maxStage), 0);
  return <UpgradeBars value={installed} max={parts.length * maxStage} bars={5} label="Installed upgrade stages" />;
}

function GroupPicture({ group }: { group: UpgradeGroup }) {
  const index = upgradeArt[group.id];
  return <span className="upgrade-picture" aria-hidden="true" style={{
    backgroundImage: `url("${partsSheet}")`,
    backgroundPosition: `${index % 3 * 50}% ${Math.floor(index / 3) * 50}%`,
  }} />;
}

export type UpgradeNavigation = { back: () => boolean; cycle: (direction: number) => void };
type PartId = keyof typeof catalog;

export function VehicleMods({
  vehicle,
  nitrous,
  stages,
  onStagesChange,
  onSummaryChange,
  onFooterChange,
  navigation,
}: {
  navigation?: Ref<UpgradeNavigation>;
  vehicle: string;
  nitrous: NitrousEditor;
  stages: Record<string, number>;
  onStagesChange: (stages: Record<string, number>) => void;
  onSummaryChange?: (summary: VehiclePerformanceSummary) => void;
  onFooterChange?: (footer: ReactNode | null) => void;
}) {
  const systems = vehicleSystems(vehicle);
  const bottle = useInstalledNitrous(vehicle);
  const groups = useMemo(() => bottle ? upgradeGroups[systems] : upgradeGroups[systems].map(group => ({
    ...group, parts: group.parts.filter(id => id !== "nitrous"),
  })), [systems, bottle]);
  const limits = useMemo(() => getVehicleTuningLimits(vehicle), [vehicle]);
  // Fitting or removing a bottle changes the Engine parts while it is open.
  const [groupId, setGroupId] = useState<UpgradeGroup["id"]>();
  const group = groups.find(item => item.id === groupId);
  const [partId, setPartId] = useState<PartId | null>(null);
  const [shopping,setShopping] = useState<"suspension" | "nitrous" | null>(null);
  const reducedMotion=usePreferencesStore(s=>s.reducedMotion);
  const shopLink=useRef<HTMLButtonElement>(null);
  const view = (angle: RideView, explicit = false) => {
    const camera = useVehicleStudioStore.getState();
    camera.focusDetail(angle, true);
    if (explicit && !camera.followEdits) camera.focusDetail(angle);
  };
  // Only offer fitting on audited models with four independent hub transforms.
  const shopSupported = systems === "road" && hasProfile(vehicle);
  const [choice, setChoice] = useState(0);
  const { speedUnit, showPreview } = useContext(UpgradePreviewContext);
  const lastPart = useRef<PartId | null>(null);
  const lastGroup = useRef<UpgradeGroup["id"] | undefined>(undefined);
  const page = useRef<HTMLElement>(null);

  const choose = useCallback((next: UpgradeGroup | null) => {
    setShopping(null);
    setPartId(null);
    setGroupId(next?.id);
    useVehicleStudioStore.getState().focusDetail(next?.detail ?? null, true);
  }, []);

  function back() {
    if (!group || page.current?.closest("[hidden]")) return false;
    const gearBack = page.current?.querySelector<HTMLButtonElement>("[data-gear-back]");
    if (gearBack) { gearBack.click(); return true; }
    if(shopping) {
      setShopping(null);
      useVehicleStudioStore.getState().focusDetail(group.detail ?? null, true);
      return true;
    }
    if (partId) setPartId(null);
    else choose(null);
    return true;
  }

  function cycle(direction: number) {
    if (page.current?.closest("[hidden]")) return;
    if (shopping === "nitrous") {
      const target = page.current?.querySelector<HTMLElement>('[data-trunk-prop][aria-pressed="false"]:not([aria-disabled=true])');
      target?.focus();
      target?.click();
      return;
    }
    if (shopping === "suspension") {
      const cards = Array.from(page.current?.querySelectorAll<HTMLButtonElement>("[data-kit]") ?? []);
      if (!cards.length) return;
      const index = cards.findIndex(button => button.getAttribute("aria-pressed") === "true");
      const next = index < 0 ? direction > 0 ? 0 : cards.length - 1
        : (index + direction + cards.length) % cards.length;
      cards[next].focus();
      cards[next].click();
      return;
    }
    if (partId) {
      const count = limits.maxStage + 1;
      setChoice(previous => (previous + count + direction) % count);
      return;
    }
    const index = group ? groups.indexOf(group) : direction > 0 ? -1 : 0;
    choose(groups[(index + direction + groups.length) % groups.length]);
  }

  const previousShop=useRef<typeof shopping>(null);
  useLayoutEffect(()=>{
    if(shopping===previousShop.current)return;
    previousShop.current=shopping;
    const target=shopping?page.current?.querySelector<HTMLButtonElement>("[data-ride-close], [data-nitrous-close]"):shopLink.current;
    target?.focus({preventScroll:true});
    target?.scrollIntoView?.({block:"nearest"});
    const scroll=page.current?.closest(".vehicle-studio-panel-content");
    if(shopping && scroll)scroll.scrollTop=0;
  },[shopping]);
  useImperativeHandle(navigation, () => ({ back, cycle }));
  useLayoutEffect(() => {
    if (partId && page.current?.contains(document.activeElement)) {
      page.current.querySelector<HTMLButtonElement>("[data-stage-selected=true]")?.focus({ preventScroll: true });
    }
  }, [choice, partId]);

  useLayoutEffect(() => {
    const previous = lastGroup.current;
    const previousPart = lastPart.current;
    lastGroup.current = groupId;
    lastPart.current = partId;
    if (!groupId && !previous) return;
    const inspector = page.current?.closest(".vehicle-studio-inspector");
    if (inspector) inspector.scrollTop = 0;
    const selector = !groupId ? `[data-upgrades-open="${previous}"]`
      : partId ? "[data-stage-selected=true]"
      : previousPart ? `[data-part="${previousPart}"]` : "[data-upgrades-back]";
    const button = page.current?.querySelector<HTMLButtonElement>(selector);
    button?.focus({ preventScroll: true });
    button?.scrollIntoView?.({ block: "nearest" });
  }, [groupId, partId]);

  const spec = useSyncExternalStore(subscribeGarageSpecs, () => garageSpec(vehicle));
  const {gearbox} = useSyncExternalStore(subscribeRide, () => buildFor(vehicle));
  const induction=installedEngine(vehicle).kit;
  const labelFor=(id:keyof typeof catalog)=>id==="turbo"&&systems==="road"&&(induction==="twin"||induction==="blower")
    ? kits[induction].name : catalog[id].label;
  const finalDrive = (spec?.finalDrive ?? 0) / (1 + 0.04 * (stages.gearing ?? 0));
  const reduction = gearbox === "low" ? 1.8 : 1;
  const rpm = spec?.ratios && spec.radius
    ? Math.round((speedUnit === "mph" ? 60 * 0.44704 : 100 / 3.6) * 60 / (2 * Math.PI * spec.radius) * spec.ratios[5] * finalDrive * reduction) : 0;
  const project = useCallback((build: Record<string, number>) =>
    projectBuild(vehicle, bottle ? build : { ...build, nitrous: 0 }, gearbox, spec), [vehicle, gearbox, spec, bottle]);

  const summary = useMemo(() => project(stages), [project, stages]);
  const installedStage = partId ? upgradeStage(stages, partId, limits.maxStage) : 0;
  const preview = useMemo(() => {
    if (!partId || choice === installedStage) return null;
    const build = { ...stages, [partId]: choice };
    return { stages: build, summary: project(build) };
  }, [choice, installedStage, partId, project, stages]);
  useLayoutEffect(() => {
    showPreview(preview);
    return () => showPreview(null);
  }, [preview, showPreview]);

  function changeStage(id: PartId, value: number, button: HTMLButtonElement) {
    if ((value === 0 || value === limits.maxStage) && button === document.activeElement) {
      const other = button.parentElement?.querySelector<HTMLButtonElement>(value === 0 ? "button:last-child" : "button:first-child");
      requestAnimationFrame(() => {
        if (document.activeElement === document.body || document.activeElement === button) other?.focus({ preventScroll: true });
      });
    }
    onStagesChange({ ...stages, [id]: value });
  }

  const restore = useCallback(() => { onStagesChange({}); saveBuild(vehicle, { gearbox: "stock" }); saveRide(vehicle, stockRide); if (supportsTires(vehicle)) { saveTires(vehicle,stockTires); resetChassisPreview(vehicle); } }, [onStagesChange, vehicle]);
  const exportBuild = useCallback(() => {
    const blob = new Blob([JSON.stringify({ vehicle, ...(supportsTires(vehicle) && {running_gear: installedGear(vehicle)}), tuning: { mod_stages: bottle ? stages : { ...stages, nitrous: 0 } } }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = vehicle + "-mods.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [vehicle, stages, bottle]);

  const profile = drivetrainProfileFor(vehicle);
  const savedTransmission = useVehicleStudioStore((state) => state.transmissions[vehicle]);
  const setTransmission = useVehicleStudioStore((state) => state.setTransmission);
  const selectedTransmission = profile.defaultTransmission
    ? savedTransmission ?? profile.defaultTransmission
    : null;
  const [paddlesEnabled, setPaddlesEnabled] = useState(profile.paddleShifters);
  const [paddleVehicle, setPaddleVehicle] = useState(vehicle);
  if (paddleVehicle !== vehicle) {
    setPaddleVehicle(vehicle);
    setPaddlesEnabled(profile.paddleShifters);
  }
  useEffect(() => {
    if (profile.defaultTransmission && !profile.transmissions.includes(selectedTransmission ?? profile.defaultTransmission))
      setTransmission(vehicle, profile.defaultTransmission);
  }, [profile, selectedTransmission, setTransmission, vehicle]);

  useEffect(() => { onSummaryChange?.(summary); }, [summary, onSummaryChange]);
  useEffect(() => {
    if (group) return;
    onFooterChange?.(
      <>
        <button type="button" onClick={restore}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2 7M4 4v7h7"/></svg>Restore stock
        </button>
        <button type="button" onClick={exportBuild}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>Export build
        </button>
      </>,
    );
    return () => onFooterChange?.(null);
  }, [onFooterChange, restore, exportBuild, group]);

  return (
    <section ref={page} className="vehicle-performance-page" aria-label="Performance modifications" data-upgrade-group={group?.id}>
      {!group ? <>
        <div className="upgrade-groups" role="group" aria-label="Upgrade categories" data-controller-row data-controller-columns="2">
          {groups.map(item => {
            const installed = item.parts.reduce((sum, id) => sum + upgradeStage(stages, id, limits.maxStage), 0);
            const descriptions = item.parts.map(id => catalog[id].short).join(" · ");
            return <button type="button" className="upgrade-tile" key={item.id} data-upgrades-open={item.id}
              onClick={() => choose(item)} title={descriptions} aria-label={item.name} aria-description={`${descriptions}. ${installed} of ${item.parts.length * limits.maxStage} stages installed.`}>
              <GroupPicture group={item} />
              {installed > 0 && <span className="upgrade-tally" title="Installed stages">{installed} / {item.parts.length * limits.maxStage}</span>}
              <span className="upgrade-caption">{item.name}</span>
            </button>;
          })}
        </div>
      </> : shopping === "nitrous" ? <>
        <button type="button" className="upgrade-group-back" data-controller-row data-nitrous-close
          aria-label="Back to Engine" onClick={back}>
          <span><small>‹ {group.name}</small>Nitrous bottles</span>
          <GroupPicture group={group} />
        </button>
        <NitrousMounts vehicle={vehicle} editor={nitrous}/>
      </> : shopping === "suspension" && shopSupported ? <SuspensionShop key={vehicle} vehicle={vehicle} speedUnit={speedUnit} view={view}
        reduced={reducedMotion} close={back}/> : partId ? <>
        <button type="button" className="upgrade-group-back" data-controller-row aria-label={`Back to ${group.name}`} onClick={back}>
          <span><small>‹ {group.name}</small>{labelFor(partId)}</span>
          <GroupPicture group={group} />
        </button>
        <StagePicker vehicle={vehicle} part={partId} speedUnit={speedUnit} current={summary}
          proposed={preview?.summary ?? summary} installed={installedStage} max={limits.maxStage}
          choice={choice} select={setChoice} apply={() => {
            if (preview) onStagesChange(preview.stages);
            setPartId(null);
          }} />
      </> : <>
        <div className="upgrade-navigation" data-controller-row>
          <button type="button" className="upgrade-group-back" data-upgrades-back
            aria-label="All upgrades" onClick={back}>
            <span><small>‹ All upgrades</small>{group.name}</span>
            <GroupPicture group={group} />
          </button>
          {[-1, 1].map(direction => <button type="button" key={direction}
            aria-label={direction < 0 ? "Previous category" : "Next category"}
            onClick={() => cycle(direction)}>{direction < 0 ? "‹" : "›"}</button>)}
        </div>
        {group.id==="suspension" && shopSupported && <button type="button" data-controller-row data-ride-open aria-label="Suspension shop"
          ref={shopLink} onClick={()=>{setShopping("suspension");view("side");}}>
          Suspension shop<i aria-hidden="true" style={{"--ss-art":'url("'+rideParts+'")'} as CSSProperties}/>›
        </button>}
        {group.id === "engine" && systems === "road" && hasNitrousFit(vehicle) &&
          <button type="button" className="vehicle-upgrade-name vehicle-upgrade-inspect" ref={shopLink}
            data-controller-row data-nitrous-open onClick={() => {
              setShopping("nitrous");
              useVehicleStudioStore.getState().focusDetail(vehicle === "mini" ? "glass"
                : vehicle === "timecar" || vehicle === "enforcer" ? "nose" : "aero", true);
            }}>
            <VehicleGarageIcon name="nitrous"/>Nitrous bottles<span aria-hidden="true">›</span>
          </button>}
        {group.parts.map(id => {
          const label = labelFor(id);
          const stage = upgradeStage(stages, id, limits.maxStage);
          const detail = systems === "road" ? upgradeDetail(id) : null;
          const inspect = () => useVehicleStudioStore.getState().focusDetail(detail, true);
          return <div onFocus={inspect} onClick={inspect} className="vehicle-upgrade-row" key={id} data-controller-row role="group" aria-labelledby={`upgrade-label-${id}`}>
            <VehicleGarageIcon name={id} />
            <button type="button" className="vehicle-upgrade-name vehicle-upgrade-inspect" id={`upgrade-label-${id}`}
              data-part={id} title={`Compare stages for ${label}`} onClick={() => {
                setChoice(stage < limits.maxStage ? stage + 1 : stage);
                setPartId(id);
              }}>{label}<span aria-hidden="true">›</span></button>
            <div className="vehicle-upgrade-stepper">
              <button type="button" aria-label={`Downgrade ${label}`} disabled={stage === 0} onClick={event => changeStage(id, stage - 1, event.currentTarget)}>−</button>
              <UpgradeBars value={stage} max={limits.maxStage} label={`${label} stage`} />
              <button type="button" aria-label={`Upgrade ${label}`} disabled={stage >= limits.maxStage} onClick={event => changeStage(id, stage + 1, event.currentTarget)}>+</button>
            </div>
          </div>;
        })}
        {group.id === "drivetrain" && systems === "road" && <div className="vehicle-gearbox-controls" data-controller-row role="group" aria-label="Transmission upgrades">
          <span><VehicleGarageIcon name="gearing" /> ROAD SETUP · NEXT PRACTICE DRIVE</span>
          <div className="vehicle-drivetrain-modes">
            {(["stock", "sport", "low"] as const).map(mode =>
              (mode !== "low" || (spec?.at && spec.diff === "auto4")) &&
              <button key={mode} type="button" aria-pressed={gearbox === mode}
                onClick={() => saveBuild(vehicle, { gearbox: mode })}>
                {mode === "low" ? "LOW ×1.8" : mode.toUpperCase()}
              </button>)}
          </div>
          {spec?.ratios && <span>2nd {(spec.ratios[1] * (gearbox === "sport" ? 1.08 : 1)).toFixed(2)} · 3rd {(spec.ratios[2] * (gearbox === "sport" ? 1.06 : 1)).toFixed(2)} · Final {finalDrive.toFixed(2)}</span>}
          {rpm > 0 && <span>{Math.round((spec?.shift ?? 0) * (gearbox === "sport" ? 550 : 1000))} ms shift · 6th at {speedUnit === "mph" ? "60 MPH" : "100 km/h"} ≈ {rpm} RPM</span>}
        </div>}
        {(group.id === "suspension" || group.id === "wheels") && supportsTires(vehicle) &&
          <TireControls key={vehicle+group.id} vehicle={vehicle} speedUnit={speedUnit} stages={stages} onStagesChange={onStagesChange} />}
        {group.id === "drivetrain" && profile.transmissions.length > 0 && <div className="vehicle-gearbox-controls" data-controller-row role="group" aria-label="Gearbox configuration">
          <span><VehicleGarageIcon name="gearing" /> SHIFTER PREVIEW</span>
          <div className="vehicle-drivetrain-modes">
            {profile.transmissions.map(mode => <button key={mode} type="button" aria-pressed={selectedTransmission === mode} onClick={() => setTransmission(vehicle, mode)}>{mode === "manual" ? "MANUAL" : "AUTO"}</button>)}
            {profile.paddleShifters && <button type="button" aria-pressed={paddlesEnabled} onClick={() => setPaddlesEnabled(value => !value)}>PADDLES</button>}
          </div>
        </div>}
      </>}
    </section>
  );
}
