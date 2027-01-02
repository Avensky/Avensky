import { serviceMarkingsLabel } from "./vehicleMenuFlow";
import { GARAGE_WRAPS, garageWrap } from "../../vehicles/cosmetics/garageStyles";
import { PRINT_CROPS } from "../../vehicles/cosmetics/printCrop";
import { useWorkControls } from "../../vehicles/cosmetics/useWorkPrint";
import { workServices } from "../../vehicles/cosmetics/workServices";
import { KitCard, KitGrid } from "./KitCard";

export function WorkPrintControls({id}:{id:string}) {
  const {choice,change,report}=useWorkControls(id);
  if(!report)return null;
  if(!report.sides)return <span role="status">No clear panel</span>;
  const services=report.sides===2 ? workServices(id) : [];
  const {art,crop,service}=choice;
  const personal=garageWrap(art);
  return <details className="work-print" name="trial-finish">
    <summary data-controller-row style={{minHeight:44}}>Artwork</summary>
    <div>
      <small>{report.sides===2?"Both sides":"One side"} · This device</small>
      {services.length>0 && <KitGrid label={serviceMarkingsLabel}>
        {services.map(mark=><KitCard key={mark.id} label={mark.label} data-work-service={mark.id}
          picture={<img src={mark.url} alt=""/>} aria-pressed={service===mark.id}
          onPress={()=>change({art,crop,service:mark.id})}/>)}
        <KitCard label={personal?"Personal artwork":"No markings"} aria-pressed={!service}
          picture={personal ? <img src={personal.thumbnail} alt=""/> :
            <svg viewBox="0 0 100 48" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3">
              <rect x="21" y="8" width="58" height="32" rx="4"/><path d="M18 45L82 3"/>
            </svg>} onPress={()=>change({art,crop})}/>
      </KitGrid>}
      {report.inspect && <label key={service} data-controller-row>Tool case lid
        <input type="range" min="0" max="100" defaultValue="0"
          onChange={e=>report.inspect?.(e.currentTarget.valueAsNumber/100)}/>
      </label>}
      {(!service || !services.length) && <div data-controller-row>
        <select aria-label="Work vehicle artwork" value={art}
          onChange={e=>change({art:e.target.value,crop})}>
          <option value="">No artwork</option>
          {GARAGE_WRAPS.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        {art && <select aria-label="Work vehicle shape" value={crop}
          onChange={e=>change({art,crop:e.target.value})}>
          {Object.entries(PRINT_CROPS).filter(([key])=>key!=="factory").map(([key,label])=>
            <option key={key} value={key}>{label}</option>)}
        </select>}
      </div>}
      {report.failed && <span role="alert">{service?"Service fit unavailable":"Artwork unavailable"}</span>}
    </div>
  </details>;
}
