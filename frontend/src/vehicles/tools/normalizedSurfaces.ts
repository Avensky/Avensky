// Exported material slots are more reliable than node names. A door mesh
// often includes its trim, paint and window under the very same name.
const glazing = /mm_windows\d*$|^trueno:MAT_Glass_203$|:MI_Glass1$|Window(?:Inside|C)?_Material1$|^m:MAT_Glass_013$|:M_Glass_WindowFront_Low1$|^(Windshield|Other Glasses than Windshield|Dark Engine View Glass|windows|ClearGlass|Sierra_Window|univ-glass|RLA_miata_glass(_int)?|Vitre|Window Glass|Glass_Window_(LightTinted|HeavilyTinted|DarkTinted))$/i;
export function cabinOpacity(id: string, slot: string): number | undefined {
  switch (id) {
    case "review-model-3-realistic-graphics":
      return slot === "glass.0" ? .48 : slot === "glass.1" ? .65 : undefined;
    case "review-model-3-standard-source":
      return slot === "AL_MATERIAL_00005" ? .32 : slot === "AL_MATERIAL_00027" ? .55 : undefined;
    case "review-wrx-sti-spec-c": return slot === "mat_4" ? .29 : undefined;
    case "review-wrangler-unlimited-rubicon-2013": return slot === "glass" ? .3 : undefined;
    case "review-wrangler-rubicon-4xe-2024": return /^(light|Dark)_glass$/.test(slot) ? .32 : undefined;
    case "review-wrangler-sport-s-1941-2025": return slot === "Back_Glass" ? .32 : undefined;
    case "stage-nissan-gt-r-black-edition": return slot === "windows" ? .33 : undefined;
  }
  if (id.startsWith("review-") && glazing.test(slot)) return /heavy|heavily|dark/i.test(slot) ? .46 : .28;
  return undefined;
}

export function isSolidPanel(slot: string) {
  return /paint|body|chassis|bonnet|hood|bumper|fender|carbon|tyre|tire|rubber|wheel|rim|alloy|interior|internal|int_color|seat|engine|calliper|grilleNoAlpha|texturedA_|(?:base|coloured|speculartintg)[_ .-]?material/i.test(slot)
    && !/glass|window|light|lens|grilleAlpha|decal|badge|logo|sticker|livery|stripe|shadow|alphaTest/i.test(slot);
}
