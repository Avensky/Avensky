import type { WaterfrontStyle } from "./waterfrontDistrict.ts";

/** Compact, purpose-first choices. The underlying recipe IDs and saved plans
 * remain unchanged so older projects continue to load. */
export const waterfrontWorkflows = [
  {
    id: "arrivals",
    label: "Yacht guest arrivals",
    detail: "Restaurant frontage, visiting yachts, boarding ramps and passenger drop-off.",
    styles: ["yacht-club-landing"],
  },
  {
    id: "marinas",
    label: "Marinas & berths",
    detail: "Member slips, recreational launches and larger visiting-yacht quays.",
    styles: ["yacht-basin", "marina-cove", "superyacht-quay"],
  },
  {
    id: "public",
    label: "Beaches & launches",
    detail: "Public shore access, bathing beaches and a separate small-boat ramp.",
    styles: ["marina-cove", "dune-beach"],
  },
  {
    id: "working",
    label: "Working harbor",
    detail: "Cruise passengers, cargo handling and fishing vessels use separate piers.",
    styles: ["cruise-terminal", "cargo-terminal", "fishing-harbor"],
  },
] as const satisfies readonly {
  id: string;
  label: string;
  detail: string;
  styles: readonly WaterfrontStyle[];
}[];

export type WaterfrontWorkflow = typeof waterfrontWorkflows[number]["id"];

export function workflowForWaterfrontStyle(style: WaterfrontStyle): WaterfrontWorkflow {
  return waterfrontWorkflows.find(group => group.styles.some(candidate => candidate === style))?.id ?? "marinas";
}

export function stylesForWaterfrontWorkflow(workflow: WaterfrontWorkflow): readonly WaterfrontStyle[] {
  return waterfrontWorkflows.find(group => group.id === workflow)?.styles ?? [];
}
