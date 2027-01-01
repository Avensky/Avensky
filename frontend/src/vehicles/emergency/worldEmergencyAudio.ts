import { mountEmergencySiren } from "./emergencySiren.ts";
import { stagingRecordedSirenBank } from "./recordedSirenAssets.ts";
import { isEmergencyVehicle } from "./emergencyLenses.ts";
import { MAX_EMERGENCY_SNAPSHOT_AGE_MS } from "./emergencySignals.ts";
import { worldEmergencyFrame } from "./emergencySnapshot.ts";
import type { SharedVehicleAudio } from "../../audio/sharedAudio";
import type { PhysicsSnapshot } from "../../store/session/networkStore";

type Point = [number,number,number];

/** Called exclusively by the shared driving-audio owner. A parked ambulance
 * can sound even when there is no running engine. Bounded, disposable voices. */
export function createWorldEmergencyAudio(bankFor = stagingRecordedSirenBank) {
  const voices = new Map<string,ReturnType<typeof mountEmergencySiren>>();
  let owner: SharedVehicleAudio | null = null;
  const silence = ()=>{
    for (const voice of voices.values()) voice.dispose();
    voices.clear();
    owner=null;
  };
  return {
    silence,
    update(runtime: SharedVehicleAudio | null, snapshot: PhysicsSnapshot, now: number,
      ear: Point, forward: Point, spatial: boolean, maxVoices: number) {
      if (!runtime || runtime.context.state!=="running") {silence();return;}
      if (owner!==runtime){silence();owner=runtime;}
      // Prepare the released loops while a nearby ambulance is still silent.
      // Otherwise every first activation starts the procedural fallback while
      // the private recording downloads. No voice or autoplay is created here.
      const age=now-(snapshot.received_at_ms??NaN);
      const nearby=Number.isFinite(age)&&age>=0&&age<=MAX_EMERGENCY_SNAPSHOT_AGE_MS &&
        snapshot.entities.some(entity=>isEmergencyVehicle(entity.vehicle_id)&&!entity.health?.defeated&&
          entity.position.every(Number.isFinite)&&Math.hypot(...entity.position.map((v,i)=>v-ear[i]))<=110);
      const bank=nearby?bankFor(runtime.context):null;
      if(bank)void bank.prepare();
      const active=snapshot.entities.flatMap(entity=>{
        if (!entity.emergency || !entity.position.every(Number.isFinite)) return [];
        const distance=Math.hypot(...entity.position.map((v,i)=>v-ear[i]));
        if (distance>110) return [];
        const frame=worldEmergencyFrame(snapshot,entity.id,true,now);
        return frame.siren?[{entity,distance,frame}]:[];
      }).sort((a,b)=>a.distance-b.distance||a.entity.id.localeCompare(b.entity.id)).slice(0,Math.min(4,maxVoices));
      const wanted=new Set(active.map(a=>a.entity.id));
      for(const [id,voice] of voices)if(!wanted.has(id)){voice.dispose();voices.delete(id);}
      if(!active.length)return;
      if(!bank)return;
      for(const {entity,distance,frame} of active){
        let voice=voices.get(entity.id);
        if(!voice){voice=mountEmergencySiren(runtime.context,runtime.output,bank);voices.set(entity.id,voice);}
        const position:Point=spatial?entity.position:[ear[0]+forward[0]*distance,ear[1]+forward[1]*distance,ear[2]+forward[2]*distance];
        const epoch=entity.emergency!.changed_at_tick*(snapshot.tick_dt_s??1/60)*1000;
        voice.update(frame,epoch+frame.elapsedSeconds*1000,position,true);
      }
    },
  };
}
