import { ports, portNames, validPort } from "../../vehicles/purgePorts";
import { selectPurgePort, colors, customize, linePressure, mounts, refill, reserve, slots, useKits, type BottleStyle } from "../../vehicles/nitrousInventory";
import { useCabinLayout } from "./cabinLayout";
import { useHeroLoadouts } from "../../vehicles/cosmetics/heroLoadouts";

export function NitrousKit({id, disabled = false, trial = false}: {id:string; disabled?:boolean; trial?:boolean}) {
  const kit = useKits(s => s[id]);
  const layout = useCabinLayout(s => s[id]);
  const trunk = useHeroLoadouts(s => s.loadouts[id]?.trunkProp);
  if (!kit) return null;
  const active = slots(id,layout,trunk);
  const {size,color,mount} = kit.style;
  const fill = reserve(kit,active);
  const count = id === "brz" ? 3 : id === "mini" ? 2 : 1;
  const seconds = active.length * (size === "Compact" ? 5 : 10);
  return <details className={trial ? "work-print nitrous-kit" : "nitrous-kit"} data-controller-row>
    <summary>NOS kit{!trial && (seconds ? " · " + seconds + " s" : " · Stored")}</summary>
    <div>
      <strong>{active.length ? (seconds * fill / 100).toFixed(1) + " s left · " + linePressure(fill/100,false) + " PSI" : "No bottle fitted"}</strong>
      {id==="brz" && <label>Purge location<select value={kit.port} disabled={disabled}
        onChange={e=>selectPurgePort(validPort(e.target.value))}>
        {portNames.map(name=><option key={name} value={name}>{ports[name].label}</option>)}
      </select></label>}
      <label>Bottle size<select disabled={disabled} value={size}
        onChange={e=>customize(id,{size:e.target.value as BottleStyle["size"]})}>
        <option value="Compact">Compact · 5 s</option><option value="Standard">Standard · 10 s</option>
      </select></label>
      <label>Bottle color<select disabled={disabled} value={color}
        onChange={e=>customize(id,{color:e.target.value as BottleStyle["color"]})}>
        {Object.keys(colors).map(c=><option key={c}>{c}</option>)}
      </select></label>
      <label>Mount finish<select disabled={disabled} value={mount}
        onChange={e=>customize(id,{mount:e.target.value as BottleStyle["mount"]})}>
        {Object.keys(mounts).map(c=><option key={c}>{c}</option>)}
      </select></label>
      <small>{size} inventory · saved on this device</small>
      {kit[size].slice(0,count).map((n,i)=><span key={i}>{i===2?"Trunk":"Bottle "+(i+1)} · {active.includes(i)?"Fitted":"Stored"} · {n}%</span>)}
      <button type="button" className="menu-control" disabled={disabled || !active.length || fill===100}
        onClick={()=>refill(id,active)}>Refill for next spawn</button>
      <small>Stop at a fuel station or service center to refill the car you’re driving.</small>
    </div>
  </details>;
}
