// Compare saved placement policy with emitted panels before damage or streaming.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { partTransform } from "../../frontend/src/worldBuilder/document/layoutDocument.ts";
import { harborPieces } from "../../frontend/src/worldBuilder/generation/harborPieces.ts";
import { isFence, fencePieces, straight } from "../../frontend/src/worldBuilder/fences/catalog.ts";
import { railObjects, railParent } from "../../frontend/src/worldBuilder/fences/railRuns.ts";
import { validateModel } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { savedLayouts } from "./authored_tunnels.mjs";
import { railCost } from "./environment_cost.mjs";

const boxes = panel => panel.parts.filter(p => p.shape === "box" && p.solid !== false);
const templates = new Map([...harborPieces,...fencePieces].filter(p=>isFence(p.id)).map(p=>[p.id,boxes(p)]));

// Compare corresponding box corners in metres, including the signed
// rise along local X. This measures authored envelopes before physics.
export function corners(panel, part) {
  const {position:[x,y,z],size:[w,h,d],yaw}=partTransform(panel,part);
  const c=Math.cos(yaw), s=Math.sin(yaw), rise=(part.rise ?? 0)*panel.size[1];
  const points=[];
  for (const i of [-.5,.5]) for (const j of [-.5,.5]) for (const k of [-.5,.5])
    points.push([x+c*i*w+s*k*d,y+j*h+i*rise,z-s*i*w+c*k*d]);
  if (!points.every(p=>p.every(Number.isFinite))) throw Error("Invalid guardrail frame: "+panel.id);
  return points;
}

function cornerError(expected,panel,enabled) {
  const candidates=enabled.map(part=>corners(panel,part));
  let worst=0;
  for (const part of templates.get(expected.piece)) {
    const rise=expected.piece===straight ? expected.parts[0].rise : undefined;
    const target=corners(expected,{...part,rise});
    // Do not let one box cover two sections of a bend.
    const errors=candidates.map(points=>Math.max(...points.map(([x,y,z],i)=>
      Math.hypot(x-target[i][0],y-target[i][1],z-target[i][2]))));
    const nearest=Math.min(...errors);
    candidates.splice(errors.indexOf(nearest),1);
    worst=Math.max(worst,nearest);
  }
  return worst;
}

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
  let hidden=0, visualOnly=0, covered=0, legacy=0, maxCornerErrorM=0;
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
    const minimum=templates.get(panel.piece).length;
    if (enabled.length<minimum || enabled.some(p=>!p.size.every(v=>Number.isFinite(v) && v>0)) ||
        !panel.size.every(v=>Number.isFinite(v) && v>0))
      issues.push({parent,id,kind:"lost-coverage",minimum,boxes:enabled.length});
    else if (expected.piece===straight && expected.parts.length===1) {
      // Legacy excavation rails can run along Z with a custom box.
      legacy++;
      covered++;
    } else {
      const errorM=cornerError(expected,panel,enabled);
      maxCornerErrorM=Math.max(maxCornerErrorM,errorM);
      if (errorM>.0001) issues.push({parent,id,kind:"box-mismatch",errorM});
      else covered++;
    }
  }
  for (const id of actual.keys()) issues.push({parent:railParent(id),id,kind:"unexpected-panel"});
  return {covered,visualOnly,hidden,legacy,maxCornerErrorM,overrides:[...overrides.values()],issues};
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
