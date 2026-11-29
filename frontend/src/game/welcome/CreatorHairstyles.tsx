import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { WardrobePackPicker } from "../characters/WardrobePackPicker";
import { ProfilePortrait } from "../characters/CharacterPortrait";
import {
  CHARACTERS, CHARACTER_APPEARANCE_OPTIONS, ROOK_ID, availableHairStyles, installedHairStyles, characterAppearance, type CharacterAppearance, type CharacterChoice,
} from "../characters/characterCatalog";
import femaleBraid from "../characters/previews/hairstyle-female.webp?no-inline";
import maleCut from "../characters/previews/hairstyle-male.webp?no-inline";
import floraPhoto from "../characters/previews/hairstyle-flora.webp?no-inline";
import plainWaves from "../characters/previews/hairstyle-flora-plain.webp?no-inline";
import braidedWaves from "../characters/previews/hairstyle-flora-braid.webp?no-inline";
import wavesWithBangs from "../characters/previews/hairstyle-flora-bangs.webp?no-inline";
import jasminePhoto from "../characters/previews/hairstyle-jasmine.webp?no-inline";
import amberPhoto from "../characters/previews/hairstyle-amber.webp?no-inline";
import bridgetPhoto from "../characters/previews/hairstyle-bridget.webp?no-inline";
import camillePhoto from "../characters/previews/hairstyle-camille.webp?no-inline";
import elaraPhoto from "../characters/previews/hairstyle-elara.webp?no-inline";
import hazelPhoto from "../characters/previews/hairstyle-hazel.webp?no-inline";
import irisPhoto from "../characters/previews/hairstyle-iris.webp?no-inline";
import isabellePhoto from "../characters/previews/hairstyle-isabelle.webp?no-inline";
import lunaPhoto from "../characters/previews/hairstyle-luna.webp?no-inline";
import pixiePhoto from "../characters/previews/hairstyle-pixie.webp?no-inline";
import rubyPhoto from "../characters/previews/hairstyle-ruby.webp?no-inline";
import scarlettPhoto from "../characters/previews/hairstyle-scarlett.webp?no-inline";
import sophiePhoto from "../characters/previews/hairstyle-sophie.webp?no-inline";
import yukiPhoto from "../characters/previews/hairstyle-yuki.webp?no-inline";
import { assetUrl } from "../../assets/runtimeAssets";
import { importHairFile, restoreHairFile, sharedHairAvailable, type HairExport } from "../characters/previewHairFile";
import { GameButton } from "../../components/GameButton";
import { DEFAULT_HAIR_GROOM, type HairGroom } from "../characters/fittedWardrobe/hairGroom";
import { useCharacterPreviewStore } from "../characters/characterPreviewStore";
import { CreatorOption } from "./CreatorOption";
import "./creatorHairstyles.css";

const cutPhotos: Record<string, string> = {
  Flora_01: floraPhoto, Jasmine_01: jasminePhoto,
  Amber_01: amberPhoto, Bridget_01: bridgetPhoto, Camille_01: camillePhoto, Elara_01: elaraPhoto, Hazel_01: hazelPhoto, Iris_01: irisPhoto,
  Isabelle_01: isabellePhoto, Luna_01: lunaPhoto, Pixie_01: pixiePhoto, Ruby_01: rubyPhoto, Scarlett_01: scarlettPhoto, Sophie_01: sophiePhoto, Yuki_01: yukiPhoto,
};

