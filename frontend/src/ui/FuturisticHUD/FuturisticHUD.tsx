import { linePressure } from "../../vehicles/nitrousInventory.ts";
import { useMotionView } from "../../store/session/networkViews";
import { UltimateChargeArc } from '../../combat/UltimateChargeArc';
import {BarrageTrigger} from "../../combat/BarrageTrigger";
import {useCombatAllowed} from '../../combat/combatCapability';
import {useCombatStore} from '../../combat/combatStore';
import { DriveAssists } from '../Cockpit/DriveAssists';
import { HudGroup } from '../HudGroup';
import { memo, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { HeroPortrait } from '../../game/alpha/HeroPortrait';

import { usePreferencesStore } from '../../store/preferences/preferencesStore';
import { showVehicleHealthBar } from '../../store/preferences/healthVisibility';
import { startVehicleTelemetry, useVehicleTelemetryStore } from '../../store/telemetry/vehicleTelemetryStore';
import { combatHealth, resourceReadings, engineHeatBand } from './resourceModel';
import './futuristicHUD.css';

const percent = (value: number | null) => value === null ? '—' : `${Math.round(value * 100)}%`;
const ResourceBar = memo(function ResourceBar({ label, value, text, kind, pressure }: {
  label: string; value: number | null; text?: string; kind: string; pressure?: number | null;
}) {
  return <div className="future-resource" data-kind={kind} data-low={value !== null && value <= .2} data-available={value !== null}>
    <div className="future-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value === null ? undefined : Math.round(value * 100)} aria-valuetext={text ?? percent(value)}><i style={{width: `${(value ?? 0) * 100}%`}} />
      <span className="future-readout"><b>{pressure != null ? 'NOS ' + pressure + ' PSI' : kind === 'health' ? 'HP' : label}</b><output>{text ?? percent(value)}</output></span>
    </div>
  </div>;
});

/** A second instrument set, using the same shared sampler as the classic dials.
 * No extra input bindings, physics writes or fabricated weapon-heat meter. */
export function FuturisticHUD({ cockpit = false }: { cockpit?: boolean } = {}) {
  const armed=useCombatAllowed();
  const combatEnabled=useCombatStore(s=>s.enabled);
  const turretDeck=usePreferencesStore(s=>s.hudGroups.turret);
  useEffect(startVehicleTelemetry, []);
  const data = useVehicleTelemetryStore(useShallow(s => ({signal: s.data.signal, speedKph: s.data.speedKph, gear: s.data.gear, cockpitMask: s.data.cockpitMask, fuelLiters: s.data.fuelLiters, boostFraction: s.data.boostFraction, boostActive: s.data.boostActive, ultimateFraction: s.data.ultimateFraction, tempC: s.data.tempC, config: s.data.config})));
  const appearance = useMotionView(useShallow(s => s.connected ? s.getMe()?.appearance : undefined));
  const me = useMotionView(useShallow(s => {
    const entity = s.connected ? s.getMe() : undefined;
    const health = combatHealth(entity);
    return {hero: entity?.vehicle_id ?? null, team: entity?.team, hp: health?.hp ?? null, max: health?.max ?? null, defeated: health?.defeated ?? false};
  }));
  const mode = usePreferencesStore(s => s.healthBars), units = usePreferencesStore(s => s.speedUnit);
  // Only these readings are consumed; resourceReadings deliberately needs no pose.
  const readings = resourceReadings(data);
  const charge = readings.ultimate;
  const ultimateActive = useMotionView(s => (s.getMe()?.barrage?.ticks_left ?? 0) > 0);
  const chargeText = percent(charge);
  const heat = engineHeatBand(readings.temperature, data.config);
  const health = data.signal === 'live' && me.hp !== null && me.max !== null ? {hp: me.hp, max: me.max, defeated: me.defeated} : null;
  const showHP = armed && showVehicleHealthBar(mode, me.team, true);
  const park = data.signal === 'live' && data.cockpitMask !== null && Boolean(data.cockpitMask & 64) && ((data.cockpitMask >>> 7) & 15) === 8;
  const speed = readings.speed === null ? '—' : Math.round(readings.speed / (units === 'mph' ? 1.609344 : 1));
  // The full ability deck owns its own Ultimate button. A driver who hides
  // that deck must retain the independent action previously on the portrait.
  const cockpitUltimate = cockpit && armed && !(combatEnabled && turretDeck);
  if (cockpit && (!armed || (!showHP && !cockpitUltimate))) return null;
  return <section className="futuristic-hud" aria-label={cockpit ? "Combat status and actions" : "Futuristic vehicle instruments"} data-cockpit={cockpit} data-armed={armed} data-signal={data.signal} data-defeated={health?.defeated ?? false}>
    {!cockpit && armed && <div className="future-identity" data-charged={charge===1 && !ultimateActive} data-ultimate-active={ultimateActive}>
      <HeroPortrait hero={me.hero} appearance={appearance} cacheOnly showStyleStatus={false} />
      <BarrageTrigger/>
      {armed&&<div className="ultimate-gauge" role="meter" aria-label="Ultimate charge" title="Ultimate charge"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={charge===null?undefined:Math.round(charge*100)}
        aria-valuetext={ultimateActive ? `Ultimate active · ${chargeText}` : chargeText}>
        <UltimateChargeArc shape="portrait" fraction={charge} />
        <strong>{ultimateActive ? `ACTIVE · ${chargeText}` : chargeText}</strong>
      </div>}
    </div>}
    <div className="future-resources">
      {showHP && <ResourceBar label="HULL HP" kind="health" value={health ? health.hp / health.max : null} text={health ? `${Math.ceil(health.hp)} / ${Math.ceil(health.max)}` : '—'} />}
      {!cockpit && <><div className="future-fuel-row">
        <ResourceBar label="FUEL" kind="fuel" value={readings.fuel} />
        <span className="future-engine" data-heat={heat}
          title={`Engine temperature · ${heat}`}>
          <abbr title="Engine temperature">ENG</abbr> <b>{readings.temperature === null ? '—' : `${Math.round(readings.temperature * 9 / 5 + 32)}°F`}</b>
        </span>
      </div>
      <ResourceBar label="NITROUS" kind="nitrous" value={readings.nitrous} pressure={linePressure(readings.nitrous,data.boostActive)} /></>}
    </div>
    {cockpitUltimate && <div className="cockpit-ultimate-action"><BarrageTrigger tile /></div>}
    {!cockpit && <><HudGroup id="assists" title="Driving assists" className="future-assists"><DriveAssists compact instrument /></HudGroup>
    <div className="future-driving"><strong>{speed}</strong><small>{units === 'mph' ? 'MPH' : 'KM/H'}</small><span>GEAR <b>{readings.gear === null ? '—' : park ? 'P' : readings.gear === -1 ? 'R' : readings.gear === 0 ? 'N' : readings.gear}</b></span></div></>}
  </section>;
}
