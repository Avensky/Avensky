import type {PhysicsEntitySnapshot} from '../store/session/networkStore';
import {VehicleFlags} from '../store/input/protocol/inputMasks.ts';
import {ResourceFlags} from '../store/telemetry/resourceMasks.ts';
import type {NoticeTone,NoticeChannel} from './noticeModel';

const warnings:[number,string][]=[
  [ResourceFlags.LOW_FUEL,'Low fuel'],[ResourceFlags.STARVED,'Fuel empty'],
  [ResourceFlags.HOT,'Engine hot'],[ResourceFlags.THERMAL_RECOVERY,'Engine cooling'],
  [ResourceFlags.DAMAGED,'Engine damaged'],[ResourceFlags.BLINK_STRESS,'Blink strain'],
  [ResourceFlags.DRIVELINE_BIND,'4WD binding · Stop and select Auto'],
  [ResourceFlags.BRAKES_HOT,'Brakes hot · Pull over to cool'],
];
// Prefer the most specific server state if availability remains set during a hold.
function roadsideWarning(flags:number) {
  if(flags&ResourceFlags.STARVED)return '';
  if(flags&ResourceFlags.ROADSIDE_FAILED)return 'Fix failed · Use recovery';
  if(flags&ResourceFlags.ROADSIDE_LIMP)return 'Temp fix, ~18 mph to repair shop';
  if(flags&ResourceFlags.ROADSIDE_REPAIRING)return 'Repairing · Hold handbrake';
  if(flags&ResourceFlags.ROADSIDE_AVAILABLE)return 'Stop, hold handbrake 4s, no gas';
  return '';
}

export type NoticeIntent={text:string;tone:NoticeTone;channel?:NoticeChannel};
export function vehicleNoticeSignals(me:PhysicsEntitySnapshot,boostHeld:boolean,onDeck:boolean,armed=true){
  const roadNos=me.vehicle_id!=='tank'&&(!armed||(!me.guard?.remaining_s&&!me.combat?.ram_remaining));
  return {
    draftPoints:me.drafting?.points,
    driftPoints:me.drafting?.skills?.drift ?? 0,
    slipstreamPoints:me.drafting?.skills?.slipstream ?? 0,
    flags:me.resource_mask??0,stunned:armed&&(me.combat?.stun_remaining??0)>0,
    blocked:armed?me.combat?.ram_blocked??'':'',boosting:roadNos&&Boolean(me.vehicle_mask&VehicleFlags.BOOST),
    dry:roadNos&&me.boost_fraction===0&&boostHeld,onDeck,
    defeated:me.health?.defeated===true,protected:armed&&(me.health?.spawn_protection_s??0)>0,
    cause:me.health?.last_damage_kind??'',disabledReason:me.health?.disabled_reason??'',damage:armed?me.health?.stats?.damage_dealt:undefined,
  };
}
export function vehicleNoticeTransitions(previous:ReturnType<typeof vehicleNoticeSignals>|undefined,current:ReturnType<typeof vehicleNoticeSignals>,announceInitialProtection=false):NoticeIntent[]{
  // Reconnecting/resuming establishes a baseline, never a replay of old combat.
  // A truly new live spawn may announce its shield once on initial admission.
  if(!previous)return announceInitialProtection&&current.protected&&!current.defeated?[{text:'SPAWN PROTECTION ACTIVE',tone:'buff',channel:'system'}]:[];
  const notices:NoticeIntent[]=[];
  // Only an increase on the same live driver is an award. A returning car
  // may already have points when its first snapshot arrives.
  if(!current.defeated&&!previous.defeated&&current.draftPoints!==undefined&&previous.draftPoints!==undefined
      &&current.draftPoints>previous.draftPoints){
    notices.push({text:`CLEAN PASS +${current.draftPoints-previous.draftPoints}`,tone:'objective'});
  }
  if(!current.defeated && !previous.defeated) {
    const drift=current.driftPoints-previous.driftPoints;
    const slipstream=current.slipstreamPoints-previous.slipstreamPoints;
    if(drift>0)notices.push({text:`CLEAN DRIFT +${drift}`,tone:'objective'});
    if(slipstream>0)notices.push({text:`SLIPSTREAM +${slipstream}`,tone:'objective'});
  }
  for(const [bit,text] of warnings)if((current.flags&~previous.flags)&bit)notices.push({text,tone:'warning'});
  if(!current.defeated&&current.flags!==previous.flags){
    const roadside=roadsideWarning(current.flags);
    if(roadside&&roadside!==roadsideWarning(previous.flags))notices.push({text:roadside,tone:'warning'});
  }
  if(current.stunned&&!previous.stunned)notices.push({text:'STUNNED · CONTROLS INTERRUPTED',tone:'debuff'});
  if(current.blocked&&current.blocked!==previous.blocked)notices.push({text:current.blocked,tone:'warning'});
  if(current.boosting&&!previous.boosting)notices.push({text:'NITROUS · SPEED + STABILITY',tone:'buff'});
  if(current.dry&&!previous.dry)notices.push({text:'NITROUS EMPTY · BOOST UNAVAILABLE',tone:'debuff'});
  if(current.onDeck&&!previous.onDeck)notices.push({text:'DECK AUTO BRAKE ENGAGED',tone:'buff',channel:'rescue'});
  if(current.defeated&&!previous.defeated)notices.push({
    text:current.cause==='water'?'VEHICLE LOST IN WATER':current.cause==='out_of_bounds'?'OUT OF BOUNDS':current.disabledReason==='fuel'?'FUEL EMPTY · VEHICLE DISABLED':'VEHICLE DISABLED',tone:'debuff',channel:'system',
  });
  if(!current.defeated&&previous.defeated)notices.push({
    text:current.protected?'VEHICLE READY · SPAWN PROTECTION ACTIVE':'VEHICLE READY',tone:'buff',channel:'system',
  });
  else if(current.protected&&!previous.protected&&!current.defeated)notices.push({text:'SPAWN PROTECTION ACTIVE',tone:'buff',channel:'system'});
  return notices;
}
