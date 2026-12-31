import {createWorldEmergencyAudio} from "../vehicles/emergency/worldEmergencyAudio";
import {type Camera,Vector3} from 'three';
import {useNetworkStore} from '../store/session/networkStore';
import {useUIStore} from '../store/menus/uiStore';
import {useGameStore} from '../store/presentation/gameStore';
import {createPedalPress} from './pedalRev';
import {inputRef,useInputStore} from '../store/input/inputStore';
import {useWorldStore} from '../store/world/worldStore';
import {useSocialStore} from '../store/social/socialStore';
import {useGarageParking} from '../game/preview/garageParkingStore';
import {readStreetParts} from '../vehicles/cosmetics/useStreetParts';
import {streetPickup} from '../vehicles/cosmetics/streetParts';
import {pickupVoice} from './pickupVoice';
import {installedEngine} from '../vehicles/engine/engineBuild';
import {useVehicleAudioSettings} from './vehicleAudioSettings';
import {peekVehicleAudio,unlockVehicleAudio} from './sharedAudio';
import {createVehicleAudioEngine} from './vehicleAudioEngine';
import {createVehicleSoundProjector,selectAudibleVehicles} from './vehicleSoundModel';
import {tunnelReverbAt} from './audioEnvironment';
import {silenceRecordedVehicleEngine,updateRecordedVehicleEngine} from './recordedVehicleEngine';
import {freshVehicleAudioReceipt,VEHICLE_AUDIO_INTERVAL_MS} from './vehicleAudioTiming';

export function startVehicleAudioMixer(camera:Camera){
  const audio=createVehicleAudioEngine(),position=new Vector3(),forward=new Vector3(),up=new Vector3();
  const projector=createVehicleSoundProjector(),retained=new Set<string>();
  const emergency=createWorldEmergencyAudio();
  let room:number|null=null,lastTick=0,timer:number|null=null;
  const silence=()=>{emergency.silence();audio.silence();silenceRecordedVehicleEngine();projector.clear();retained.clear();};
  const update=(pedalPress=false)=>{
    const net=useNetworkStore.getState(),settings=useVehicleAudioSettings.getState(),ui=useUIStore.getState();
    const snapshot=net.snapshot,now=performance.now(),received=snapshot?.received_at_ms;
    const fresh=snapshot&&freshVehicleAudioReceipt(net.connected,received,now);
    if(document.hidden||!fresh||!settings.enabled||settings.master<=0||!useGameStore.getState().sound||
       ui.screen!=='sandbox'||ui.overlay!==null||ui.isModeLoading||useGarageParking.getState().committingDeparture||!peekVehicleAudio()){
      silence();lastTick=now;return;
    }
    // First admission may already own the garage's continuous engine. Only
    // a change from an existing room releases it, not this mixer's first tick.
    if(net.room_id!==room){if(room!==null)silence();room=net.room_id;}
    camera.getWorldPosition(position);camera.getWorldDirection(forward);up.set(0,1,0).applyQuaternion(camera.quaternion).normalize();
    const ear=position.toArray() as [number,number,number];
    const selected=selectAudibleVehicles(snapshot.entities,ear,net.playerId,settings.maxVoices,retained);
    retained.clear();
    const states=selected.map(({entity})=>{
      retained.add(entity.id);
      return projector.project(entity,received!/1000,entity.id===net.playerId?inputRef.current:undefined);
    });
    projector.retain(retained);
    const local=selected.find(({entity})=>entity.id===net.playerId)?.entity;
    const localState=states.find(state=>state.id===net.playerId),profile=useSocialStore.getState().view?.profile;
    if(localState?.running&&localState.vehicleId&&!localState.profile.marine&&!localState.profile.tracks){
      // Induction choice is device-local. Never borrow it for a nearby car of the same model.
      localState.cockpit=useGameStore.getState().camera==="FIRST_PERSON";
      if (streetPickup(localState.vehicleId)) {
        Object.assign(localState, pickupVoice(localState.vehicleId, readStreetParts(localState.vehicleId)));
      } else localState.engineSetup=installedEngine(localState.vehicleId);
      if(pedalPress)localState.pedalRev=true;
    }
    const recorded=updateRecordedVehicleEngine(local&&typeof local.vehicle_id==='string'&&localState&&profile&&net.room_id!==null?{
      accountId:profile.id,characterId:profile.active_character_id??null,playerId:local.id,
      roomId:net.room_id,vehicleId:local.vehicle_id,respawns:localState.respawns,
    }:undefined,localState,settings);
    audio.update(states,{position:ear,forward:forward.toArray() as [number,number,number],up:up.toArray() as [number,number,number]},settings,
      (now-lastTick)/1000,tunnelReverbAt(useWorldStore.getState().map,ear),recorded&&local?{id:local.id,feed:recorded}:undefined);
    emergency.update(peekVehicleAudio(),snapshot,now,ear,forward.toArray() as [number,number,number],settings.spatial,settings.maxVoices);
    lastTick=now;
  };
  // A press gets one immediate mix through all the normal eligibility gates.
  // Ignore releases and held samples for playback, including after unmute.
  const observePedal=createPedalPress(inputRef.current.throttle,()=>update(true));
  const unsubscribe=useInputStore.subscribe(({input},previous)=>{
    if(input.throttle!==previous.input.throttle)observePedal(input.throttle);
  });
  const unlock=(event:Event)=>{if(event.isTrusted&&useVehicleAudioSettings.getState().enabled)unlockVehicleAudio();};
  const start=()=>{if(timer===null&&!document.hidden)timer=window.setInterval(update,VEHICLE_AUDIO_INTERVAL_MS);};
  const visibility=()=>{
    if(document.hidden){if(timer!==null)window.clearInterval(timer);timer=null;silence();}
    else start();
  };
  window.addEventListener('pointerdown',unlock,{passive:true});window.addEventListener('keydown',unlock);
  document.addEventListener('visibilitychange',visibility);start();
  return()=>{
    unsubscribe();
    if(timer!==null)window.clearInterval(timer);
    window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);
    document.removeEventListener('visibilitychange',visibility);emergency.silence();audio.dispose();silenceRecordedVehicleEngine();
  };
}
