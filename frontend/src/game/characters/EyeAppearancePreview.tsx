import { ROOK_ID, VILLAGER_ID, type CharacterAppearance } from "./characterCatalog";
import { AuthoredEyePreview } from "./AuthoredEyePreview";
import { NativeEyePreview } from "./NativeEyePreview";
import { BodyFeaturePreview } from "./BodyFeaturePreview";
import { eyePigmentColor, resolveEyeAppearance } from "./eyeAppearance";

/** The exact same type/color interpretation used by the live actor and saves. */
export function EyeAppearancePreview({ appearance, characterId, wardrobe = true }: {
  appearance: Pick<CharacterAppearance, "eye_type" | "eye_color">; characterId: string; wardrobe?: boolean;
}) {
  const eyes = resolveEyeAppearance(appearance);
  const color = eyePigmentColor(appearance, characterId !== ROOK_ID);
  if (eyes.type === "vesper-native") return <BodyFeaturePreview feature="eyes" channel="eye_color" option={eyes.color} tint={color} characterId={VILLAGER_ID} />;
  if (eyes.type === "rook-native") return <NativeEyePreview id={eyes.color} color={color} wardrobe={wardrobe} borrowed={characterId !== ROOK_ID}
    fallback={<BodyFeaturePreview feature="eyes" characterId={ROOK_ID} />} />;
  if (eyes.type !== "original") return <AuthoredEyePreview id={eyes.type} color={eyes.color === "original" ? undefined : color} wardrobe={wardrobe} />;
  if (characterId === ROOK_ID) return <NativeEyePreview id={eyes.color} color={color} wardrobe={wardrobe} />;
  return <BodyFeaturePreview feature="eyes" channel="eye_color" option={eyes.color} tint={color} characterId={characterId} />;
}
