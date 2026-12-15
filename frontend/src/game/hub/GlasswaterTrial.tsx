import {useEffect,useRef,useState} from "react";
import {useMotionView} from "../../store/session/networkViews";
import {useWorldStore} from "../../store/world/worldStore";
import {crossesGlassGate,glassGates,onGlasswaterCourse} from "../../worldBuilder/generation/glasswaterCourse.mjs";

type V3=[number,number,number];
type Lap={start:number; next:number; previous:V3; room:number|null; car:string; last:number};
const start=glassGates[0];
const near=(p:V3)=>Math.hypot(p[0]-start[0],p[2]-start[2])<12&&Math.abs(p[1]-start[1]-1.1)<3;
const time=(ms:number)=>(ms/1000).toFixed(1)+" s";

export function GlasswaterTrial({visible}:{visible:boolean}){
  const installed=useWorldStore(s=>{
    const m=s.map,id="south-bay-glass-run-access";
    return m?.map_id==="binational_practice" &&
      (m.authored_layout?.objects.some(o=>o.id===id) || m.regional_manifest?.sectors.some(sec=>sec.object_ids.includes(id)));
  });
  const run=useRef<Lap|null>(null);
  const [active,setActive]=useState(false);
  const [view,show]=useState("");
  const [ready,canStart]=useState(false);
  useEffect(()=>{
    if(!installed){run.current=null;setActive(false);canStart(false);show("");return;}
    let lastTick:number|null=null;
    const observe=()=>{
      const s=useMotionView.getState(), me=s.getMe(), now=s.snapshot?.simulation_time_s??
        ((s.tick??0)*(s.snapshot?.tick_dt_s??1/60));
      if(s.tick===lastTick&&s.connected)return;lastTick=s.tick;
      if(!s.connected||!me||!me.vehicle_id||!me.wheels?.length){
        run.current=null;setActive(false);canStart(false);show("");return;
      }
      const p=me.position,lap=run.current;
      canStart(near(p)&&!lap);
      if(!lap){setActive(false);return;}
      if(lap.room!==s.room_id||lap.car!==me.vehicle_id||now<lap.last||now-lap.last>3||
        Math.hypot(...p.map((v,i)=>v-lap.previous[i]))>50||!onGlasswaterCourse(p)){
        run.current=null;setActive(false);show("Lap ended · return to the Strand grid");return;
      }
      if(crossesGlassGate(lap.previous,p,lap.next)){
        lap.next++;
        if(lap.next>glassGates.length){
          run.current=null;setActive(false);show("Finished · "+time((now-lap.start)*1000));return;
        }
      }
      lap.previous=p;lap.last=now;
      const target=glassGates[lap.next%glassGates.length];
      show("Gate "+lap.next+"/"+glassGates.length+" · "+Math.round(Math.hypot(target[0]-p[0],target[2]-p[2]))+" m · "+time((now-lap.start)*1000));
    };
    observe();const unsubscribe=useMotionView.subscribe(observe);
    return ()=>{unsubscribe();run.current=null;};
  },[installed]);
  if(!visible||!installed||(!ready&&!view))return null;
  return <aside className="career-course-hud" aria-label="Glasswater race"><div><strong>Glasswater over–under</strong>
    <span>{view||"Silver Strand start · head north through the first gate"}</span></div>
    {ready?<button type="button" onClick={()=>{
      const s=useMotionView.getState(),me=s.getMe();if(!me?.vehicle_id||!near(me.position)||!me.wheels?.length)return;
      const now=s.snapshot?.simulation_time_s??((s.tick??0)*(s.snapshot?.tick_dt_s??1/60));
      run.current={start:now,next:1,previous:me.position,room:s.room_id,car:me.vehicle_id,last:now};setActive(true);canStart(false);show("Go · head north");
    }}>Start lap</button>:<button type="button" onClick={()=>{run.current=null;setActive(false);show("");}}> {active?"End lap":"Dismiss"} </button>}
  </aside>;
}
