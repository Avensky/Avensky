import { create } from "zustand";
import { readyLap, viaductLapTimer, type CircuitTiming, type LapReading } from "../../navigation/lanes/viaductLap.ts";
import { liveDrivingMap, liveSummitTrial, roadClosures } from "../../navigation/lanes/liveDrivingMap.ts";
import { useNavigationStore } from "../../store/world/navigationStore.ts";
import type { PhysicsEntitySnapshot, PhysicsSnapshot } from "../../store/session/networkStore.ts";
import type { MapSnapshot } from "../../store/world/worldStore.ts";

type Active = { course: CircuitTiming; world: MapSnapshot; reading: LapReading };
export const useSummitTrial=create<{active:Active|null}>(()=>({active:null}));
let session:string|null=null, lastTick=-1, vehicleId:string|null=null;
let timer:ReturnType<typeof viaductLapTimer>|null=null;

function clearStart(course:CircuitTiming) {
  const nav=useNavigationStore.getState();
  if(nav.destination===course.frames[0].point)nav.setDestination(null);
}
export function leaveSummitTrial() {
  const active=useSummitTrial.getState().active;
  if(active) { clearStart(active.course);useSummitTrial.setState({active:null}); }
  timer=null;lastTick=-1;vehicleId=null;
}
export function armSummitTrial(course:CircuitTiming,world:MapSnapshot) {
  leaveSummitTrial();
  timer=viaductLapTimer(course);
  useSummitTrial.setState({active:{course,world,reading:readyLap}});
  useNavigationStore.getState().setDestination(course.frames[0].point);
}

/** A local solo timer follows the deployed vehicle even while the GPS is folded. */
export function updateSummitTrial(key:string|null,map:MapSnapshot|null|undefined,snapshot:PhysicsSnapshot|null,vehicle:PhysicsEntitySnapshot|null) {
  const active=useSummitTrial.getState().active;
  const changed=session!==key;
  session=key;
  if(!active)return;
  if(!key || changed || map!==active.world || !snapshot || !vehicle || (vehicleId!==null && vehicle.id!==vehicleId)){
    leaveSummitTrial();return;
  }
  vehicleId=vehicle.id;
  if(snapshot.tick===lastTick)return;
  const position=vehicle.position, graph=liveDrivingMap(map,roadClosures(map.authored_layout,snapshot),position[0],position[2]);
  const course=liveSummitTrial(graph);
  if(!course || snapshot.tick<lastTick) {leaveSummitTrial();return;}
  lastTick=snapshot.tick;
  const reading=timer!(vehicle.wheels?.some(w=>w.grounded)?{x:position[0],y:position[1],z:position[2]}:null,lastTick);
  reading.elapsed=Math.floor(reading.elapsed);
  if(reading.next!==null)clearStart(active.course);
  const old=active.reading;
  if (old.next!==reading.next || old.laps!==reading.laps || old.elapsed!==reading.elapsed)
    useSummitTrial.setState({active:{...active,reading}});
}
export function summitReadout({course,reading}:Active) {
  const clock=(seconds:number,fraction=true)=>{
    const hundredths=Math.round(seconds*100), whole=Math.floor(hundredths/100);
    const minutes=Math.floor(whole/60), tail=String(whole%60).padStart(2,"0");
    return minutes+":"+tail+(fraction?"."+String(hundredths%100).padStart(2,"0"):"");
  };
  if(reading.next!==null)
    return (reading.next===course.gates.length-1?"Shores finish next":"Checkpoint "+reading.next+" of "+(course.gates.length-2))+" · "+clock(reading.elapsed,false);
  if(reading.last!==null)return "Finished "+clock(reading.last)+" · Best "+clock(reading.best!);
  return "Summit trial armed · cross the summit start downhill";
}
