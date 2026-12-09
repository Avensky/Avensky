import { plantTypes, plants } from "./catalog";
import { installPlants, usePlantPack } from "./privatePlants";

export function PlantPicker({value,change}:{value:string;change:(value:string)=>void}){
  const {busy,error,installed}=usePlantPack();
  return <>
    <label className="ww-field">Plant type<select value={value} onChange={e=>change(e.target.value)}>
      <option value="">All plants</option>
      {plantTypes.map(t=><option key={t}>{t}</option>)}
    </select></label>
    <label className="ww-field">{busy?"Checking plants…":installed?plants.length+" models installed · Replace pack":"Install Planting ZIP on this device"}
      <input type="file" accept=".zip" disabled={busy} onChange={e=>{
        const file=e.target.files?.[0];
        if(file) void installPlants(file);
        e.target.value="";
      }}/>
    </label>
    {error && <p role="alert">{error}</p>}
    {!installed && <p className="ww-note">Unavailable models use simplified plants. The ZIP stays on this device.</p>}
  </>;
}
