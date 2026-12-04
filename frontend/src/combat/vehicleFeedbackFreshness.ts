import {create} from 'zustand';
import {isDrivingScreen,useUIStore} from '../store/menus/uiStore';
import {useMotionView} from '../store/session/networkViews';
import {HUD_STALE_MS} from '../store/telemetry/vehicleTelemetryStore';

export type FeedbackSignal='live'|'stale'|'offline'|'waiting'|'hidden';
export const useVehicleFeedbackFreshness=create<{signal:FeedbackSignal;delayedRecovery:boolean}>(()=>({signal:'hidden',delayedRecovery:false}));
let owners=0,expiry:ReturnType<typeof setTimeout>|undefined,cleanup:(()=>void)|undefined;

// Retain only the identity of a defeat seen live, never its timer or a snapshot.
type DefeatIdentity={player:string;room:number;vehicle:string;match?:string;deaths:number};
let confirmedDefeat:DefeatIdentity|undefined;

/** Notifications and recovery icons need only freshness, not a full instrument
 * projection at 20 Hz. One shared deadline self-rechecks the latest receipt;
 * ordinary packets do not allocate timers or publish React state. */
function sample(){
  const network=useMotionView.getState(),ui=useUIStore.getState(),now=performance.now();
  const me=network.connected?network.getMe():undefined,received=network.snapshot?.received_at_ms;
  const active=document.visibilityState!=='hidden'&&isDrivingScreen(ui.screen)&&ui.overlay===null&&!ui.isModeLoading;
  const bound=!!me&&me.id===network.playerId&&(network.room_id===null||me.room_id===network.room_id);
  const validReceipt=typeof received==='number'&&Number.isFinite(received)&&now>=received;
  const signal:FeedbackSignal=!active?'hidden':!network.connected?'offline':!bound?'waiting':
    validReceipt&&now-received<=HUD_STALE_MS?'live':'stale';

  const match=network.snapshot?.match_state,health=me?.health;
  if(!active||!bound||!validReceipt||!me.vehicle_id||match?.phase==='ended'||health?.defeated!==true||
     !Number.isFinite(health.hp)||!Number.isFinite(health.max_hp)||health.max_hp<=0){
    confirmedDefeat=undefined;
  }else if(confirmedDefeat?.player!==me.id||confirmedDefeat.room!==me.room_id||confirmedDefeat.vehicle!==me.vehicle_id||
           confirmedDefeat.match!==match?.match_id||confirmedDefeat.deaths!==health.deaths){
    confirmedDefeat=signal==='live'
      ?{player:me.id,room:me.room_id,vehicle:me.vehicle_id,match:match?.match_id,deaths:health.deaths}
      :undefined;
  }
  const delayedRecovery=signal==='stale'&&confirmedDefeat!==undefined;
  const previous=useVehicleFeedbackFreshness.getState();
  if(signal!==previous.signal||delayedRecovery!==previous.delayedRecovery)useVehicleFeedbackFreshness.setState({signal,delayedRecovery});
  if(signal!=='live'){
    clearTimeout(expiry);expiry=undefined;return;
  }
  if(expiry===undefined)expiry=setTimeout(()=>{
    expiry=undefined;sample();
  },Math.max(1,Math.ceil(received!+HUD_STALE_MS+1-now)));
}

export function startVehicleFeedbackFreshness(){
  if(++owners===1){
    const stopMotion=useMotionView.subscribe(sample),stopUI=useUIStore.subscribe(sample);
    document.addEventListener('visibilitychange',sample);sample();
    cleanup=()=>{stopMotion();stopUI();document.removeEventListener('visibilitychange',sample);};
  }
  let stopped=false;
  return()=>{
    if(stopped)return;stopped=true;
    if(--owners!==0)return;
    cleanup?.();cleanup=undefined;clearTimeout(expiry);expiry=undefined;
    confirmedDefeat=undefined;
    if(useVehicleFeedbackFreshness.getState().signal!=='hidden')useVehicleFeedbackFreshness.setState({signal:'hidden',delayedRecovery:false});
  };
}
