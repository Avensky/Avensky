import { mastHardware } from "../roads/signalMast.ts";
import type { SignalPart } from "../roads/downtownFixtures.ts";
import { partTransform, type LayoutObject, type V3 } from "../document/layoutDocument.ts";
import { fixtureDamage, fixtureFeed } from "../generation/fixturePieces.ts";
import type { HighwayLamp } from "../generation/highwayLamps.ts";
import { streetProp } from "../props/streetPropCatalog.ts";

function lens(item: SignalPart) {
  if(item.piece==="downtown-signal-post"){
    const mast=mastHardware(item);
    if(mast){
      const [w,h,d]=item.size;
      return {...partTransform(item,{shape:"box",position:[mast.lampReach/w-.443,mast.lampHeight/h,0],
        size:[.48/w,.034/h,.22/d]}),color:"#ffedc8"};
    }
    const x=.37+(item.lampExtension??0)/item.size[0];
    return {...partTransform(item,{shape:"box",position:[x,.974,0],size:[.18,.005,.56]}),color:"#ffe6ab"};
  }
  if (item.piece === "highway-lamp" && "lensOffset" in item) {
    const [x,y,z] = (item as HighwayLamp).lensOffset;
    const [sx,sy,sz] = item.size, a = item.yaw * Math.PI / 180;
    const c = Math.cos(a), s = Math.sin(a);
    return {
      position: [item.position[0]+c*x+s*z, item.position[1]+y, item.position[2]+c*z-s*x] as V3,
      size: [.28*sx/.24, .042*sy/9.6, .58*sz/.24] as V3, yaw: a+Math.atan2(x,z), color: "#ffe6ab",
    };
  }
  if (item.piece === "harbor-lamp") {
    const prop = streetProp(item.piece)!;
    return { ...partTransform(item, { shape: "box", position: prop.tip as V3,
      size: [.36,.065,.58].map((n,i)=>n/prop.size[i]) as V3 }), color: "#ffe6ab" };
  }
  const part = item.parts.at(-1);
  if (!part || !["lamp","pass-marker","pass-light","pass-flicker"].includes(item.piece)) return;
  return { ...partTransform(item, part), color: part.color ?? item.color };
}

// Units in the same circuit dip together. Independent circuits use different phases.
function phase(id: string) {
  let h = 0;
  for (let i=0; i<id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296 * 37;
}

export function fixturePlan(objects: LayoutObject[], prefix = "", exclude: string | null = null) {
  const posts = new Map(objects.filter(o=>o.piece==="pass-marker").map(o=>[o.id,o]));
  return objects.flatMap(item=>{
    if (item.id === exclude) return [];
    const face = lens(item);
    if (!face) return [];
    const strip = item.piece === "pass-light" || item.piece === "pass-flicker";
    const source = (strip && posts.get(fixtureFeed(item.id) ?? "")) || item;
    const maxHp = source.destruction?.hp ?? fixtureDamage(source.piece)?.hp ?? 1;
    return [{ ...face, id: item.id, source: source.id, key: prefix+source.id,
      outdoor: ["downtown-signal-post", "harbor-lamp", "highway-lamp", "lamp"].includes(item.piece),
      maxHp, phase: phase(prefix+source.id), flicker: item.piece === "pass-flicker" }];
  });
}
export type FixtureFace = ReturnType<typeof fixturePlan>[number];
export function brightness(face: FixtureFace, hp: number, seconds: number, reduced: boolean) {
  if (hp <= 0) return .012; // Leave a dark physical housing on an unpowered strip.
  const damage = Math.max(0, 1 - hp / face.maxHp);
  const base = 1 - .55*damage;
  if (reduced || (!face.flicker && !damage)) return base;
  const t = seconds + face.phase;
  const dip = Math.pow(Math.max(0, Math.sin(t*1.23)+.16*Math.sin(t*3.1))/1.16, 8);
  return base * (1 - (.32+.36*damage)*dip);
}
