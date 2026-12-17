import { useState, type ReactNode } from "react";
import { ColorSwatch, ColorSwatchButton } from "../../components/menus/ColorSwatch";
import { CHARACTER_APPEARANCE_OPTIONS, OUTFIT_THEMES, characterLook, type CharacterChoice } from "./characterCatalog";
import { clothingColors, clothingPieceLabel, isUnderwearPiece, underwearColors, withClothingColors, type ClothingPiece, type PieceColors } from "./clothingPieces";
import { getCorsetDyeProfile, resolveCorsetDye, type CorsetDyeGroup } from "./corsetDye";
import { HOODED_GOWN_DYES, hoodedGownColors } from "./hoodedGown";
import { HOODED_GOWN } from "./wardrobeDressFit";
import { ORIGINAL_DRESS_BELT_COLORS } from "./dressMaterials";
import { ROOK_STARTER_PIECES, rookStarterColor, type RookStarterPiece } from "./rookDorian";
import { rookDorianEnabled, useRookDorian } from "./rookVisualState";
import { getWardrobeGarment } from "./wardrobeGarments";
import { rookLayersFor, withRookDye, type RookLayerPiece } from "./rookWardrobe";
import "./clothingColorToolbar.css";

const colorPresets = CHARACTER_APPEARANCE_OPTIONS.color.map(({ id, label, color }) => ({ label: id === "original" ? "White" : label, color }));
const presetClass = "menu-control menu-panel-frame dressing-color-preset";
type DyeRow = Pick<CorsetDyeGroup, "key" | "label" | "theme"> & { value: string };

function PaletteRow({ label, group, children }: { label: string; group: string; children: ReactNode }) {
  return <div className="dressing-color-bar" role="group" aria-label={group}>
    <span>{label}</span>
    <div className="dressing-color-chips" data-controller-row data-controller-columns="auto">{children}</div>
  </div>;
}

function ColorRow({ label, value, onChange, onReset }: {
  label: string; value: string; onChange: (color: string) => void; onReset?: () => void;
}) {
  const customLabel = `Custom ${label.toLowerCase()} color`;
  const selected = colorPresets.find(preset => preset.color.toLowerCase() === value.toLowerCase());
  const selectedLabel = selected?.label ?? value.toUpperCase();
  return <PaletteRow label={selectedLabel} group={`${label} color`}>
    {colorPresets.map(preset => <ColorSwatchButton key={preset.color} color={preset.color} className={presetClass}
      label={`${label} color: ${preset.label}`} title={preset.label} pressed={selected?.color === preset.color}
      onClick={() => onChange(preset.color)} />)}
    <input type="color" aria-label={customLabel} title={customLabel} value={value}
      onChange={event => onChange(event.currentTarget.value)} />
    {onReset && <button type="button" className="menu-control menu-panel-frame dressing-color-finish"
      aria-label={`Reset ${label.toLowerCase()} color`} onClick={onReset}>Original</button>}
  </PaletteRow>;
}

type OutfitTheme = typeof OUTFIT_THEMES[number];
function themeColors(theme: OutfitTheme, reverse: boolean) {
  return reverse ? { color: theme.accent, accent: theme.color } : theme;
}

type ColorSubject = { choice: CharacterChoice; piece: ClothingPiece };

