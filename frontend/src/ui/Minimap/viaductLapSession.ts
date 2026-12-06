import {create} from "zustand";
import {liveCircuit,liveDrivingMap,roadClosures} from "../../navigation/lanes/liveDrivingMap";
import {readyLap,viaductLapTimer,type LapReading} from "../../navigation/lanes/viaductLap";
import type {PhysicsEntitySnapshot,PhysicsSnapshot} from "../../store/session/networkStore";
import type {MapSnapshot} from "../../store/world/worldStore";

export const useViaductLap=create<LapReading>(()=>readyLap);
let session:string|null=null,world:MapSnapshot|undefined,lastTick=-1,timer:ReturnType<typeof viaductLapTimer>|null=null;

function reset() {
  timer=null;lastTick=-1;
  useViaductLap.setState(readyLap);
}

/** The HUD's session subscription keeps timing while its map is folded or closed. */
export function updateViaductLap(key:string|null,map:MapSnapshot|null|undefined,snapshot:PhysicsSnapshot|null,
    vehicle:PhysicsEntitySnapshot|null) {
  if(!key || !map || map.map_id!=="american_three_cities") {
    if(session!==null){session=null;world=undefined;reset();}
    return;
  }
  if(key!==session || map!==world){session=key;world=map;reset();}
  if(!snapshot || snapshot.tick===lastTick) return;
  const position=vehicle?.position;
  const graph=liveDrivingMap(map,roadClosures(map.authored_layout,snapshot),position?.[0]??null,position?.[2]??null);
  const timing=liveCircuit(graph)?.track?.timing;
  if(!timing){if(timer)reset();return;}
  if(!timer || snapshot.tick<lastTick)timer=viaductLapTimer(timing);
  lastTick=snapshot.tick;
  const landed=position && vehicle?.wheels?.some(w=>w.grounded);
  const reading=timer(landed?{x:position[0],y:position[1],z:position[2]}:null,lastTick);
  // Update rendered time once per second. Gate hits and finish times are retained at tick precision.
  reading.elapsed=Math.floor(reading.elapsed);
  const previous=useViaductLap.getState();
  if(reading.elapsed!==previous.elapsed || reading.next!==previous.next || reading.laps!==previous.laps)
    useViaductLap.setState(reading);
}

export function lapReadout(reading:LapReading,gateCount:number) {
  const sector=reading.next===null?"Cross the checkered line":reading.next===0?"Finish line next":`Gate ${reading.next+1}/${gateCount} next`;
  const clock=(seconds:number,digits:number)=>Math.floor(seconds/60)+":"+
    (seconds%60).toFixed(digits).padStart(digits?digits+3:2,"0");
  const elapsed=reading.next===null?"":` · ${clock(reading.elapsed,0)}`;
  const result=reading.last===null?"":` · Lap ${reading.laps} ${clock(reading.last,2)} · Best ${clock(reading.best!,2)}`;
  return sector+elapsed+result;
}
