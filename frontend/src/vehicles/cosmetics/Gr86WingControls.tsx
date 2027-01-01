import { useEffect } from "react";
import { KitCard, KitGrid } from "../../game/heroes/KitCard";
import { chooseGr86Wing, gr86WingSource, useGr86WingPreview } from "../../game/preview/gr86WingPreview";
import { otherGr86Wing, type Gr86WingChoice, type Gr86WingId } from "../tools/gr86Wing";

// A compact rear-profile illustration, not a second viewer or a generic
// vehicle thumbnail. The verified assemblies differ in span, height,
// mounting-post reach and end plates. The painted deck remains in every tile.
function RearAeroPicture({build}: {build: Gr86WingId | "removed"}) {
  const wide = build === "review-gr86-zn8-xeno-wide";
  const pandem = build === "review-gr86-zn8-pandem-v1";
  return <svg viewBox="0 0 160 80" aria-hidden="true" focusable="false" strokeLinejoin="round">
    <ellipse cx="80" cy="74" rx="69" ry="4" fill="#0008"/>
    <path d="M25 66 28 51 40 44 120 44 132 51 135 66 124 73 36 73Z" fill="#8499ad" stroke="#d2e0ed"/>
    <path d="M40 44h80l12 7H28Z" fill="#c5d3df" stroke="#e3eef5" strokeWidth="1"/>
    <path d="M29 58h27l-4 8H31Zm75 0h27l-2 8h-21Z" fill="#b64443" stroke="#df8a7c"/>
    <path d="M58 67h44v5H58Z" fill="#263746"/>
    {build !== "removed" && <g fill={pandem ? "#a9bbc9" : "#354655"} stroke="#e5bc78" strokeWidth="1.8">
      {wide ? <>
        <path d="M65 46 60 20h6l6 26ZM95 46l5-26h6l-4 26Z"/>
        <path d="M12 18 22 14h116l10 4-8 7H20Z"/>
        <path d="M12 12h7v32h-7Zm129 0h7v32h-7Z"/>
      </> : pandem ? <>
        <path d="M45 46l4-9h7l-1 9Zm60 0-1-9h7l4 9Z"/>
        <path d="M23 34 35 29h90l12 5-5 7H28Z"/>
      </> : <>
        <path d="M69 46l-3-11h6l4 11Zm15 0 4-11h6l-3 11Z"/>
        <path d="M23 31 35 26h90l12 5-8 6H31Z"/>
      </>}
    </g>}
  </svg>;
}

export function Gr86WingControls({id}: {id: Gr86WingId}) {
  const preview = useGr86WingPreview(s => s.preview?.id === id ? s.preview : null);
  const other = otherGr86Wing(id);
  const ready = !!preview && preview.status !== "unavailable";
  const applied = preview?.status === "applied" ? preview.choice : "factory";
  const loading = preview?.status === "loading";
  const cards: {choice: Gr86WingChoice; build: Gr86WingId | "removed"; label: string; disabled: boolean}[] = [
    {choice:"factory", build:id, label:"Original", disabled:!preview},
    {choice:"removed", build:"removed", label:"No wing", disabled:!ready},
  ];
  if (other) cards.push({choice:other, build:other, label:other.endsWith("wide") ? "Xeno wide wing" : "Xeno RZ wing",
    disabled:!ready || !gr86WingSource(other)});
  useEffect(() => () => chooseGr86Wing(id, "factory"), [id]);
  return <details className="work-print" name="trial-finish" onToggle={event => {
    if (!event.currentTarget.open) chooseGr86Wing(id, "factory");
  }}>
    <summary className="kit-summary" style={{minHeight:44}}><span className="vehicle-choice-art" aria-hidden="true"><RearAeroPicture build={id}/></span>Shared rear aero</summary>
    <div>
      <KitGrid label="GR86 rear aero preview" busy={loading}>
        {cards.map(({choice,build,label,disabled})=><KitCard key={choice} label={label} picture={<RearAeroPicture build={build}/>}
          data-gr86-wing-choice={choice} aria-pressed={applied === choice} disabled={disabled}
          onPress={()=>chooseGr86Wing(id,choice)}/>)}
      </KitGrid>
      <small role="status">{loading ? "Loading compatible part…" :
        preview?.status === "failed" ? "Original wing restored. Select the wing to try again." :
        preview?.status === "unavailable" ? "Wing unavailable for this model." :
        "Preview only. Closing restores the original wing."}</small>
    </div>
  </details>;
}
