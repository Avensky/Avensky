// Exported material slots are more reliable than node names. A door mesh
// often includes its trim, paint and window under the very same name.
const glazing = /mm_windows\d*$|^trueno:MAT_Glass_203$|:MI_Glass1$|Window(?:Inside|C)?_Material1$|^m:MAT_Glass_013$|:M_Glass_WindowFront_Low1$|^(Windshield|Other Glasses than Windshield|Dark Engine View Glass|windows|ClearGlass|Sierra_Window|univ-glass|RLA_miata_glass(_int)?|Vitre|Window Glass|Glass_Window_(LightTinted|HeavilyTinted|DarkTinted))$/i;
export function isCabinWindow(id: string, slot: string): boolean {
  switch (id) {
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
  // Never fill cutouts, layered graphics or motion-blur wheel overlays.
  if (/alphaTest|alphaMask|grid|logo|stripe|decal|badge|livery|sticker|shadow|blur|grilleAlpha|marker|lens|glass|reflector|signal|mirror|emiss|light|window|_symbols|transparent/i.test(slot)) return false;
  if (/MAT_Details_(?:MAT|EXT|INT|Disk)|:MI_Cabin|_mm_ext\d*$|(?:^|_)rims?(?:$|[: _])|^rim:|_TNR_Rim/i.test(slot)) return true;
  return /paint|body|chassis|bonnet|hood|bumper|fender|carbon|tyre|tire|rubber|wheel|rim|alloy|interior|internal|int_color|seat|engine|calliper|grilleNoAlpha|texturedA_|(?:base|coloured|speculartintg)[_ .-]?material/i.test(slot)
    && !/logo|stripe/i.test(slot);
}
