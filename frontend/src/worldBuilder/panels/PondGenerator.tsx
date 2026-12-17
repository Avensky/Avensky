import { useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import type { WorldLayout } from "../document/layoutDocument";
import { LandscapePlacement } from "./LandscapePlacement";
import type { PondKind } from "../generation/parkPond";

export function PondGenerator({base, enter, create}: {
  base: WorldLayout;
  enter: (id: string) => void;
  create: (style: PondKind) => void;
}) {
  const [style, setStyle] = useState<PondKind>("duck");
  const name = style === "duck" ? "Duck Pond" : "Park Pond";
  return <LandscapePlacement base={base} enter={enter} recipe={{kind:"pond", style}} name={name}>
    <h3>Pond size</h3>
    <div className="ww-card-grid">
      <WorldButton selected={style==="duck"} onPress={()=>setStyle("duck")}>Duck Pond</WorldButton>
      <WorldButton selected={style==="park"} onPress={()=>setStyle("park")}>Park Pond</WorldButton>
    </div>
    <p className="ww-note">{style==="duck"
      ? "A small pool with a footbridge between its banks."
      : "A larger pond for a park, with a footbridge and paths to the water."}</p>
    <WorldButton onPress={()=>create(style)}>Create separate {name} project</WorldButton>
  </LandscapePlacement>;
}