function clothingPalette({ choice, piece }: ColorSubject) {
  const look = characterLook(choice)!;
  const originalOutfit = getWardrobeGarment(look.garments?.dress);
  const nativeOutfit = originalOutfit?.nativeRig === "rook-dorian-v1";
  const original = nativeOutfit && !!originalOutfit.pieces?.includes(piece);
  const starter = rookDorianEnabled(choice.id) && !nativeOutfit && ROOK_STARTER_PIECES.includes(piece as RookStarterPiece);
  const gown = piece === "dress" && look.garments?.dress === HOODED_GOWN;
  const dress = look.garments?.dress;
  const originalBeltColor = piece === "dress" && dress ? ORIGINAL_DRESS_BELT_COLORS.get(dress) : undefined;
  const beltColor = originalBeltColor ? look.appearance.item_colors?.[`${dress}:belt`]?.color : undefined;
  const gownDyes = gown ? hoodedGownColors(look) : undefined;
  const colors = clothingColors(look, piece);
  const fittedDye = Object.values(look.garments ?? {}).map(getWardrobeGarment).find(item => item?.piece === piece)?.dye;
  const underwear = !fittedDye && isUnderwearPiece(piece) ? underwearColors(look, piece) : undefined;
  const profile = piece === "corset" ? getCorsetDyeProfile(look) : undefined;
  const outfitFabric = look.appearance.color === "original" ? undefined : look.fabric;
  const rows: DyeRow[] = fittedDye ? [
    { key: "color", label: "Fabric", value: colors?.color ?? outfitFabric ?? fittedDye.color, theme: "color" },
    ...(fittedDye.accent ? [{ key: "accent", label: "Binding", value: colors?.accent ?? look.appearance.accent ?? fittedDye.accent, theme: "accent" } as const] : []),
  ] : starter ? [{ key: "color", label: "Main", value: rookStarterColor(look, piece as RookStarterPiece), theme: "color" }]
    : original ? [{ key: "color", label: "Tint", value: colors?.color ?? "#ffffff", theme: "color" }]
    : profile?.groups.map(group => ({
    ...group, value: resolveCorsetDye(group, colors, outfitFabric, look.appearance.accent) ?? group.original,
  })) ?? (gown ? HOODED_GOWN_DYES.map(group => ({
    ...group, value: gownDyes?.[group.key] ?? (group.key === "color" ? outfitFabric
      : group.key === "accent" ? look.appearance.accent : undefined) ?? group.original,
  })) : [
    { key: "color", label: "Main", value: underwear?.color ?? colors?.color ?? look.fabric, theme: "color" },
    { key: "accent", label: "Accent", value: underwear?.accent ?? colors?.accent ?? colors?.color ?? look.trim, theme: "accent" },
  ]);
  const fabric = rows[0].value;
  const trim = rows.find(row => row.theme === "accent")?.value ?? fabric;
  return { rows, fabric, trim, colors, fittedDye, profile, gown, gownDyes, underwear, dress, beltColor, originalBeltColor, starter, original };
}

export function ClothingColorEntry({ choice, piece, onOpen }: ColorSubject & { onOpen: () => void }) {
  useRookDorian(choice.id);
  const { fabric, trim } = clothingPalette({ choice, piece });
  return <div data-controller-row>
    <button type="button" className="apparel-color-entry dressing-color-toggle menu-control menu-panel-frame"
      data-apparel-open-color aria-label="Open clothing colors" title={`${clothingPieceLabel(piece)} colors`} onClick={onOpen}>
      <ColorSwatch color={fabric} accent={trim} /><span>Color</span>
      <svg className="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="m9 5 7 7-7 7" />
      </svg>
    </button>
  </div>;
}

