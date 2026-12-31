import type { Mesh } from "three";

// On the TT27, each side window, the windshield and both rear panes
// have separate inside and outside walls. The sixth glass draw is the roof.
export function bajaGlazing(mesh: Mesh, slot: string) {
  const v = mesh.geometry.getAttribute("position")?.count, i = mesh.geometry.index?.count;
  if (slot === "Glass_Window_HeavilyTinted" && mesh.parent?.name === "cab_09" && v === 136 && i === 540)
    return "roof";
  if (slot === "Glass_Window_LightTinted" && (v === 234 && i === 960 || v === 209 && i === 846))
    return "paired";
  if (slot === "Glass_Window_DarkTinted" && (v === 580 && i === 2448 || v === 142 && i === 576))
    return "paired";
}

// Exported material slots are more reliable than node names. A door mesh
// often includes its trim, paint and window under the very same name.
const glazing = /mm_windows\d*$|^trueno:MAT_Glass_203$|:MI_Glass1$|Window(?:Inside|C)?_Material1$|^m:MAT_Glass_013$|:M_Glass_WindowFront_Low1$|^(Windshield|Other Glasses than Windshield|Dark Engine View Glass|windows|ClearGlass|Sierra_Window|univ-glass|RLA_miata_glass(_int)?|Vitre|Window Glass|Glass_Window_(LightTinted|HeavilyTinted|DarkTinted))$/i;
export function isCabinWindow(id: string, slot: string): boolean {
  switch (id) {
    case "review-cars3-2021-ram-1500-trx": return slot === "Window";
    case "review-silverado-centennial": return slot === "Cabin glass";
    case "review-colorado-z71":
    case "review-f150-raptor-crew":
    case "review-f450-platinum":
    case "review-cars3-ford-f-150-raptor": return slot === "Smoke_Glass";
    case "review-model-3-realistic-graphics":
      return slot === "glass.0" || slot === "glass.1";
    case "review-model-3-standard-source":
      return slot === "AL_MATERIAL_00005" || slot === "AL_MATERIAL_00027";
    case "review-wrx-sti-spec-c": return slot === "mat_4";
    case "review-wrangler-unlimited-rubicon-2013": return slot === "glass";
    case "review-wrangler-rubicon-4xe-2024": return /^(light|Dark)_glass$/.test(slot);
    case "review-wrangler-sport-s-1941-2025": return slot === "Back_Glass";
    case "stage-nissan-gt-r-black-edition": return slot === "windows";
  }
  return id.startsWith("review-") && glazing.test(slot);
}

export function isSolidPanel(slot: string) {
  // "Polycarbonate" contains "carbon", but a clear lamp cover is not bodywork.
  if (/polycarbonate[ ._-]+lamp[ ._-]+cover/i.test(slot)) return false;
  return /paint|body|chassis|bonnet|hood|bumper|fender|carbon|tyre|tire|rubber|wheel|rim|alloy|interior|internal|int_color|seat|engine|calliper|grilleNoAlpha|texturedA_|(?:base|coloured|speculartintg)[_ .-]?material/i.test(slot)
    && !/glass|window|light|lens|grilleAlpha|decal|badge|logo|sticker|livery|stripe|shadow|alphaTest/i.test(slot);
}
