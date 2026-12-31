import { useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type Ref } from "react";
import { GameButton } from "../../components/GameButton";
import { ItemPreviewActions, type ItemActions } from "./WardrobeItemPreview";
import { AppearanceHeading } from "./AppearanceHeading";
import "../welcome/characterCreator.css";
import { CreatorColors } from "../welcome/CreatorColors";
import { BrowPreview, CreatorBrows } from "../welcome/CreatorBrows";
import { CreatorEyes } from "../welcome/CreatorEyes";
import { creatorColorChannels, colorChannelLabels, isMakeupChannel, makeupChannels, type ColorChannel } from "../welcome/creatorColorChannels";
import { useRookDorian } from "./rookVisualState";
import { CreatorHairstyles } from "../welcome/CreatorHairstyles";
import { CreatorOption } from "../welcome/CreatorOption";
import { BodyFeaturePreview } from "./BodyFeaturePreview";
import { EyeAppearancePreview } from "./EyeAppearancePreview";
import { EYE_COLORS, EYE_TYPES, resolveEyeAppearance } from "./eyeAppearance";
import { CHARACTER_APPEARANCE_OPTIONS as options, characterAppearance, characterLook, characterMakeupOptions, characterMakeupValue, availableHairStyles, installedHairStyles, hairstylePreviewLabel,
  type CharacterAppearance, type CharacterChoice } from "./characterCatalog";
import { focusWardrobeFeature } from "./characterPreviewStore";
import type { WardrobeNavigation } from "./DressingRoom";
import { appearanceHairPalette, DEFAULT_HAIR_PALETTE } from "./fittedWardrobe/hairColors";
import { DEFAULT_HAIR_GROOM, HAIR_PIECES, type HairPiece } from "./fittedWardrobe/hairGroom";
import "./wardrobeBody.css";

const sections = {
  hairstyle: "Hairstyle", hair: "Hair color", browStyle: "Eyebrows", brows: "Eyebrow color", eyes: "Eyes",
  tattoo: "Tattoos", skin: "Skin tone", makeup: "Makeup",
};
type BodySection = keyof typeof sections;
const selectedOption = '[data-creator-option][aria-pressed="true"]';

type AppliedValue = { label?: string; color?: string };
function BodyTile({ feature, channel, title, tint, option, applied, note, characterId, preview, ...button }: {
  feature: Exclude<BodySection, "browStyle">; channel?: string; title: string; tint?: string; option?: string; note?: string;
  applied?: AppliedValue; characterId?: string; preview?: ReactNode;
} & Omit<ComponentProps<typeof GameButton>, "children">) {
  return <GameButton {...button} variant="custom" className="wardrobe-body-category chamfered-frame" aria-label={title} aria-description={note ?? applied?.label}>
    <span className="wardrobe-body-picture">{preview ?? <BodyFeaturePreview feature={feature} channel={channel} tint={tint} option={option} characterId={characterId} />}</span>
    <span className="wardrobe-body-tile-label">{title}{applied?.color && <i aria-hidden="true" style={{ backgroundColor: applied.color }} />}</span>
    {note && <small className="wardrobe-body-note">{note}</small>}
  </GameButton>;
}

