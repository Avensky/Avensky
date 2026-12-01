import { useState } from "react";
import type { LibraryTab } from "../document/libraryCatalog";
import "./worldScopePlanner.css";

export const WORLD_SCOPES = [
  { id: "region", label: "World / Region", icon: "◈", hint: "Connect cities, mountains and routes", tab: "chunks3" },
  { id: "city", label: "City", icon: "▦", hint: "Neighborhoods, roads and districts", tab: "chunks3" },
  { id: "district", label: "District", icon: "▥", hint: "A few connected neighborhoods", tab: "chunks2" },
  { id: "block", label: "Block", icon: "▤", hint: "Streets, lots and buildings", tab: "blocks" },
  { id: "lot", label: "House / Lot", icon: "⌂", hint: "Build a home or private yard", tab: "buildings" },
  { id: "garage", label: "Garage", icon: "▣", hint: "Work on a single garage space", tab: "garages" },
  { id: "lake", label: "Lake / Shore", icon: "≈", hint: "Plan a lake, coast and shoreline", tab: "greenery" },
] as const satisfies ReadonlyArray<{ id: string; label: string; icon: string; hint: string; tab: LibraryTab }>;
export const WORLD_LANDSCAPES = [
  { id: "flat", label: "Flat", icon: "▱", hint: "Level terrain for roads or lots" },
  { id: "hills", label: "Hills", icon: "⌁", hint: "Rolling grades and curved roads" },
  { id: "mountain", label: "Mountain", icon: "△", hint: "Highlands, passes and tunnels" },
  { id: "water", label: "Water", icon: "≈", hint: "Lakes, canals and coastlines" },
] as const;
export type WorldScopeId = (typeof WORLD_SCOPES)[number]["id"];
export type WorldLandscapeId = (typeof WORLD_LANDSCAPES)[number]["id"];
export type WorldScopePlan = { scope: WorldScopeId; landscape: WorldLandscapeId };

export function WorldScopePlanner({
  onClose, onContinue, initial,
}: {
  onClose: () => void;
  onContinue: (plan: WorldScopePlan, tab: LibraryTab) => void;
  initial?: WorldScopePlan;
}) {
  const [scope, setScope] = useState<WorldScopeId>(initial?.scope ?? "block");
  const [landscape, setLandscape] = useState<WorldLandscapeId>(initial?.landscape ?? "flat");
  const [step, setStep] = useState<"scope" | "landscape">("scope");
  const selected = WORLD_SCOPES.find(item => item.id === scope)!;
  return (
    <div className="le-planner-backdrop">
      <section className="le-planner" role="dialog" aria-modal="true" aria-label="Plan world editing scope">
        <div className="le-planner-heading">
          <div><span className="le-planner-kicker">WORLD BUILDER · {step === "scope" ? "01 / 02" : "02 / 02"}</span>
            <h2>{step === "scope" ? "Choose your scale" : "Choose your landscape"}</h2>
          </div>
          <button type="button" aria-label="Close world planner" onClick={onClose}>✕</button>
        </div>
        <p className="le-planner-intro">{step === "scope"
          ? "Start with the area you want to work on. You can build smaller places inside larger worlds."
          : "Choose the terrain direction. Terrain and map size are independent, so a city can contain hills, mountains and lakes."}</p>
        {step === "scope" ? (
          <div className="le-planner-options" role="group" aria-label="Editing scale">
            {WORLD_SCOPES.map(item => <button type="button" className="le-planner-option" key={item.id}
              aria-pressed={scope === item.id} onClick={() => setScope(item.id)}>
              <span className="le-planner-symbol" aria-hidden="true">{item.icon}</span>
              <span><strong>{item.label}</strong><small>{item.hint}</small></span>
              <span className="le-planner-check" aria-hidden="true">{scope === item.id ? "✓" : ""}</span>
            </button>)}
          </div>
        ) : (
          <div className="le-planner-options" role="group" aria-label="Landscape">
            {WORLD_LANDSCAPES.map(item => <button type="button" className="le-planner-option" key={item.id}
              aria-pressed={landscape === item.id} onClick={() => setLandscape(item.id)}>
              <span className="le-planner-symbol" aria-hidden="true">{item.icon}</span>
              <span><strong>{item.label}</strong><small>{item.hint}</small></span>
              <span className="le-planner-check" aria-hidden="true">{landscape === item.id ? "✓" : ""}</span>
            </button>)}
          </div>
        )}
        <p className="le-planner-footnote">Planning selection only. This does not resize the installed world, generate terrain, overwrite existing objects, or change server collision data.</p>
        <div className="le-planner-actions">
          <button type="button" onClick={() => step === "scope" ? onClose() : setStep("scope")}>
            {step === "scope" ? "Cancel" : "Back"}
          </button>
          <button type="button" className="le-primary" onClick={() => step === "scope"
            ? setStep("landscape")
            : onContinue({ scope, landscape }, selected.tab)}>
            {step === "scope" ? "Next: landscape" : "Open editor"}
          </button>
        </div>
      </section>
    </div>
  );
}
