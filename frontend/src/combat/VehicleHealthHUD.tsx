import { RolloverControls } from "../ui/Cockpit/RoadsideControls";
import { roadsidePrompt } from "../ui/Cockpit/roadsidePrompt";
import { useMotionView } from "../store/session/networkViews";
import {useRecoveryCameraStore} from '../components/camera/recoveryCamera';
import {RecoveryCountdown} from './RecoveryCountdown';
import {recoveryStatus} from './recoveryStatus';
import {useEffect,useRef,useState} from 'react';
import {useShallow} from 'zustand/react/shallow';
import {isDrivingScreen,useUIStore} from '../store/menus/uiStore';
import {HUD_STALE_MS} from '../store/telemetry/vehicleTelemetryStore';
import {startVehicleFeedbackFreshness,useVehicleFeedbackFreshness} from './vehicleFeedbackFreshness';
import {useMenuInputDevice} from '../components/controller/useMenuInputDevice';
import {ControlGlyph} from '../components/controller/ControlGlyph';
import {requestSocial} from '../net/socialClient';
import {useWorldStore} from '../store/world/worldStore';
import {canControlRecoveryCamera} from '../components/camera/recoveryCamera';
import './vehicleHealthHUD.css';

const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
const tenths=(value:number)=>finite(value)?Math.ceil(Math.max(0,value)*10)/10:0;

/** One brief flash per confirmed damage event. Initial/other-world snapshots are
 * a baseline, never a replay; no input action can create a damage indication. */
function useConfirmedDamageFlash(){
 const [flash,setFlash]=useState<number|null>(null);
 useEffect(()=>{
  let previousKey='',previousSeq=0,timeout:number|undefined;
  const cancel=()=>{
   if(timeout!==undefined){window.clearTimeout(timeout);timeout=undefined;setFlash(null);}
   previousKey='';previousSeq=0;
  };
  const read=()=>{
   const network=useMotionView.getState(),me=network.getMe(),seq=me?.health?.damage_seq??0;
   const ui=useUIStore.getState();
   const age=performance.now()-(network.snapshot?.received_at_ms??-Infinity);
   if(!network.connected||!me?.health||me.id!==network.playerId||(network.room_id!==null&&me.room_id!==network.room_id)||age<0||age>HUD_STALE_MS||!Number.isFinite(age)||!isDrivingScreen(ui.screen)||ui.overlay!==null||ui.isModeLoading||document.visibilityState==='hidden'){
    cancel();return;
   }
   const key=[me.id,me.room_id,me.vehicle_id,network.snapshot?.match_state?.match_id??'',network.snapshot?.match_state?.phase??''].join('/');
   if(key!==previousKey)cancel();
   // A fatal hit already transitions to the recovery display. Avoid stacking
   // the hit flash on top of that full-screen state change.
   if(key===previousKey&&seq>previousSeq&&!me.health.defeated){
    setFlash(seq);window.clearTimeout(timeout);timeout=window.setTimeout(()=>{timeout=undefined;setFlash(null);},180);
   }
   previousKey=key;previousSeq=seq;
  };
  read();const stop=useMotionView.subscribe(read),stopUI=useUIStore.subscribe(read);
  const stopFreshness=useVehicleFeedbackFreshness.subscribe(state=>{if(state.signal!=='live')cancel();});
  document.addEventListener('visibilitychange',read);
  return()=>{stop();stopUI();stopFreshness();document.removeEventListener('visibilitychange',read);window.clearTimeout(timeout);};
 },[]);
 return flash;
}

