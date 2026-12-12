import type { ModelAsset } from "./modelCatalog.ts";
import type { ModelRole } from "./modelRoles.ts";
import type { LayoutObject } from "../document/layoutDocument.ts";

export const isLandingStageAsset = (id: string) => id.startsWith("lsp-");

/** Use the measured, possibly offset hull envelope, not the module's pivot. */
export function landingStageDistance(asset:ModelAsset,item:LayoutObject,point:{x:number;y:number;z:number}) {
  const dx=point.x-item.position[0],dz=point.z-item.position[2],a=item.yaw*Math.PI/180;
  const c=Math.cos(a),s=Math.sin(a),local=[dx*c-dz*s,point.y-item.position[1],dx*s+dz*c];
  return Math.hypot(...local.map((value,i)=>{
    const scale=item.size[i]/asset.size[i];
    return Math.max(0,asset.bounds.min[i]*scale-value,value-asset.bounds.max[i]*scale);
  }));
}

/** Camera detail never changes the placement's authoritative collision masks. */
export function landingStageLod(asset: ModelAsset, distance: number, detail: "low" | "auto" | "high", previous?: number) {
  const levels = asset.lods.map(lod => lod.lod).sort((a,b) => a-b);
  const last = levels.at(-1)!;
  if (detail === "low") return last;
  const scale = detail === "high" ? 1.5 : 1;
  const near = 45 * scale, far = 135 * scale;
  // Retain a band across its outer boundary to prevent repeated loads at a seam.
  const requested = distance < near * (previous === 0 ? 1.15 : 1) ? 0
    : distance < far * (previous === 1 ? 1.15 : 1) ? 1 : 2;
  return levels.find(level => level >= requested) ?? last;
}

/** Source mesh/material membership, shared by every authored visual LOD. */
export function landingStageRole(node: string, material: string): ModelRole {
  if (node.startsWith("Marina_Floor_")) return "floor";
  if (node.startsWith("Marina_Walls_")) return "walls";
  if (/LSP_Roof_Zinc/.test(material)) return "roof";
  if (/LSP_(Deck_Wood|Paving|Chequer_Plate|Pontoon_Steel|Pontoon_Antifoul)/.test(material) &&
      !/Guide_Pile/.test(node)) return "floor";
  if (/Deck/.test(node) && /LSP_Bolt/.test(material)) return "floor-detail";
  if (/LSP_(Paper|Ticket|Lamp_Glass|Lamp_Mantle)/.test(material)) return "details";
  // Rails, benches, lamps, timber frames and building walls remain visible with
  // the same wall mask that controls their measured collision.
  return "walls";
}