export function WardrobeBody({ onRootBack, choice, baseChoice, onChange, disabled, tattoosAvailable, navigation, onPreviewHair, pendingHair, itemActions }: {
  choice: CharacterChoice; baseChoice: CharacterChoice; onChange: (change: Partial<CharacterAppearance>) => void;
  onPreviewHair: (next: CharacterChoice) => void; pendingHair: boolean; itemActions: ItemActions;
  onRootBack?: () => void; disabled: boolean; tattoosAvailable: boolean; navigation?: Ref<WardrobeNavigation>;
}) {
  const [section, setSection] = useState<BodySection | null>(null);
  const [hairDetail, setHairDetail] = useState<string>();
  const [channel, setChannel] = useState<ColorChannel | null>(null);
  const [groomLayer, setGroomLayer] = useState<"sections" | HairPiece | null>(null);
  const piece = groomLayer && groomLayer !== "sections" ? groomLayer : null;
  const panel = useRef<HTMLElement>(null);
  const focusTarget = useRef<string>(null);
  const appearance = characterAppearance(choice);
  const dorian = useRookDorian(choice.id);
  const groom = appearance.hair_groom ?? DEFAULT_HAIR_GROOM;
  const look = characterLook(choice);
  const style = installedHairStyles(choice.id).find(item => item.id === appearance.hair);
  const colorStep = section && section !== "hairstyle" && section !== "tattoo" && section !== "eyes" && section !== "browStyle" ? section : null;
  const channels = colorStep ? creatorColorChannels(colorStep, appearance.hair, choice.id) : [];
  const field = channels.length === 1 ? channels[0] : channel;
  const chooseChannel = channels.length > 1 && !field;
  const sectionTitle = section ? sections[section] : "Body";
  const pieceTitle = piece && HAIR_PIECES.find(([id]) => id === piece)![1];
  const title = hairDetail ? availableHairStyles(choice.id).find(style => style.id === hairDetail)?.label : channel ? colorChannelLabels[channel] : pieceTitle || (groomLayer ? "Hair sections" : sectionTitle);
  const parentTitle = hairDetail ? sections.hairstyle : channel ? pieceTitle || sectionTitle : piece ? "Hair sections" : groomLayer ? "Hair color" : "Body";

  function openSection(id: BodySection) {
    focusTarget.current = id === "hair" || id === "makeup" ? "[data-creator-channel]" : selectedOption;
    setSection(id);
  }
  function back() {
    if (hairDetail) {
      focusTarget.current = `[data-creator-option="${hairDetail}"]`;
      setHairDetail(undefined);
    } else if (channel) {
      focusTarget.current = '[data-creator-channel="' + channel + '"]';
      setChannel(null);
    } else if (piece) {
      focusTarget.current = '[data-hair-piece="' + piece + '"]';
      setGroomLayer("sections");
    } else if (groomLayer) {
      focusTarget.current = "[data-body-groom]";
      setGroomLayer(null);
    } else if (section) {
      if (section === "hairstyle") itemActions.onDiscard();
      focusTarget.current = '[data-body-section="' + section + '"]';
      setSection(null);
    } else return false;
    return true;
  }

  useImperativeHandle(navigation, () => ({ back }));
  if (dorian && section === "tattoo") setSection(null);
  useLayoutEffect(() => { focusWardrobeFeature(section === "browStyle" ? "brows" : section); }, [section]);
  useLayoutEffect(() => () => focusWardrobeFeature(null), []);
  useLayoutEffect(() => {
    const target = focusTarget.current;
    if (!target) return;
    focusTarget.current = null;
    const element = panel.current?.querySelector<HTMLElement>(target) ?? panel.current?.querySelector<HTMLElement>("[data-creator-option]");
    element?.focus({ preventScroll: true });
  }, [section, groomLayer, channel, hairDetail, pendingHair]);

  function clearPiece() {
    if (!piece) return;
    const pieces = { ...groom.pieces };
    delete pieces[piece];
    onChange({ hair_groom: { ...groom, pieces } });
  }
  function pickColor(next: CharacterChoice, change: Partial<CharacterAppearance>) {
    if (!piece) return onChange(change);
    if (change.hair_color === "original" && !change.hair_palette) return clearPiece();
    const dye = next.appearance?.hair_palette;
    if (!dye) return;
    onChange({ hair_groom: { ...groom, pieces: { ...groom.pieces, [piece]: dye } } });
  }
  const hairBase = look?.hair ?? DEFAULT_HAIR_PALETTE.base;
  const eyes = resolveEyeAppearance(appearance);
  const shownDye = (piece ? groom.pieces[piece] : undefined) ?? appearanceHairPalette(appearance);
  const lipstick = characterMakeupValue(choice.id, appearance.makeup);
  const applied: Record<BodySection, AppliedValue> = {
    tattoo: { label: options.tattoo.find(item => item.id === (appearance.tattoo ?? "none"))?.label },
    hairstyle: { label: hairstylePreviewLabel(choice.id, appearance.hair) },
    hair: { color: hairBase, label: appearance.hair_palette ? "Custom" : options.hair_color.find(item => item.id === appearance.hair_color)?.label },
    eyes: { color: look?.iris, label: [EYE_TYPES.find(item => item.id === eyes.type)?.label,
      EYE_COLORS.find(item => item.id === eyes.color)?.label].filter(Boolean).join(" · ") },
    skin: { color: look?.skin, label: options.skin.find(item => item.id === appearance.skin)?.label },
    browStyle: { label: options.brow_style.find(item => item.id === (appearance.brow_style ?? "original"))?.label },
    brows: { color: look?.brow ?? hairBase, label: options.brow_color.find(item => item.id === (appearance.brow_color ?? "original"))?.label },
    makeup: { label: makeupChannels.flatMap(key => {
      const value = key === "makeup" ? lipstick : appearance[key];
      if (!value || value === "none" || (key === "makeup" && value === "rose")) return [];
      const items = key === "makeup" ? characterMakeupOptions(choice.id, value) : options[key];
      return items.filter(item => item.id === value).map(item => colorChannelLabels[key] + " " + item.label);
    }).join(", ") || "No makeup" },
  };
  const channelTint: Partial<Record<ColorChannel, string>> = {
    base: shownDye?.base ?? hairBase, roots: shownDye?.roots ?? hairBase, highlights: shownDye?.highlights ?? hairBase,
    tips: shownDye?.tips ?? hairBase, makeup: look?.lipstick, eyeshadow: look?.eyeshadow, blush: look?.blush,
  };
  const colorChoice = piece ? { ...choice, appearance: { ...appearance,
    hair_palette: shownDye ?? { ...DEFAULT_HAIR_PALETTE,
      base: hairBase, roots: hairBase, highlights: hairBase, tips: hairBase },
  } } : choice;
  return <section data-wardrobe-focus-group="content" ref={panel} className="character-controls character-body-style" aria-label="Body customization">
    <AppearanceHeading title={title ?? sectionTitle} section={section ? "body" : "root"} parent={section ? parentTitle : "Garage"} onBack={section ? back : onRootBack} busy={disabled} />
    {!section ? <div className="wardrobe-body-list">
      <div className="wardrobe-body-grid" data-controller-row data-controller-columns="auto" role="group" aria-label="Body features">
        {(Object.keys(sections) as BodySection[]).filter(id => !dorian || id !== "tattoo").map(id => <BodyTile key={id} feature={id === "browStyle" ? "brows" : id} title={sections[id]} applied={applied[id]} characterId={choice.id}
          channel={!dorian && id === "eyes" ? "eye_color" : undefined} tint={id === "eyes" ? look?.iris : dorian ? applied[id].color : undefined}
          option={id === "eyes" ? appearance.eye_color ?? "original" : undefined}
          preview={id === "browStyle" ? <BrowPreview styleId={appearance.brow_style} />
            : !dorian && id === "eyes" ? <EyeAppearancePreview appearance={appearance} characterId={choice.id} /> : undefined}
          note={id === "tattoo" && !tattoosAvailable ? "Server update required" : undefined}
          data-body-section={id} disabled={disabled || (id === "tattoo" && !tattoosAvailable)} onPress={() => openSection(id)} />)}
      </div>
    </div> : groomLayer === "sections" ? <div className="wardrobe-body-list">
      <div className="wardrobe-body-grid" data-controller-row data-controller-columns="auto" role="group" aria-label="Hair sections">
        {HAIR_PIECES.filter(([id]) => style?.id !== "Flora_01" || ["crown", "bangs", "left-side", "right-side", "nape"].includes(id)).map(([id, label]) => <GameButton key={id} variant="menu" data-hair-piece={id}
          disabled={disabled} onPress={() => {
            focusTarget.current = "[data-creator-channel]"; setGroomLayer(id);
          }}>{style?.id === "Flora_01" && id === "crown" ? "Crown braid" : style?.id === "Flora_01" && id === "nape" ? "Back waves" : label}</GameButton>)}
      </div>
      <GameButton variant="menu" data-controller-row
        disabled={disabled || (!appearance.hair_palette && appearance.hair_color === "original" && !Object.keys(groom.pieces).length)}
        onPress={() => onChange({ hair_color: "original", hair_palette: undefined,
          hair_groom: appearance.hair_groom && { ...groom, pieces: {} } })}>Reset hair colors</GameButton>
      {style?.id === "Mia_01" && (["volume", "thickness"] as const).map(key => <div key={key} className="wardrobe-groom-amount" data-controller-row>
        <span>{key === "volume" ? "Crown volume" : "Crown strand width"}</span>
        {([-1, 1] as const).map(direction => {
          const next = Math.max(key === "volume" ? 0 : -1, Math.min(1, Math.round((groom[key] + direction * .05) * 100) / 100));
          return <div key={direction}>{direction === 1 && <output>{Math.round(groom[key] * 100)}%</output>}
            <GameButton variant="menu" aria-label={(direction === 1 ? "Increase " : "Decrease ") + (key === "volume" ? "crown volume" : "crown strand width")}
              disabled={disabled || next === groom[key]} onPress={() => onChange({ hair_groom: { ...groom, [key]: next } })}>
              {direction === 1 ? "+" : "−"}
            </GameButton></div>;
        })}
      </div>)}
    </div> : chooseChannel && colorStep ? <div className="wardrobe-body-list">
      <div className="wardrobe-body-grid" data-controller-row data-controller-columns="auto" role="group" aria-label={title + " channels"}>
        {channels.map(key => <BodyTile key={key} feature={colorStep} channel={key} title={colorChannelLabels[key]} characterId={choice.id}
          tint={channelTint[key]} option={key === "makeup" ? lipstick : isMakeupChannel(key) ? appearance[key] ?? "none" : undefined}
          data-creator-channel={key} disabled={disabled} onPress={() => {
            focusTarget.current = selectedOption; setChannel(key);
          }} />)}
      </div>
      {section === "hair" && style?.editableGroom && (piece
        ? <GameButton variant="menu" data-controller-row disabled={disabled || !groom.pieces[piece]} onPress={clearPiece}>Use overall hair color</GameButton>
        : <GameButton variant="menu" data-controller-row data-body-groom disabled={disabled} onPress={() => {
          focusTarget.current = "[data-hair-piece]"; setGroomLayer("sections");
        }}>Hair sections</GameButton>)}
    </div> : <div className="creator-panel wardrobe-body-options" key={piece ?? section}>
      {section === "hairstyle" && <CreatorHairstyles scope="catalog" choice={choice} baseChoice={baseChoice} onChoice={onPreviewHair} busy={disabled}
        detailId={hairDetail} onInspect={id => {
          focusTarget.current = "[data-body-title]";
          setHairDetail(id);
        }} />}
      {section === "eyes" && <CreatorEyes choice={choice} busy={disabled} wardrobe onChoice={(_next, change) => onChange(change)} />}
      {section === "browStyle" && <CreatorBrows appearance={appearance} busy={disabled} onChange={onChange} />}
      {section === "tattoo" && <div className="creator-options wardrobe-body-grid wardrobe-tattoo-options" data-controller-row data-controller-columns="auto">
        {options.tattoo.map(option => <CreatorOption key={option.id} id={option.id} label={option.label}
          selected={option.id === (appearance.tattoo ?? "none")} busy={disabled || !tattoosAvailable}
          onPick={() => onChange({ tattoo: option.id })}>
          <span className="wardrobe-body-picture"><BodyFeaturePreview feature="tattoo" option={option.id}/></span>
          <span className="wardrobe-body-tile-label">{option.label}</span>
        </CreatorOption>)}
      </div>}
      {colorStep && field && <CreatorColors step={colorStep} choice={colorChoice} onChoice={pickColor} busy={disabled}
        wardrobeField={{ channel: field }} />}
    </div>}
    {section === "hairstyle" && (hairDetail || pendingHair) && <ItemPreviewActions
      label={itemActions.label ?? "Save style"} hint={itemActions.hint}
      onEquip={(!hairDetail || hairDetail === appearance.hair) && itemActions.onEquip ? () => {
        itemActions.onEquip?.();
        if (hairDetail) back();
        else focusTarget.current = selectedOption;
      } : undefined}
      onDiscard={() => {
        itemActions.onDiscard();
        if (hairDetail) back();
        else if (pendingHair) focusTarget.current = selectedOption;
      }} />}
  </section>;
}