export function ClothingColorToolbar({ choice, piece, onChange }: ColorSubject & { onChange: (next: CharacterChoice) => void }) {
  useRookDorian(choice.id);
  const { rows, trim, colors, fittedDye, profile, gown, gownDyes, underwear, dress, beltColor, originalBeltColor, starter, original } = clothingPalette({ choice, piece });
  const [selectedChannel, setChannel] = useState("themes");
  const [lastTheme, setLastTheme] = useState<OutfitTheme>();
  const channels: { key: string; label: string; value?: string }[] = [
    { key: "themes", label: "Themes" }, ...rows,
    ...(originalBeltColor ? [{ key: "belt", label: "Utility belt", value: beltColor ?? originalBeltColor }] : []),
    ...(profile?.finishes ? [{ key: "finish", label: "Finish" }] : []),
  ];
  const channel = channels.some(option => option.key === selectedChannel) ? selectedChannel : "themes";
  const row = rows.find(group => group.key === channel);
  function matchesTheme(option: OutfitTheme, reverse = false) {
    const palette = themeColors(option, reverse);
    return rows.every(({ theme, value }) => !theme || value.toLowerCase() === palette[theme]);
  }
  const theme = lastTheme && (matchesTheme(lastTheme) || matchesTheme(lastTheme, true)) ? lastTheme
    : OUTFIT_THEMES.find(option => matchesTheme(option)) ?? OUTFIT_THEMES.find(option => matchesTheme(option, true));
  const reversed = theme && !matchesTheme(theme);
  const resetLabel = profile?.finishes ? "Reset piece appearance" : "Reset piece colors";
  function dye(value?: PieceColors) {
    let next = choice;
    if (gown) {
      for (const { key, piece, field } of HOODED_GOWN_DYES) {
        const color = value?.[key];
        if (!value || color) next = withClothingColors(next, piece, color ? { [field]: color } : undefined, HOODED_GOWN);
      }
    } else next = withClothingColors(choice, piece, value);
    onChange(next);
  }

  function applyTheme(theme: OutfitTheme) {
    const palette = themeColors(theme, theme === lastTheme && matchesTheme(theme));
    setLastTheme(theme);
    const next: PieceColors = {};
    for (const group of profile?.themeGroups ?? rows) {
      if (group.theme) next[group.key] = palette[group.theme];
    }
    dye(next);
  }

  return <section className="dressing-color-toolbar" aria-label="Clothing colors">
    <div className="dressing-color-panel">
      <div className="apparel-color-channels" role="group" aria-label="Color channels" data-controller-row data-controller-columns="auto">
        {channels.map(option => <button key={option.key} type="button" className="menu-control menu-panel-frame"
          data-color-channel={option.key} aria-pressed={channel === option.key} onClick={() => setChannel(option.key)}>
          {option.value && <ColorSwatch color={option.value} />}{option.label}
        </button>)}
      </div>
      <div className="apparel-color-palette">
        {channel === "themes" && <PaletteRow label={theme ? theme.name + (reversed ? " · Reversed" : "") : "Themes"} group="Color combinations">
          {OUTFIT_THEMES.map(option => <ColorSwatchButton key={option.name} className={presetClass} {...themeColors(option, theme === option && Boolean(reversed))}
            label={option.name} title={`${option.name} · Tap again to reverse`} pressed={theme === option} onClick={() => applyTheme(option)} />)}
        </PaletteRow>}
        {row && <ColorRow label={row.label} value={row.value}
          onChange={color => dye(row.key === "color" && !fittedDye && !profile && !underwear && !gown && !starter && !original ? { color, accent: trim } : { [row.key]: color })} />}
        {channel === "belt" && dress && originalBeltColor && <ColorRow label="Utility belt" value={beltColor ?? originalBeltColor}
          onChange={color => onChange(withClothingColors(choice, "belt", { color }, dress))}
          onReset={beltColor ? () => onChange(withClothingColors(choice, "belt", undefined, dress)) : undefined} />}
        {channel === "finish" && profile?.finishes && <PaletteRow label="Finish" group="Fabric finish">
          {profile.finishes.map(({ id, label }) => <button key={id} type="button"
            className="menu-control menu-panel-frame dressing-color-finish" aria-pressed={(colors?.finish ?? "original") === id}
            onClick={() => dye({ finish: id })}>{label}</button>)}
        </PaletteRow>}
        <div data-controller-row>
          <button type="button" className="menu-control menu-panel-frame dressing-color-reset"
            disabled={gownDyes ? !Object.values(gownDyes).some(Boolean) : !colors}
            aria-label={resetLabel} onClick={() => dye()}>{resetLabel}</button>
        </div>
      </div>
    </div>
  </section>;
}

export function RookLayerColorToolbar({ choice, item, onChange }: {
  choice: CharacterChoice; item: RookLayerPiece; onChange: (next: CharacterChoice) => void;
}) {
  const [channel, setChannel] = useState(item.channels[0]);
  const dyes = rookLayersFor(choice).dyes?.[item.id] ?? {};
  const label = (value: string) => value === "color" ? "Tint" : value.replace(/[-_]/g, " ").replace(/^./, letter => letter.toUpperCase());
  return <section className="dressing-color-toolbar" aria-label="Clothing colors">
    <div className="dressing-color-panel">
      <div className="apparel-color-channels" role="group" aria-label="Material colors" data-controller-row data-controller-columns="auto">
        {item.channels.map(key => <button key={key} type="button" className="menu-control menu-panel-frame"
          aria-pressed={channel === key} data-color-channel={key} onClick={() => setChannel(key)}>
          <ColorSwatch color={dyes[key] ?? "#ffffff"} />{label(key)}
        </button>)}
      </div>
      <div className="apparel-color-palette">
        <ColorRow label={label(channel)} value={dyes[channel] ?? "#ffffff"}
          onChange={color => onChange(withRookDye(choice, item.id, channel, color))}
          onReset={dyes[channel] ? () => onChange(withRookDye(choice, item.id, channel)) : undefined} />
      </div>
    </div>
  </section>;
}
