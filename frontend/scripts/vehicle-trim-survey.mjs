import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Box3, Mesh, Vector3 } from "three";
import { loadVehicleGeometry } from "./load-vehicle-geometry.mjs";
import { inspectMirrorDraws } from "./mirror-audit.mjs";

// Fit measurements only. Never save model, image or buffer contents.
const mm = box => [...box.min.toArray(), ...box.max.toArray()].map(n => Math.round(n * 1000));
const safe = name => name.replace(/[^a-zA-Z0-9._: -]/g, "_").slice(0,96);
const report = (kind, ...data) => console.log("Trim " + kind,JSON.stringify(data));

function islands(mesh, id, label, supra) {
  const {index, attributes:{position}} = mesh.geometry;
  if (!index || position.count > 1000000) return;
  const parent = Int32Array.from({length:position.count},(_,i)=>i);
  function find(k) {
    while(parent[k]!==k) k = parent[k] = parent[parent[k]];
    return k;
  }
  const source = index.array;
  for(let i=0;i<source.length;i+=3) {
    const a=find(source[i]);
    parent[find(source[i+1])]=parent[find(source[i+2])]=a;
  }
  const groups = new Map(), p=new Vector3();
  for(let i=0;i<source.length;i+=3) {
    const key=find(source[i]);
    if(!groups.has(key)) groups.set(key,{box:new Box3(),first:i/3,end:0,count:0});
    const g=groups.get(key);
    g.end=i/3+1;
    g.count++;
    for(let j=i;j<i+3;j++) {
      p.fromBufferAttribute(position,source[j]);
      if(!supra) p.applyMatrix4(mesh.matrixWorld);
      g.box.expandByPoint(p);
    }
  }
  let hits=0;
  for(const {box,first,end,count} of groups.values()) {
    const center=box.getCenter(new Vector3()),size=box.getSize(new Vector3());
    if(supra) {
      if(Math.abs(center.x)>.16 || Math.abs(center.y)<1.98 || size.x>.4 || size.z>.25) continue;
    } else if(Math.abs(center.z)<2.19 || center.y<.50 || center.y>1.14 ||
              size.x>.52 || size.y>.21 || Math.abs(center.x)>.83 || count<2) continue;
    if(hits++>=110) break;
    const v=source[first*3];
    report("island",id,label,first,end,count,mm(box),v,p.fromBufferAttribute(position,v).toArray().map(n=>+n.toFixed(6)));
  }
}

async function measure(root,id,size,sha) {
  if (!/^[a-f0-9]{64}$/.test(sha)) throw Error("Bad receipt");
  const bytes = await readFile(root+"/"+sha);
  if(bytes.length!==size || createHash("sha256").update(bytes).digest("hex")!==sha) throw Error("Asset mismatch");
  const {scene} = await loadVehicleGeometry(bytes);
  scene.updateMatrixWorld(true);
  inspectMirrorDraws(id,scene);
  const camry=id.includes("camry"), supra=id.includes("supra");
  scene.traverse(mesh=>{
    if(!(mesh instanceof Mesh) || Array.isArray(mesh.material)) return;
    const {attributes:{position},index} = mesh.geometry;
    if(!position) return;
    const label=safe(mesh.name), slot=safe(mesh.material.name);
    const box = new Box3(),p=new Vector3();
    for(let i=0;i<position.count;i++) box.expandByPoint(p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld));
    const lamp=/lamp|reflect|glass|shine|lens|indicat|chrome|led|tail|rear|light|emiss|turn|blinker|marker|mat_9|optic|brake/i.test(slot+" "+label);
    const badge=/badge|logo|decal|emblem|chrome|nameplate|paint|coloured|mark|letter/i.test(slot+" "+label);
    const nose=box.min.z < -2.19 || box.max.z > 2.19;
    const shell=camry && (nose || badge || label==="Mesh085_4" || label==="Mesh069_3");
    if(lamp || shell || (supra && badge) || (box.max.z < -1.65 && box.min.y > .45)) {
      const signature=[label,slot,position.count,index?.count??0];
      report("draw",id,signature,mm(box),mm(new Box3().setFromBufferAttribute(position)));
      if((camry && nose && id!=="camry-drive") || (supra && badge && !id.endsWith("silhouette")))
        islands(mesh,id,label,supra);
    }
  });
  report("done",id);
}

const root=process.argv[2];
for(const [id,size,sha] of JSON.parse(await readFile(root+".json","utf8"))) await measure(root,id,size,sha);