export function CreatorHairstyles({ choice, onChoice, busy, onContinue, scope = "roster", detailId, onInspect }: {
  detailId?: string; onInspect?: (id: string) => void;
  choice: CharacterChoice;
  onChoice: (next: CharacterChoice, change: Partial<CharacterAppearance>) => void; busy: boolean; onContinue?: () => void; scope?: "roster" | "catalog";
}) {
  const appearance = characterAppearance(choice);
  const styles = useMemo(() => availableHairStyles(choice.id), [choice.id]);
  const portraits = useMemo(() => {
    const outfit = CHARACTERS.find(character => character.id === choice.id)?.outfits[0].id;
    return styles.map(style => outfit ? {
      id: choice.id, outfit, appearance: { ...characterAppearance(null), hair: style.id },
    } : undefined);
  }, [choice.id, styles]);

  const selectedStyle = styles.find(style => style.id === appearance.hair);
  const previewLabel = selectedStyle?.label ?? CHARACTER_APPEARANCE_OPTIONS.hair.find(style => style.id === appearance.hair)?.label ?? "Saved hairstyle";
  const firstFocus = useRef(true);
  const attempt = useRef<AbortController | null>(null);
  const ready = useRef(new Set<string>());
  const [missing, setMissing] = useState<HairExport>();
  const [message, setMessage] = useState("");
  const [fileGroom, setFileGroom] = useState<HairGroom>();
  const showingWaves = (detailId ?? missing?.id ?? selectedStyle?.id) === "Flora_01";
  const catalog = scope === "catalog";
  useLayoutEffect(() => {
    if (catalog && !detailId) {
      attempt.current?.abort();
      setMissing(undefined);
      setMessage("");
    }
  }, [catalog, detailId]);
  const waveGroom = (missing ? fileGroom : appearance.hair_groom) ?? DEFAULT_HAIR_GROOM;
  const wavePhoto = waveGroom.bangs === false
    ? waveGroom.crown_braid === false ? plainWaves : braidedWaves
    : waveGroom.crown_braid === false ? wavesWithBangs : floraPhoto;
  useEffect(() => () => { attempt.current?.abort(); }, [choice.id]);

  function selectHair(id: string, groom?: HairGroom) {
    if (id === appearance.hair && !groom) return;
    const change = { hair: id, hair_groom: groom };
    onChoice({ ...choice, appearance: { ...appearance, ...change } }, change);
  }
  async function pickHair(id: string) {
    attempt.current?.abort();
    const check = new AbortController();
    attempt.current = check;
    setMissing(undefined);
    setMessage("");
    const style = installedHairStyles(choice.id).find(item => item.id === id && item.previewFromFile);
    if (style && !ready.current.has(id)) {
      setMessage("Loading " + style.label + "…");
      const available = await restoreHairFile(style) || await sharedHairAvailable(style, assetUrl(style.url), check.signal);
      if (check.signal.aborted) return;
      if (!available) {
        setFileGroom(id === appearance.hair ? appearance.hair_groom : undefined);
        setMissing(style);
        setMessage(style.label + " is awaiting its staging model.");
        return;
      }
      ready.current.add(id);
      setMessage("");
    }
    selectHair(id);
  }
  async function importPreview(style: HairExport, file: File) {
    const check = attempt.current;
    try {
      await importHairFile(style, file);
      if (check?.signal.aborted) return;
      ready.current.add(style.id);
      setMissing(undefined);
      setMessage("");
      selectHair(style.id, style.id === "Flora_01" ? fileGroom : undefined);
    } catch (error) {
      if (!check?.signal.aborted) setMessage(error instanceof Error ? error.message : "The fitted file could not be opened.");
    }
  }
  function portrait(style: typeof styles[number], index: number) {
    const photo = style.id === "natural" ? choice.id === ROOK_ID ? maleCut : femaleBraid
      : style.id === "Flora_01" && showingWaves ? wavePhoto : cutPhotos[style.id];
    return photo
      ? <span className="profile-portrait-frame" aria-hidden="true"><img className="character-portrait character-portrait--model"
          src={photo} width={320} height={320} loading="lazy" decoding="async" alt="" /></span>
      : <ProfilePortrait choice={portraits[index]} welcomePreview={scope} hairstylePreview />;
  }
  const detailIndex = styles.findIndex(style => style.id === detailId);
  return <div className={detailId ? "creator-preview-field hairstyle-detail" : "creator-preview-field"}>
    {detailIndex >= 0 ? <div className="hairstyle-detail-picture">{portrait(styles[detailIndex], detailIndex)}</div> :
    <div className="creator-options creator-hairstyles" role="group" aria-label="Hairstyles" data-controller-row data-controller-columns="auto">
      {styles.map((style, index) => {
        const selected = appearance.hair === style.id;
        const pick = () => { onInspect?.(style.id); void pickHair(style.id); };
        return <CreatorOption className="hairstyle-card" key={style.id} id={style.id} label={style.label} selected={selected}
          hideTooltip busy={busy} onPick={pick} onFocusOption={() => {
            // If the saved cut is retired or unavailable, entering the tab
            // focuses its first replacement without changing the character.
            if (scope === "roster" && (!firstFocus.current || selectedStyle)) pick();
            firstFocus.current = false;
          }} onConfirm={onContinue && (() => {
            if (!("previewFromFile" in style && style.previewFromFile) || ready.current.has(style.id)) onContinue();
          })}>
          {portrait(style, index)}
        </CreatorOption>;
      })}
    </div>}
    {(message || !detailId) && <span className="creator-preview-caption" role="status">{message || previewLabel}</span>}
    {showingWaves && (!catalog || (detailId && (missing || selectedStyle?.id === detailId))) && <div className="hairstyle-settings" data-controller-row role="group" aria-label="Wave styling">
      {([["bangs", "Bangs"], ["crown_braid", "Crown braid"]] as const).map(([key, label]) => {
        const enabled = waveGroom[key] !== false;
        return <GameButton key={key} variant="menu" selected={enabled} aria-pressed={enabled} disabled={busy}
          onPress={() => {
            const change = { hair_groom: { ...waveGroom, [key]: !enabled } };
            if (missing) { setFileGroom(change.hair_groom); return; }
            onChoice({ ...choice, appearance: { ...appearance, ...change } }, change);
          }}>{label}</GameButton>;
      })}
      {!missing && scope === "catalog" && <GameButton variant="menu" disabled={busy} onPress={() =>
        useCharacterPreviewStore.setState({ emote: { id: "twirl-a-lock" }, playbackPaused: false })}>Twirl a lock</GameButton>}
    </div>}
    {missing && <WardrobePackPicker key={missing.id} onReady={async () => {
      const check = attempt.current;
      if (await restoreHairFile(missing) && !check?.signal.aborted) {
        ready.current.add(missing.id);
        selectHair(missing.id, missing.id === "Flora_01" ? fileGroom : undefined);
        setMissing(undefined);
        setMessage("");
      }
    }} />}
    {missing && <label className="hairstyle-file">Preview from Files
      <input type="file" aria-label={"Preview " + missing.label + " from Files"} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void importPreview(missing, file);
      }} />
    </label>}
  </div>;
}
