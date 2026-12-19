import { GameButton } from "../../components/GameButton";
import { useState } from "react";
import { BRZ_CABIN_PARTS, type BrzCabinColors } from "../preview/brzCabin";
import { useBrzCabinStudio } from "./vehicleStudioStore";

export function BrzCabinColorControls() {
  const colors = useBrzCabinStudio(state => state.colors);
  const setColor = useBrzCabinStudio(state => state.setColor);
  const [selected, setSelected] = useState<keyof BrzCabinColors>("seat-fabric");
  const part = BRZ_CABIN_PARTS.find(item => item.id === selected)!;
  const shades = { Onyx:"#191c21", Stone:"#958e85", Ivory:"#eddabe", Cognac:"#b96632", Crimson:"#be1732", Navy:"#193d74" };
  return <div data-controller-rows className="look-cabin">
    <label data-controller-row>Cabin part<select value={selected} onChange={event => setSelected(event.target.value as keyof BrzCabinColors)}>
      {BRZ_CABIN_PARTS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select></label>
    <div className="paint-grid" data-controller-row data-controller-columns="auto">
      {Object.entries(shades).map(([title,color])=><GameButton key={color} className="paint-chip" variant="custom"
        aria-label={title} title={title} aria-pressed={colors[selected]===color} style={{backgroundColor:color}}
        onPress={()=>setColor(selected,color)}><span aria-hidden="true">{colors[selected]===color?"✓":""}</span></GameButton>)}
    </div>
    <label data-controller-row>{part.label} color<input type="color" value={colors[selected] ?? "#35373c"}
      onChange={event => setColor(selected, event.target.value)} /></label>
    <button type="button" className="menu-control" data-controller-row disabled={!colors[selected]} onClick={() => setColor(selected)}>Restore factory color</button>
    <p className="vehicle-studio-meta">Cabin colors are saved on this device.</p>
  </div>;
}
