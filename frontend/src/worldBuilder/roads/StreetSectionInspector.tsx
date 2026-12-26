import { useState } from "react";
import type { LayoutObject } from "../document/layoutDocument";
import { regionalSection } from "./regionalSections";
import { southBayPaintSection } from "./southBayStreet";
import { compareHeight, gridSurvey } from "./streetSectionAudit";

export function StreetSectionInspector({ item }: { item: LayoutObject }) {
  const [index, setIndex] = useState(0);
  const [height, setHeight] = useState("");
  const [offset, setOffset] = useState("");
  const grid = item.terrain;
  if (!grid) return null;
  const last = grid.points.length - 1;
  const selected = Math.min(index, last);
  const sample = gridSurvey(item, selected);
  if (!sample) return null;
  const { point, row, column, section } = sample;
  const south = southBayPaintSection(item);
  const regional = grid.traffic === "two-way" ? regionalSection(item.id) : undefined;
  const lanes = south ? south.lanes.forward + south.lanes.backward : regional?.lanes;
  const reference = south?.width ?? regional?.width;
  const comparison = compareHeight(point[1], height, offset);
  return (
    <details className="le-road-settings">
      <summary>Survey grid · metres</summary>
      <p style={{overflowWrap:"anywhere"}}>{item.id} · {grid.traffic ?? (grid.trail ? "trail" : "terrain")}</p>
      <label>Vertex (0–{last})
        <input type="number" min={0} max={last} value={selected}
          onChange={e => {
            const next = Math.min(last, Math.max(0, Math.trunc(Number(e.target.value))));
            setIndex(next);
            setHeight("");
          }}/>
      </label>
      <p>Row {row} · column {column}</p>
      <p>{point.map((v,i) => "XYZ"[i] + " " + v.toFixed(3)).join(" · ")}</p>
      {section && <>
        <p>Edge span {section.width.toFixed(3)} m · rise A→B {section.rise.toFixed(3)} m</p>
        <p>Catalog lanes {lanes || "unknown"}
          {south && lanes ? " (" + south.lanes.forward + " forward, " + south.lanes.backward + " back)" : ""}
          {reference != null && " · nominal span " + reference.toFixed(3) + " m"}
        </p>
      </>}
      <p>Use the same X/Z and surface. Check deck, ground or path before comparing.</p>
      <label>Source height (m)
        <input type="number" step="any" value={height} onChange={e => setHeight(e.target.value)}/>
      </label>
      <label>Source → game offset (m)
        <input type="number" step="any" value={offset} onChange={e => setOffset(e.target.value)}/>
      </label>
      <p aria-live="polite">{comparison
        ? "Expected Y " + comparison.expected.toFixed(3) + " · game minus expected " + comparison.residual.toFixed(3) + " m"
        : "Enter both values. Positive differences mean the model is higher."}</p>
      <small>Authored vertices only. Verify collision and rendered height separately.</small>
    </details>
  );
}