function WaterReturn({world,vehicle,damageSeq,deaths}:{
 world:number;vehicle:string;damageSeq:number;deaths:number;
}){
 const freeDrive=useWorldStore(s=>s.map?.combat_allowed===false&&s.map.combat_world_id===world);
 const [pending,setPending]=useState(false);
 const sent=useRef(false);
 const [error,setError]=useState('');
 if(!freeDrive)return null;
 const request=async()=>{
  if(sent.current||!canControlRecoveryCamera()||useVehicleFeedbackFreshness.getState().signal!=='live')return;
  sent.current=true;setPending(true);setError('');
  try {
   await requestSocial('water_recovery',{world,vehicle,damage_seq:damageSeq,deaths});
   // The server's next snapshot owns the countdown, pose and return to driving.
  }catch(e){
   setError(e instanceof Error?e.message:'Could not request recovery.');sent.current=false;setPending(false);
  }
 };
 return <div className="vehicle-water-return">
  <button type="button" data-water-return disabled={pending} onClick={request}>
   <ControlGlyph controller="A" keyboard="R"/>{pending?'Returning…':'Return to land'}
  </button>
  {error&&<small role="status">{error}</small>}
 </div>;
}

/** Critical feedback remains independent of the optional instrument dashboard.
 * The retired standalone hull-HP card must not compete with either dashboard. */
export function VehicleHealthHUD(){
 const device=useMenuInputDevice();
 useEffect(startVehicleFeedbackFreshness,[]);
 const flash=useConfirmedDamageFlash();
 const {signal,delayedRecovery}=useVehicleFeedbackFreshness();
 const live=signal==='live';
 const orbitActive=useRecoveryCameraStore(s=>s.attached&&s.session!==null);
 const visible=useUIStore(s=>isDrivingScreen(s.screen)&&s.overlay===null&&!s.isModeLoading);
 const health=useMotionView(useShallow(s=>{
  const me=s.connected?s.getMe():undefined,h=me?.health;
  if(!me||!h||!finite(h.hp)||!finite(h.max_hp)||h.max_hp<=0||typeof h.defeated!=='boolean')return null;
  return {roadside:roadsidePrompt(s,me),player:me.id,world:me.room_id,vehicle:me.vehicle_id,seq:h.defeated?h.damage_seq:0,deaths:h.deaths,match:!!s.snapshot?.match_state,reason:h.disabled_reason,cause:h.defeated?h.last_damage_kind:undefined,window:h.recovery_window_s,dead:h.defeated,respawn:tenths(h.respawn_remaining_s)};
 }));
 const delayed=delayedRecovery&&orbitActive&&health?.dead;
 if(!visible||!health||(!live&&!delayed))return null;
 const recovery=recoveryStatus({defeated:health.dead,respawn_remaining_s:health.respawn,recovery_window_s:health.window,disabled_reason:health.reason,last_damage_kind:health.cause});
 return <>
  {live&&health.roadside&&<RolloverControls key={JSON.stringify([health.player,health.world,health.vehicle,health.roadside])}
    world={health.world} role={health.roadside}/>}
  {health.dead&&recovery&&<div className="vehicle-defeated-banner" aria-label="Vehicle recovery" data-waiting={live&&recovery.remaining===0}>
   {live?<RecoveryCountdown status={recovery}/>:<span className="recovery-countdown" aria-hidden="true">…</span>}
   <div className="vehicle-recovery-copy">
    <strong role="status">{delayed?'Waiting for an update':recovery.remaining===0?'Waiting for safe return':health.cause==='water'?'Vehicle in water':'Recovering vehicle'}</strong>
    {device==='controller'?<small><ControlGlyph controller="RS"/> Orbit · <ControlGlyph controller={['LB','RB']}/> Zoom</small>:
     <small>Drag to orbit · {device==='touch'?'Pinch':'Scroll'} to zoom</small>}
   </div>
   {live&&orbitActive&&!health.match&&recovery.remaining>0&&health.cause==='water'&&health.vehicle&&
    <WaterReturn key={JSON.stringify([health.world,health.vehicle,health.deaths,health.seq])} world={health.world}
     vehicle={health.vehicle} deaths={health.deaths} damageSeq={health.seq}/>}
  </div>}
  {live&&flash!==null&&<div key={flash} className="vehicle-damage-flash" aria-hidden="true"/>}
 </>;
}
