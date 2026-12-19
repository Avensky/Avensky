import { pieceById, type Piece } from "../document/layoutDocument";
import { worldProp } from "../props/worldPropCatalog";

export function PropAlternatives({ id, available, installed, choose }: {
  id: string; installed: boolean; available: (id: string) => boolean; choose: (piece: Piece) => void;
}) {
  const prop = worldProp(id);
  if (!prop) return null;
  const alternatives = (ids: string[]) => ids.filter(available).map(id => pieceById(id)!);
  const sameArt = alternatives(prop.sameArtIds), variants = alternatives(prop.alternativeIds);
  const detail = prop.delivery === "local-pack" ? (installed ? "Detailed local model installed" : "Detailed art uses a local pack") :
    prop.delivery === "staging-model" ? (installed?"Local model installed":"Staging model or simplified preview") : prop.delivery === "runtime-model" ? "Registered model" : "Authored prefab";
  const group = (label: string, pieces: Piece[]) => pieces.length > 0 && <label className="ww-field">
    <span>{label}</span>
    <select aria-label={label} value="" onChange={event => {
      const next = pieceById(event.target.value);
      if (next) choose(next);
    }}>
      <option value="">Choose a version…</option>
      {pieces.map(piece => <option key={piece.id} value={piece.id}>{worldProp(piece.id)!.label} [{piece.id}]</option>)}
    </select>
  </label>;
  return <>
    <p className="ww-note">{prop.role} · {detail}{prop.collision === "measured-mesh" && " · Measured collision"}
      {prop.roadWidthsM.length > 0 && " · Road " + prop.roadWidthsM.join(" / ") + " m"}</p>
    {prop.use && <p className="ww-note">{prop.use} · {prop.status} {prop.note}</p>}
    {(sameArt.length > 0 || variants.length > 0) && <details className="ww-landscape"><summary>Compare versions ({sameArt.length + variants.length})</summary>
      {group("Same source art", sameArt)}
      {group("Similar pieces with different art", variants)}
    </details>}
  </>;
}
