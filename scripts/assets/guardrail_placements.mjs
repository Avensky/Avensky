// Compare saved placement policy with emitted panels before damage or streaming.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isFence, fencePieces } from "../../frontend/src/worldBuilder/fences/catalog.ts";
import { railObjects, railParent } from "../../frontend/src/worldBuilder/fences/railRuns.ts";
import { validateModel } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { savedLayouts } from "./authored_tunnels.mjs";
import { railCost } from "./environment_cost.mjs";

const boxes = panel => panel.parts.filter(p => p.shape === "box" && p.solid !== false);
const required = new Map(fencePieces.map(piece => [piece.id,boxes(piece).length]));

export function guardrailPlacements(objects, emitted = railObjects(objects)) {
  const parents = new Map(objects.map(o => [o.id,o]));
  if (parents.size !== objects.length) throw Error("Duplicate placement identity");
  // Preserve the complete layout so Summit's existing shoulder panels
  // suppress duplicate bridge runs even in the visibility comparison.
  const visible = objects.map(o => {
    if (!o.model) return o;
    validateModel(o.model);
    return {...o,model:{...o.model,visible:{...o.model.visible,walls:true}}};
  });
  const actual = new Map();
  for (const panel of emitted.filter(p => isFence(p.piece))) {
    if (actual.has(panel.id)) throw Error("Duplicate rail identity: "+panel.id);
    actual.set(panel.id,panel);
  }
  const issues=[], overrides=new Map();
  let hidden=0, visualOnly=0, covered=0;
  for (const expected of railObjects(visible).filter(p => isFence(p.piece))) {
    const id=expected.id, parent=railParent(id), source=parents.get(parent);
    if (!source) throw Error("Orphan rail: "+id);
    const panel=actual.get(id);
    actual.delete(id);
    const reason = source.model?.visible.walls===false ? "hidden" :
      source.solid===false ? "object-disabled" : source.model?.collision.walls===false ? "walls-disabled" : null;
    if (reason) {
      if (!overrides.has(parent)) overrides.set(parent,{parent,reason,panels:0});
      overrides.get(parent).panels++;
    }
    if (reason==="hidden") {
      hidden++;
      if (panel) issues.push({parent,id,kind:"unexpected-visible"});
      continue;
    }
    if (!panel || panel.piece!==expected.piece) {
      issues.push({parent,id,kind:panel ? "wrong-shape" : "missing-panel"});
      continue;
    }
    const enabled=panel.solid ? boxes(panel) : [];
    if (reason) {
      visualOnly++;
      if (enabled.length) issues.push({parent,id,kind:"unexpected-collision"});
      continue;
    }
    const minimum=required.get(panel.piece) ?? 1;
    if (enabled.length<minimum || enabled.some(p=>!p.size.every(v=>Number.isFinite(v) && v>0)) ||
        !panel.size.every(v=>Number.isFinite(v) && v>0))
      issues.push({parent,id,kind:"lost-coverage",minimum,boxes:enabled.length});
    else covered++;
  }
  for (const id of actual.keys()) issues.push({parent:railParent(id),id,kind:"unexpected-panel"});
  return {covered,visualOnly,hidden,overrides:[...overrides.values()],issues};
}

export function auditGuardrails(maps=savedLayouts()) {
  return maps.map(({map_id:map,authored_layout:{objects}}) =>
    ({map,cost:railCost(objects),...guardrailPlacements(objects)}));
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=auditGuardrails();
  console.log(JSON.stringify(report,null,2));
  if (!report.some(r=>r.covered) || report.some(r=>r.issues.length)) process.exitCode=1;
}
