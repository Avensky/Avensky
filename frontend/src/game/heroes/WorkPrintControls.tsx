import { GARAGE_WRAPS } from "../../vehicles/cosmetics/garageStyles";
import { PRINT_CROPS } from "../../vehicles/cosmetics/printCrop";
import { useWorkControls } from "../../vehicles/cosmetics/useWorkPrint";

export function WorkPrintControls({id}:{id:string}) {
  const {choice,change,report}=useWorkControls(id);
  if(!report)return null;
  if(!report.sides)return <span role="status">No clear panel</span>;
  return <details className="work-print">
    <summary>Artwork</summary>
    <div data-controller-row>
      <small>{report.sides===2?"Both sides":"One side"} · This device</small>
      <select aria-label="Work vehicle artwork" value={choice.art}
        onChange={e=>change({...choice,art:e.target.value})}>
        <option value="">No artwork</option>
        {GARAGE_WRAPS.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
      </select>
      {choice.art && <select aria-label="Work vehicle shape" value={choice.crop}
        onChange={e=>change({...choice,crop:e.target.value})}>
        {Object.entries(PRINT_CROPS).filter(([key])=>key!=="factory").map(([key,label])=>
          <option key={key} value={key}>{label}</option>)}
      </select>}
      {report.failed && <span role="alert">Artwork unavailable</span>}
    </div>
  </details>;
}
