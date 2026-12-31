import type { WorldLayout } from "../document/layoutDocument.ts";
import { sameLayout } from "../document/sameLayout.ts";
import { alpineStart, compactAlpineObjects, legacyAlpineCircuit } from "./alpineCircuit.ts";
import { checkLiveDistrict } from "./liveDistrict.ts";

export function hasLegacyAlpineStarts(doc: WorldLayout) {
  return doc.objects.some(o=>o.id==="alpine-junction") && doc.spawns?.length===2
    && doc.spawns.every((pad,i)=>pad.id==="spawn-"+(i?"blue":"red")+"-1"
      && pad.position[0]===(i?2.5:-2.5) && pad.position[1]===0 && pad.position[2]===-209 && pad.yaw===0);
}

export function repairAlpine(doc: WorldLayout, template?: string): WorldLayout {
  const seed=/^alpine-(?:forest|hills|desert)-(\d{1,10})-/.exec(template??"")?.[1]
    ?? /^Alpine Circuit · (\d{1,10})(?: · |$)/.exec(doc.title)?.[1];
  if(!hasLegacyAlpineStarts(doc) || seed===undefined || Number(seed)>0xffffffff)
    throw Error("Open an Alpine Circuit with its original start pads and map seed.");
  const byId=new Map(doc.objects.map(o=>[o.id,o]));
  const color=byId.get("ridge-bank-north")?.color;
  const biome=color==="#597348"?"forest":color==="#789455"?"hills":color==="#b1835b"?"desert":null;
  const custom="This circuit has custom edits. Keep this project or create a separate Alpine Circuit.";
  if(!biome) throw Error(custom);
  const original=legacyAlpineCircuit({seed:Number(seed),biome,
    levels:byId.has("garage-ramp")?2:1,flicker:byId.get("bore-light-0-1")?.piece==="pass-flicker",
    switchbacks:byId.has("switchback-bank-0"),outerRidges:byId.has("outer-west-0"),
    openForest:doc.groups?.find(g=>g.id==="grove")?.objectIds.length===560});
  if(!sameLayout(doc,{...original,title:doc.title})) throw Error(custom);
  const fixed={...doc,spawns:doc.spawns!.map((pad,i)=>({...pad,position:alpineStart(i)}))};
  // Small saved worlds only need the second pad moved. Old dense layouts
  // exceed one socket message at the original generator's full precision.
  try { checkLiveDistrict(fixed); }
  catch {
    fixed.objects=compactAlpineObjects(doc.objects);
    checkLiveDistrict(fixed);
  }
  return fixed;
}
