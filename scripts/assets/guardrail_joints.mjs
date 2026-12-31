// Offline, before damage. Never bridge separate runs or adjacent placements.
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import bridges from "../../avenlab-server/src/assets/models/rail-runs.json" with {type:"json"};
import highways from "../../avenlab-server/src/assets/models/highway-rails.json" with {type:"json"};
import {kitAsset} from "../../frontend/src/worldBuilder/mapKit/catalog.ts";
import {modelAsset} from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import {GUARDRAIL_MODULE_METERS} from "../../frontend/src/worldBuilder/generation/harborPieces.ts";
import {railObjects,railParent} from "../../frontend/src/worldBuilder/fences/railRuns.ts";
import {corners} from "./guardrail_placements.mjs";
import {savedLayouts} from "./authored_tunnels.mjs";

const profiles={...bridges,...highways};
const difference=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const edges=box=>[1,2,4].map(i=>difference(box[i],box[0]));

// Separating axes for two parallelepipeds, including a signed grade.
// The largest projection gap bounds separation from below.
export function separation(a,b) {
  const u=edges(a),v=edges(b);
  const normals=e=>e.map((p,i)=>cross(p,e[(i+1)%3]));
  let gap=0;
  for (const axis of [...normals(u),...normals(v),...u.flatMap(p=>v.map(q=>cross(p,q)))]) {
    const length=Math.hypot(...axis);
    if (length<1e-12) continue;
    const [x,y,z]=axis.map(n=>n/length);
    const project=([i,j,k])=>i*x+j*y+k*z;
    const left=a.map(project),right=b.map(project);
    gap=Math.max(gap,Math.min(...left)-Math.max(...right),Math.min(...right)-Math.max(...left));
  }
  return gap;
}

// Panel numbers continue across independent profile runs. Recover their
// boundaries from source stations, never from proximity of emitted ends.
function runLengths(o,objects,count) {
  const id=o.model?.asset??o.piece;
  if (id==="highway-guardrail") return [count];
  const size=o.model?modelAsset(id)?.size:kitAsset(id)?.size;
  if (!size || !Object.hasOwn(profiles,id)) throw Error("Unknown rail profile "+id);
  const skip=id==="wb-bridgeset-bridge03" && o.id.endsWith("viaduct") &&
    objects.some(v=>v.id.startsWith(o.id.slice(0,-"viaduct".length)+"river-rail-")) ? 2 : 0;
  const scale=p=>p.map((v,i)=>v*Math.fround(o.size[i])/Math.fround(size[i]));
  const lengths=profiles[id].runs.slice(skip).map(run=>run.slice(1).reduce((n,p,i)=>{
    const [dx,,dz]=difference(scale(p),scale(run[i]));
    const m=Math.sqrt(dx*dx+dz*dz);
    return n+(m<.01?0:Math.ceil(m/GUARDRAIL_MODULE_METERS));
  },0));
  if (lengths.reduce((a,b)=>a+b,0)!==count) throw Error("Rail station mismatch "+o.id);
  return lengths;
}

function end(panel,sign) {
  const yaw=panel.yaw*Math.PI/180, [x,y,z]=panel.position;
  const along=sign*panel.size[0]/2;
  return [x+along*Math.cos(yaw),y+sign*(panel.parts[0].rise??0)*panel.size[1]/2,z-along*Math.sin(yaw)];
}

export function* fittedRuns(objects,panels=railObjects(objects)) {
  const groups=new Map();
  for (const panel of panels) {
    if (!panel.id.startsWith("@")) continue;
    const parent=railParent(panel.id);
    if (!groups.has(parent)) groups.set(parent,[]);
    groups.get(parent).push(panel);
  }
  for (const o of objects) {
    const expected=groups.get(o.id);
    if (!expected) continue;
    let index=0;
    for (const n of runLengths(o,objects,expected.length)) {
      if (!n) continue;
      yield expected.slice(index,index+n);
      index+=n;
    }
  }
}

export function railJoints(objects,emitted=railObjects(objects)) {
  const actual=new Map(emitted.map(o=>[o.id,o]));
  if (actual.size!==emitted.length) throw Error("Duplicate rail identity");
  const report={runs:0,joints:0,solid:0,maxEndOffsetM:0,maxSeparationM:0,issues:[]};
  for (const run of fittedRuns(objects)) {
    report.runs++;
    let previous;
    for (const ref of run) {
      const panel=actual.get(ref.id);
      if (!panel || panel.solid!==ref.solid) throw Error("Missing panel or changed mask "+ref.id);
      const parts=panel.parts.filter(p=>p.shape==="box" && p.solid!==false);
      if (panel.solid && (parts.length!==1 || ![...panel.size,...parts[0].size].every(v=>Number.isFinite(v) && v>0))) throw Error("Expected one fitted beam "+ref.id);
      const box=panel.solid?corners(panel,parts[0]):null;
      if (previous) {
        const offset=Math.hypot(...difference(end(previous.panel,1),end(panel,-1)));
        if (!Number.isFinite(offset)) throw Error("Invalid panel end "+ref.id);
        const gap=box?separation(previous.box,box):null;
        report.joints++;
        report.maxEndOffsetM=Math.max(report.maxEndOffsetM,offset);
        if (box) {
          report.solid++;
          report.maxSeparationM=Math.max(report.maxSeparationM,gap);
        }
        if (offset>.001 || (gap!==null && gap>.001))
          report.issues.push({before:previous.panel.id,after:panel.id,endOffsetM:offset,separationM:gap});
      }
      previous={panel,box};
    }
  }
  return report;
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const rows=savedLayouts().map(m=>({map:m.map_id,...railJoints(m.authored_layout.objects)}));
  console.log(JSON.stringify(rows,null,2));
  if (!rows.some(r=>r.solid) || rows.some(r=>r.issues.length)) process.exitCode=1;
}
