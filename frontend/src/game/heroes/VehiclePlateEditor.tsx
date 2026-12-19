import { GameButton } from "../../components/GameButton";
import { AssistedInput } from "../../components/text/AssistedInput";
import { editPlateText, normalizePlate, PLATE_LIMIT, STOCK_PLATE, type PlateStyle } from "../../vehicles/cosmetics/plateStyle";
import { Tick } from "./VehiclePanelPaint";
import "./vehiclePlateEditor.css";

const palettes = [
  ["Coast", STOCK_PLATE.plateColor, STOCK_PLATE.plateInk],
  ["Black & gold", "#17191e", "#ffce54"],
  ["Pacific", "#133f73", "#ffeb9b"],
  ["Canyon", "#712322", "#fff0cf"],
] as const;

function luminance(color: string) {
  const [r,g,b] = [1,3,5].map(start => {
    const c = parseInt(color.slice(start, start+2), 16) / 255;
    return c <= .04045 ? c / 12.92 : ((c+.055)/1.055) ** 2.4;
  });
  return .2126*r + .7152*g + .0722*b;
}

export function VehiclePlateEditor({current, applied, disabled, preview}: {
  current: PlateStyle;
  applied: PlateStyle;
  disabled: boolean;
  preview: (patch: PlateStyle) => void;
}) {
  const { plateText, plateColor, plateInk } = normalizePlate(current);
  const saved = normalizePlate(applied);
  const background = luminance(plateColor), inkLuma = luminance(plateInk);
  const lowContrast = (Math.max(background, inkLuma)+.05) / (Math.min(background, inkLuma)+.05) < 3;
  const stock = !plateText && plateColor === STOCK_PLATE.plateColor && plateInk === STOCK_PLATE.plateInk;
  const savedCustom = saved.plateText || saved.plateColor !== STOCK_PLATE.plateColor || saved.plateInk !== STOCK_PLATE.plateInk;
  return <div className="plate-editor">
    <div data-controller-row>
      <AssistedInput label="Plate text" placeholder={stock ? "Factory" : "AVENSKY"} value={current.plateText ?? ""}
        maxLength={PLATE_LIMIT} autoComplete="off" spellCheck={false} autoCapitalize="characters" disabled={disabled}
        aria-describedby="plate-help" onChange={text=>{ if (!disabled) preview({plateText:editPlateText(text)}); }}/>
    </div>
    <p id="plate-help">Up to 8 letters, numbers, spaces or hyphens.</p>
    <div className="plate-presets" role="group" aria-label="Plate colors" data-controller-row data-controller-columns="2">
      {palettes.map(([label, base, ink]) =>
        <GameButton variant="custom" key={label} aria-label={label} disabled={disabled}
          aria-pressed={!stock && base === plateColor && ink === plateInk}
          onPress={()=>preview({plateColor:base, plateInk:ink,
            ...(base === STOCK_PLATE.plateColor && !plateText ? {plateText:"AVENSKY"} : {})})}>
          <i aria-hidden="true" style={{backgroundColor:base,color:ink}}>{plateText || "AVENSKY"}</i>
          <span>{label}</span>
          {savedCustom && base === saved.plateColor && ink === saved.plateInk && <Tick/>}
        </GameButton>)}
    </div>
    <div className="plate-colors" data-controller-row>
      <label>Background<input type="color" aria-label="Plate background" value={plateColor} disabled={disabled}
        onChange={e=>preview({plateColor:e.target.value})}/></label>
      <label>Letters<input type="color" aria-label="Plate lettering" value={plateInk} disabled={disabled}
        onChange={e=>preview({plateInk:e.target.value})}/></label>
    </div>
    {lowContrast && <p role="status">Similar colors can make your plate hard to read.</p>}
    <GameButton variant="custom" className="look-link" data-controller-row disabled={disabled}
      onPress={()=>preview(STOCK_PLATE)}>Reset plate</GameButton>
  </div>;
}
