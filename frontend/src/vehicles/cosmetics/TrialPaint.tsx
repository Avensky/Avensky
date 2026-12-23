import {useWindowTint} from "./useWindowTint";
import {WINDOW_TONES,type WindowTone} from "../../game/preview/windowTones";
import { finishes, type TrialStyle } from "./trialFinish";
import { factory, useChoice } from "./useTrialPaint";

export function TrialPaint({id}:{id:string}) {
  const {choice,change,key}=useChoice(id);
  const {tone,save}=useWindowTint(id);
  if (!key) return null;
  return <details className="work-print">
    <summary>Body paint</summary>
    <div data-controller-row>
      <small>Local to this device</small>
      <label>Window tint
        <select aria-label="Window tint" value={tone} onChange={e=>save(e.target.value as WindowTone)}>
          {Object.entries(WINDOW_TONES).map(([value,t])=><option key={value} value={value}>{t.label}</option>)}
        </select>
      </label>
      <input aria-label="Body tint" type="color" value={choice.color||"#286fdd"}
        onChange={e=>change({...choice,color:e.target.value})}/>
      <select aria-label="Paint finish" value={choice.color?choice.finish:""}
        onChange={e=>change({color:choice.color||"#286fdd",finish:e.target.value as TrialStyle["finish"]})}>
        <option disabled value="">Factory</option>
        {Object.keys(finishes).map(name=><option key={name}>{name}</option>)}
      </select>
      <button type="button" className="menu-control" disabled={!choice.color} onClick={()=>change(factory)}>Restore factory</button>
    </div>
  </details>;
}
