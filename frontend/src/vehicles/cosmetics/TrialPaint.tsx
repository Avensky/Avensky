import { useKitChoice } from "./useTrialKit";
import { rallyBase } from "./rallyKit";
import { standardGear,type RunningGear } from "./trialWheels";
import { TREADS,TIRES,RIMS,FINISHES,WALLS } from "../../game/heroes/wheelStudio";
import { liveries, trialDesign } from "./avenskyFinishes";
import {useWindowTint} from "./useWindowTint";
import {WINDOW_TONES,type WindowTone} from "../../game/preview/windowTones";
import { finishes, type TrialStyle } from "./trialFinish";
import { factory, useChoice } from "./useTrialPaint";

export function TrialPaint({id}:{id:string}) {
  const {choice,change,key}=useChoice(id);
  const {tone,save}=useWindowTint(id);
  const {kit,save:setKit,fit}=useKitChoice(id);
  if (!key) return null;
  const control=(field:keyof RunningGear,label:string,options:Record<string,string>)=>
    <label>{label}<select aria-label={label} value={kit.gear?.[field]}
      onChange={e=>setKit({...kit,gear:{...(kit.gear??standardGear),[field]:e.target.value}})}>
      {Object.entries(options).filter(([value])=>value!=="stock").map(([value,name])=>
        <option key={value} value={value}>{name}</option>)}
    </select></label>;
  return <details className="work-print">
    <summary>Paint and equipment</summary>
    <div data-controller-row>
      <small>Local to this device</small>
      {id===rallyBase && <>
        <button type="button" className="menu-control" onClick={()=>{
          change(trialDesign(liveries.find(p=>p.name==="Otay Rally")!));
          setKit({gear:fit?.seats?standardGear:undefined,lamps:true});
        }}>Apply Avensky Rally</button>
        <label><input type="checkbox" checked={!!kit.lamps} onChange={e=>setKit({...kit,lamps:e.target.checked})}/> Rally lamps</label>
        {fit?.blocked && <small role="status">No clear pair of lamp mounts. Lamps left off.</small>}
      </>}
      {fit?.seats && <>
        <label><input type="checkbox" checked={!!kit.gear} onChange={e=>setKit({...kit,gear:e.target.checked?standardGear:undefined})}/> Custom wheels</label>
        {kit.gear && <>
          {control("rim","Rim style",RIMS)}
          {control("finish","Rim finish",FINISHES)}
          {control("tire","Tire profile",TIRES)}
          {control("tread","Tread pattern",TREADS)}
          {control("wall","Sidewall",WALLS)}
        </>}
      </>}
      {kit.gear && fit && !fit.seats && <small>Wheel fit could not be verified. Using stock wheels.</small>}
      <label>Avensky designs
        <select aria-label="Avensky designs" value={choice.design??""}
          onChange={e=>{const p=liveries.find(p=>p.name===e.target.value); if(p)change(trialDesign(p));else change({color:choice.color,finish:choice.finish});}}>
          <option value="">Plain paint</option>
          {liveries.map(p=><option key={p.name} value={p.name}>{p.family} · {p.name}</option>)}
        </select>
      </label>
      <label>Window tint
        <select aria-label="Window tint" value={tone} onChange={e=>save(e.target.value as WindowTone)}>
          {Object.entries(WINDOW_TONES).map(([value,t])=><option key={value} value={value}>{t.label}</option>)}
        </select>
      </label>
      <input aria-label="Body tint" type="color" value={choice.color||"#286fdd"}
        onChange={e=>change({finish:choice.finish,color:e.target.value})}/>
      <select aria-label="Paint finish" value={choice.color?choice.finish:""}
        onChange={e=>change({color:choice.color||"#286fdd",finish:e.target.value as TrialStyle["finish"]})}>
        <option disabled value="">Factory</option>
        {Object.keys(finishes).map(name=><option key={name}>{name}</option>)}
      </select>
      <button type="button" className="menu-control" disabled={!choice.color&&!kit.gear&&!kit.lamps} onClick={()=>{change(factory);setKit({});}}>Restore factory</button>
    </div>
  </details>;
}
