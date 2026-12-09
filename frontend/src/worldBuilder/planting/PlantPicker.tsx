import { plantTypes, plants } from "./catalog";
import { installPlants, usePlantPack } from "./privatePlants";

export function PlantPicker({value,change}:{value:string;change:(value:string)=>void}){
  const {busy,error,installed,count}=usePlantPack();
  return <>
    <label className="ww-field">Plant type<select value={value} onChange={e=>change(e.target.value)}>
      <option value="">All plants</option>
      {plantTypes.map(t=><option key={t}>{t}</option>)}
    </select></label>
    <label className="ww-field">{busy?"Checking plants…":installed?count+" models installed · Replace pack":"Install Planting ZIP on this device"}
      <input type="file" accept=".zip" disabled={busy} onChange={e=>{
        const file=e.target.files?.[0];
        if(file) void installPlants(file);
        e.target.value="";
      }}/>
    </label>
    {error && <p role="alert">{error}</p>}
    {installed && count<plants.length && <p className="ww-note">Choose the 111-model ZIP to enable HeliosVegetation Vol. 3 street palms.</p>}
    {value==="Hedges" && <p className="ww-note">Use Continuous hedge for a row. Adjust its length with the Z size.</p>}
    {!installed && <p className="ww-note">Unavailable models use simplified plants. The ZIP stays on this device.</p>}
  </>;
}
