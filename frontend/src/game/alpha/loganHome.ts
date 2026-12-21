import { legacyHomeFrame, originalApproach } from "./loganSite.ts";
import { addPiece, type WorldLayout } from "../../worldBuilder/document/layoutDocument.ts";
import { modelAsset } from "../../worldBuilder/models/modelCatalog.ts";
import { assetUrl } from "../../assets/runtimeAssets.ts";

const piece = "prefab-logan-home-05";

export function homePreview(layout: WorldLayout, selected: string | null) {
  if (layout.map_id !== "binational_practice" || layout.repeat || layout.base !== "replace")
    throw Error("Load the San Diego–Baja neighborhood first.");
  if (!legacyHomeFrame()) throw Error("Logan Heights is a planning marker. Confirm terrain height and driveway access before testing this revision.");
  const homes = layout.objects.filter(o => o.piece === piece);
  if (homes.length) {
    const home = homes.length === 1 ? homes[0] : homes.find(o => o.id === selected);
    if (!home) throw Error("Select the Logan home you want to walk through.");
    return { layout, home };
  }
  // Project the centre bay onto the approach, overlapping the curb by 14 cm.
  const road = layout.objects.find(o => o.id === "bin-barrio-approach-3");
  if (!road?.solid || road.piece !== "excavated-road" || !originalApproach(road.position, road.size, road.yaw) || road.parts[0]?.solid !== true)
    throw Error("The old test road moved or is missing. Review the Logan Heights site before placing a home.");
  const [x,y,z] = road.position;
  const angle = road.yaw * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const preview = addPiece(layout, piece, [
    x + 11.073384*c - 25.7*s, y + 0.5, z - 11.073384*s - 25.7*c,
  ], road.yaw);
  return { layout: preview, home: preview.objects[preview.objects.length - 1] };
}

export async function verifyHomeArt() {
  const lod = modelAsset("logan-home-05")?.lods[0];
  if (!lod) throw Error("Install the private Logan HQ kit on the client and server first.");
  if (!globalThis.crypto?.subtle) throw Error("Use HTTPS or localhost to verify the home model.");
  const response = await fetch(assetUrl(lod.url));
  if (!response.ok) throw Error("Logan home model unavailable. Check the private asset installation and retry.");
  const hash = await crypto.subtle.digest("SHA-256", await response.arrayBuffer());
  if (Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("") !== lod.sha256)
    throw Error("Logan model and collision revisions differ. Restore the matching private kit and retry.");
}
