import { useMotionView } from "../store/session/networkViews";
import { useEffect } from 'react';
import { AttackIcon } from './AttackIcon';
import { UltimateChargeArc } from './UltimateChargeArc';

import { startVehicleTelemetry, useVehicleTelemetryStore } from '../store/telemetry/vehicleTelemetryStore';
import { barrageReady, requestTankBarrage } from './tankBarrage';
import {useCombatAllowed} from './combatCapability';

function BarrageDial() {
  // Both layouts use the same sampled, freshness-checked charge as the portrait.
  useEffect(startVehicleTelemetry, []);
  const charge = useVehicleTelemetryStore(s => s.data.ultimateFraction);
  const active=useMotionView(s=>(s.getMe()?.barrage?.ticks_left??0)>0);
  return <span className="cooldown-clock" data-ready={charge === 1 && !active} data-ultimate-active={active}
    aria-label={charge === null ? 'Ultimate charge unavailable' : `Ultimate charge ${Math.round(charge * 100)}%`}>
    <UltimateChargeArc shape="dial" fraction={charge} />
    <AttackIcon kind="cannon"/>
  </span>;
}

export function BarrageTrigger({tile=false}:{tile?:boolean}={}){
  const allowed=useCombatAllowed();
  const ready=useMotionView(barrageReady);
  const seconds=useMotionView(s=>Math.ceil((s.getMe()?.barrage?.ticks_left??0)/60));
  if(!allowed)return null;
  return <button type="button" className={tile?'barrage-action':'barrage-trigger'} disabled={!ready} aria-label="Activate Barrage Ultimate"
    title={seconds?`Barrage active · ${seconds}s`:'Barrage · tracks enemies or fires a rotating sweep · 5 seconds · 45 m · requires full charge'} onClick={()=>void requestTankBarrage()}>
    {tile && <><BarrageDial/><span>BARRAGE</span></>}
    {seconds>0 && <span className="barrage-time">{seconds}s</span>}
  </button>;
}
