import { isCatalogTile, observeRosterTile, portraitMenuAllowsWork, schedulePortraitWork, type WelcomePreview } from "./portraitScheduling";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { useUIStore } from "../../store/menus/uiStore";
import { bakeCharacterPortrait, peekCharacterPortrait, subscribeCharacterPortrait } from "./bakeCharacterPortrait";
import { hairPortraitFitRevision } from "./catalogHairImage";
import { getWardrobeGarment, wardrobeGarmentModelUrl } from "./wardrobeGarments";
import { villagerModelUrl } from "./villagerModel";
import { characterLook, type CharacterChoice, type CharacterLook } from "./characterCatalog";
import "./characters.css";

function portraitKey(look: CharacterLook, url: string, outfitUrl?: string) {
  const { hair, hair_color, skin, headwear, color, eye_shape, eye_type, eye_color, eye_effect, brow_style, brow_color, brow_adjustments, glasses, accent, tattoo, makeup, eyeshadow, eyeliner, blush, hair_palette, item_colors } = look.appearance;
  const colors = Object.entries(item_colors ?? {}).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, values]) => [key, Object.entries(values).sort(([a], [b]) => a.localeCompare(b))]);
  const { wardrobe, corset, overEase, garments, removedClothing, bra } = look;
  const fitRevision = hairPortraitFitRevision(hair);
  return JSON.stringify([look.character.id, look.outfit.id, url, outfitUrl ?? null, look.rookWardrobe, hair, hair_color, skin, headwear,
    color, eye_shape, eye_type, eye_color, eye_effect, brow_style, brow_color, brow_adjustments, glasses, accent, tattoo, makeup, eyeshadow, eyeliner, blush, look.appearance.face_shape, hair_palette, look.appearance.hair_groom, colors, wardrobe, corset, overEase, garments, removedClothing, bra, look.requiresBonnet,
      look.appearance.hair_groom?.bangs, look.appearance.hair_groom?.crown_braid,
    ...(fitRevision ? [fitRevision] : [])]);
}

/** Render the saved look from its authored model while the menus are idle. */
type PortraitProps = {
  choice: CharacterChoice | null | undefined;
  label?: string;
  welcomePreview?: WelcomePreview;
  hairstylePreview?: boolean;
};

export function CharacterPortrait({ choice, label, welcomePreview, cacheOnly, hairstylePreview }: PortraitProps & { cacheOnly?: boolean }) {
  const look = useMemo(() => characterLook(choice), [choice]);
  const canBake = typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";
  const url = canBake && look ? villagerModelUrl(look, "portrait") : null;
  const canRefresh = useUIStore(state => !cacheOnly && portraitMenuAllowsWork(state, welcomePreview));
  const dress = !hairstylePreview && look?.garments?.dress ? getWardrobeGarment(look.garments.dress) : undefined;
  const dressUrl = dress?.outfit ? wardrobeGarmentModelUrl(dress, "portrait") : undefined;
  const fitRevision = look && hairPortraitFitRevision(look.appearance.hair);
  const key = !look || !url ? "" : hairstylePreview
    ? JSON.stringify(["porcelain-chestnut-v1", look.character.id, url, look.appearance.hair, look.requiresBonnet,
      look.appearance.hair_groom?.bangs, look.appearance.hair_groom?.crown_braid,
      ...(fitRevision ? [fitRevision] : [])])
    : portraitKey(look, url, dressUrl);
  const subscribe = useCallback((listener: () => void) =>
    key ? subscribeCharacterPortrait(key, listener) : () => {}, [key]);
  const cached = useSyncExternalStore(subscribe, () => key ? peekCharacterPortrait(key) : null, () => null);
  const [failedKey, setFailedKey] = useState<string>();
  const needsBake = canRefresh && Boolean(key) && !cached && failedKey !== key;
  const startBake = useEffectEvent(() => {
    const job = new AbortController();
    if (look && url) void bakeCharacterPortrait(key, {
      look, modelUrl: url, dress: dress && dressUrl ? { item: dress, url: dressUrl } : undefined, hairstylePreview,
    }, job.signal).catch(() => { if (!job.signal.aborted) setFailedKey(key); });
    return () => job.abort();
  });
  useEffect(() => {
    if (needsBake) return schedulePortraitWork(() => startBake(), welcomePreview);
  }, [needsBake, key, welcomePreview]);
  if (cached && failedKey !== key) {
    return <img className="character-portrait character-portrait--model" src={cached} alt={label ?? ""}
      decoding="async" onError={() => setFailedKey(key)} />;
  }
  return needsBake && !isCatalogTile(welcomePreview)
    ? <span className="character-portrait character-portrait--loading" aria-hidden="true" />
    : null;
}

export function ProfilePortrait(props: PortraitProps) {
  const frame = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const watch = isCatalogTile(props.welcomePreview) && typeof IntersectionObserver !== "undefined";
  useEffect(() => {
    if (watch && frame.current) return observeRosterTile(frame.current, setVisible);
  }, [watch]);
  return <span className="profile-portrait-frame" aria-hidden="true" ref={frame}>
    <MenuIcon name="profile" />
    <CharacterPortrait {...props} cacheOnly={watch && !visible} />
  </span>;
}
