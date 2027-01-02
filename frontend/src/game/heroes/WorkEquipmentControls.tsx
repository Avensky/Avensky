import { useEffect, useState } from "react";
import { GarageLampSwitches } from "../preview/GarageVehicleDiagnostics";
import { EMPTY_GARAGE_TEST } from "../preview/garageDiagnosticsStore";
import type { AerialRoadTest } from "../../vehicles/tools/municipalEquipment";
import { KitCard, KitGrid } from "./KitCard";
import { useWorkEquipment } from "./workEquipmentStore";

export function WorkEquipmentControls({ id, reduced }: {id: string; reduced: boolean}) {
  const control = useWorkEquipment(state => state.command?.id === id ? state.command : undefined);
  if (!control) return null;
  if (control.lights) return <PreviewControls key={control.id} control={control} reduced={reduced}/>;
  return <details className="work-print" name="trial-finish">
    <summary>{control.label}</summary>
    <div data-controller-row>
      <label>Preview position
        <select key={control.id} defaultValue="0" onChange={e => control.move(Number(e.target.value), reduced)}>
          {control.stops.map(stop => <option key={stop.at} value={stop.at}>{stop.name}</option>)}
        </select>
      </label>
      <small>Rotate the vehicle to inspect the equipment.</small>
    </div>
  </details>;
}

// Equipment positions are reversible inspection poses, never saved parts.
function PreviewControls({control, reduced}: {
  control: NonNullable<ReturnType<typeof useWorkEquipment.getState>["command"]>;
  reduced: boolean;
}) {
  const target = useWorkEquipment(s => s.target);
  const lit = useWorkEquipment(s => s.lit);
  const steady = useWorkEquipment(s=>s.steady);
  const brush = control.id === "review-street-sweeper";
  return <>
  <KitGrid label={control.label}>
    {control.stops.map(stop => <KitCard key={stop.at} label={brush && stop.at && (reduced || steady) ? "Step" : stop.name} aria-pressed={brush && stop.at && (reduced || steady) ? undefined : target===stop.at}
      picture={brush ? <svg viewBox="0 0 110 60">
        <path d="M49 6h12v14H49zM34 16h42l12 10H22z" fill="#aac6db"/>
        <path d="M26 28h58l14 16H12z" fill="#eaa045"/>
        {[18,30,42,54,66,78,90].map(x=><path key={x} d={`M${x} 44l${(55-x)*.27} -16`} strokeWidth="2" stroke="#7d4116"/>)}
        {!!stop.at && <path d="M11 46Q53 63 98 46l-8-1m8 1-4 7" fill="none" stroke="#88e6fc" strokeWidth="3"/>}
      </svg> : <svg viewBox="0 0 110 60">
        <path d="M9 37h60V27h23l9 14v9H9z" fill="#dc483d"/><path d="M76 31h13l6 9H76z" fill="#c6e7fa"/>
        {[23,38,84].map(x=><circle key={x} cx={x} cy="50" r="6" fill="#182432" stroke="#b7cad3"/>)}
        <g transform={`rotate(${stop.at?-22:0} 19 20) translate(0 ${stop.at?15:0})`}>
          <path d={`M14 14h${stop.at===.5?60:83}v7H14z`} fill="none" stroke="#deeaf4" strokeWidth="2.5"/>
          <path d={`M18 18h${stop.at===.5?57:78}`} stroke="#bac9d5" strokeWidth="6" strokeDasharray="2 5"/>
        </g>
      </svg>} onPress={()=>control.move(stop.at,reduced)}/>)}
    <KitCard label={control.road ? "Warning lights" : "Lights"} aria-pressed={lit} picture={<svg viewBox="0 0 110 60">
      <path d="M25 43h60v8H25z" fill="#a8bfcf"/><path d="M33 42l4-26h36l4 26z" fill={lit?"#ffc14b":"#875229"}/>
      <path d="M42 36l2-14h5" stroke="#fff3b7" strokeWidth="3" fill="none"/>
      {lit&&<path d="M55 2v9M15 8l14 11M10 31h16M95 8L81 19M84 31h16" stroke="#ffc24d" strokeWidth="4"/>}
    </svg>} onPress={()=>control.lights?.(!lit,reduced)}/>
  </KitGrid>
  {control.road && <AerialLights control={control.road} reduced={reduced}/>}
  </>;
}

function AerialLights({control, reduced}: {
  control: (test: AerialRoadTest, reduced: boolean) => void;
  reduced: boolean;
}) {
  const [test, setTest] = useState({...EMPTY_GARAGE_TEST, work:false});
  function change(patch: Partial<AerialRoadTest>) {
    setTest(current => ({...current, ...patch}));
  }
  // Reapply the selected circuits only to the current preview. The rig
  // restores both material banks when the inspector closes.
  useEffect(() => { control(test, reduced); }, [control, reduced, test]);
  return <details className="work-print" name="trial-finish">
    <summary data-controller-row style={{minHeight:44}}>Road and scene lights</summary>
    <div className="garage-diagnostics" data-controller-row data-controller-columns="auto">
      <GarageLampSwitches vehicle="review-fire-engine" test={test} change={change} reverse />
      <div className="garage-test-row">
        <button type="button" className="menu-control" aria-pressed={test.work}
          onClick={() => change({work:!test.work})}>Scene lights</button>
      </div>
    </div>
  </details>;
}
