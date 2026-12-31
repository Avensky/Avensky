import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { WardrobePackPicker } from "../characters/WardrobePackPicker";
import { ProfilePortrait } from "../characters/CharacterPortrait";
import {
  CHARACTERS, ROOK_ID, VILLAGER_ID, availableHairStyles, hairstylePreviewLabel, fittedHairAsset, characterAppearance, type CharacterAppearance, type CharacterChoice,
} from "../characters/characterCatalog";
import femaleBraid from "../characters/previews/hairstyle-female.webp?no-inline";
import maleCut from "../characters/previews/hairstyle-male.webp?no-inline";
import floraPhoto from "../characters/previews/hairstyle-flora.webp?no-inline";
import plainWaves from "../characters/previews/hairstyle-flora-plain.webp?no-inline";
import braidedWaves from "../characters/previews/hairstyle-flora-braid.webp?no-inline";
import wavesWithBangs from "../characters/previews/hairstyle-flora-bangs.webp?no-inline";
import amberPhoto from "../characters/previews/hairstyle-amber.webp?no-inline";
import bridgetPhoto from "../characters/previews/hairstyle-bridget.webp?no-inline";
import camillePhoto from "../characters/previews/hairstyle-camille.webp?no-inline";
import hazelPhoto from "../characters/previews/hairstyle-hazel.webp?no-inline";
import irisPhoto from "../characters/previews/hairstyle-iris.webp?no-inline";
import isabellePhoto from "../characters/previews/hairstyle-isabelle.webp?no-inline";
import lunaPhoto from "../characters/previews/hairstyle-luna.webp?no-inline";
import pixiePhoto from "../characters/previews/hairstyle-pixie.webp?no-inline";
import rubyPhoto from "../characters/previews/hairstyle-ruby.webp?no-inline";
import scarlettPhoto from "../characters/previews/hairstyle-scarlett.webp?no-inline";
import yukiPhoto from "../characters/previews/hairstyle-yuki.webp?no-inline";
import { assetUrl } from "../../assets/runtimeAssets";
import { importHairFile, restoreHairFile, sharedHairAvailable, type HairExport } from "../characters/previewHairFile";
import { GameButton } from "../../components/GameButton";
import { DEFAULT_HAIR_GROOM, type HairGroom } from "../characters/fittedWardrobe/hairGroom";
import { useCharacterPreviewStore } from "../characters/characterPreviewStore";
import { useRookDorian } from "../characters/rookVisualState";
import { requiresVillageBonnet } from "../characters/hairHeadwear";
import { CreatorOption } from "./CreatorOption";
import "./creatorHairstyles.css";

const cutPhotos: Record<string, string> = {
  Village_Braid_01: femaleBraid,
  Flora_01: floraPhoto,
  Amber_01: amberPhoto, Bridget_01: bridgetPhoto, Camille_01: camillePhoto, Hazel_01: hazelPhoto, Iris_01: irisPhoto,
  Isabelle_01: isabellePhoto, Luna_01: lunaPhoto, Pixie_01: pixiePhoto, Ruby_01: rubyPhoto, Scarlett_01: scarlettPhoto, Yuki_01: yukiPhoto,
};
// List pieces whose removal leaves a finished hairstyle. Other groom controls
// (including saved fringe variants) keep their existing data and rendering.
type RemovableHairPiece = keyof Pick<HairGroom, "bangs" | "crown_braid">;
const removablePieces: Partial<Record<string, readonly [RemovableHairPiece, string][]>> = {
  Flora_01: [["crown_braid", "Crown braid"]],
};

export function CreatorHairstyles({ choice, baseChoice, onChoice, busy, scope = "roster", detailId, onInspect, captionInFooter = false }: {
  detailId?: string; onInspect?: (id: string) => void; captionInFooter?: boolean;
  choice: CharacterChoice; baseChoice?: CharacterChoice;
  onChoice: (next: CharacterChoice, change: Partial<CharacterAppearance>) => void; busy: boolean; scope?: "roster" | "catalog";
}) {
  const appearance = characterAppearance(choice);
  const dorian = useRookDorian(choice.id);
  const styles = useMemo(() => availableHairStyles(choice.id).filter(style =>
    choice.id !== ROOK_ID || dorian || !("mesh" in style)), [choice.id, dorian]);
  const portraits = useMemo(() => {
    return styles.map(style => {
      // Paired cuts share one image and cache entry. Selection keeps the active rig's ID.
      const paired = choice.id === ROOK_ID && "pairedHair" in style && typeof style.pairedHair === "string"
        ? fittedHairAsset(VILLAGER_ID, style.pairedHair) : undefined;
      const common = paired ?? fittedHairAsset(VILLAGER_ID, style.id);
      const id = common ? VILLAGER_ID : choice.id;
      const outfit = CHARACTERS.find(character => character.id === id)?.outfits[0].id;
      return outfit ? { id, outfit, appearance: { ...characterAppearance(null), hair: common?.id ?? style.id } } : undefined;
    });
  }, [choice.id, styles]);

  const selectedStyle = styles.find(style => style.id === appearance.hair);
  const firstFocus = useRef(true);
  const lastDetail = useRef(detailId);
  const skipFocusPreview = useRef(false);
  const attempt = useRef<AbortController | null>(null);
  const ready = useRef(new Set<string>());
  const [missing, setMissing] = useState<HairExport>();
  const [message, setMessage] = useState("");
  const [fileGroom, setFileGroom] = useState<HairGroom>();
  const inspectedStyle = detailId ?? missing?.id ?? selectedStyle?.id;
  const showingWaves = inspectedStyle === "Flora_01";
  const options = inspectedStyle ? removablePieces[inspectedStyle] : undefined;
  const catalog = scope === "catalog";
  const [previousDetail, setPreviousDetail] = useState(detailId);
  if (previousDetail !== detailId) {
    setPreviousDetail(detailId);
    if (!detailId) { setMissing(undefined); setMessage(""); }
  }
  useLayoutEffect(() => {
    if (!detailId && lastDetail.current) {
      attempt.current?.abort();
      skipFocusPreview.current = !catalog;
    }
    lastDetail.current = detailId;
  }, [catalog, detailId]);
  const baseAppearance = characterAppearance(baseChoice ?? choice);
  const groomFor = (id: string) => id === appearance.hair ? appearance.hair_groom
    : id === baseAppearance.hair ? baseAppearance.hair_groom : undefined;
  const groom = (missing ? fileGroom : inspectedStyle ? groomFor(inspectedStyle) : undefined) ?? DEFAULT_HAIR_GROOM;
  const wavePhoto = groom.bangs === false
    ? groom.crown_braid === false ? plainWaves : braidedWaves
    : groom.crown_braid === false ? wavesWithBangs : floraPhoto;
  useEffect(() => () => { attempt.current?.abort(); }, [choice.id]);

  function selectHair(id: string, groom?: HairGroom) {
    if (id === appearance.hair && !groom) return;
    const change = { hair: id, hair_groom: groom ?? groomFor(id) };
    onChoice({ ...choice, appearance: { ...appearance, ...change } }, change);
  }
  async function pickHair(id: string) {
    attempt.current?.abort();
    const check = new AbortController();
    attempt.current = check;
    setMissing(undefined);
    setMessage("");
    const style = fittedHairAsset(choice.id, id);
    if (style?.previewFromFile && !ready.current.has(id)) {
      setMessage("Loading " + style.label + "…");
      const available = await restoreHairFile(style) || await sharedHairAvailable(style, assetUrl(style.url), check.signal);
      if (check.signal.aborted) return;
      if (!available) {
        setFileGroom(groomFor(id));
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
      selectHair(style.id, fileGroom);
    } catch (error) {
      if (!check?.signal.aborted) setMessage(error instanceof Error ? error.message : "The fitted file could not be opened.");
    }
  }
  function portrait(style: typeof styles[number], index: number) {
    const photo = style.id === "natural" ? choice.id === ROOK_ID ? dorian ? undefined : maleCut : femaleBraid
      : style.id === "Flora_01" && showingWaves ? wavePhoto : cutPhotos[style.id];
    const sample = portraits[index];
    const bust = sample && style.id === "Flora_01" ? {
      ...sample, appearance: { ...sample.appearance, hair_groom: groomFor(style.id) ?? DEFAULT_HAIR_GROOM },
    } : sample;
    return photo && (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined")
      ? <span className="profile-portrait-frame" aria-hidden="true"><img className="character-portrait character-portrait--model"
          src={photo} width={320} height={320} loading="lazy" decoding="async" alt="" /></span>
      : <ProfilePortrait choice={bust} welcomePreview={scope} hairstylePreview />;
  }
  // Creation already shows the live character. Reserve the extra portrait for
  // an inspected wardrobe item, where it accompanies Equip/Discard.
  const featuredId = catalog ? detailId : undefined;
  const featuredIndex = styles.findIndex(style => style.id === featuredId);
  const featured = featuredIndex < 0 ? null : <div className="hairstyle-detail-picture chamfered-frame" data-hairstyle-portrait={featuredId}>
    {portrait(styles[featuredIndex], featuredIndex)}
  </div>;
  return <div className={detailId ? "creator-preview-field hairstyle-detail" : "creator-preview-field"}>
    {detailId ? featured : <div className={catalog ? "hairstyle-browser" : "hairstyle-browser creator-hairstyle-browser"}>
      <div className="creator-hairstyle-choices">
        <div className="creator-options creator-hairstyles" role="group" aria-label="Hairstyles" data-controller-row data-controller-columns="auto">
          {styles.map((style, index) => {
            const selected = appearance.hair === style.id;
            const pick = () => { onInspect?.(style.id); void pickHair(style.id); };
            return <CreatorOption className="hairstyle-card" key={style.id} id={style.id} label={style.label} selected={selected}
              hideTooltip busy={busy} onPick={pick} onFocusOption={() => {
                // If the saved cut is retired or unavailable, entering the tab
                // focuses its first replacement without changing the character.
                if (scope === "roster" && !skipFocusPreview.current && (!firstFocus.current || selectedStyle)) {
                  void pickHair(style.id);
                }
                skipFocusPreview.current = false;
                firstFocus.current = false;
              }}>
              {portrait(style, index)}
            </CreatorOption>;
          })}
        </div>
        {(message || !captionInFooter) && <span className="creator-preview-caption" role="status">
          {message || hairstylePreviewLabel(choice.id, appearance.hair)}
        </span>}
      </div>
    </div>}
    {detailId && message && <span className="creator-preview-caption" role="status">{message}</span>}
    {detailId && options && (missing || selectedStyle?.id === detailId) && <div className="hairstyle-settings" data-controller-row role="group" aria-label="Hairstyle options">
      {options.map(([key, label]) => {
        const enabled = groom[key] !== false;
        return <GameButton key={key} variant="custom" className="hairstyle-toggle" selected={enabled} aria-label={label} aria-pressed={enabled}
          data-creator-option={catalog ? undefined : `groom-${key}`} disabled={busy}
          onPress={() => {
            const change = { hair_groom: { ...groom, [key]: !enabled } };
            if (missing) { setFileGroom(change.hair_groom); return; }
            onChoice({ ...choice, appearance: { ...appearance, ...change } }, change);
          }}><span className="hairstyle-toggle-face chamfered-frame">
            <span className="hairstyle-toggle-mark" aria-hidden="true">{enabled ? "✓" : ""}</span>
            {label}
          </span></GameButton>;
      })}
      {showingWaves && !missing && scope === "catalog" && <GameButton variant="menu" disabled={busy} onPress={() =>
        useCharacterPreviewStore.setState({ emote: { id: "twirl-a-lock" }, playbackPaused: false })}>Twirl a lock</GameButton>}
    </div>}
    {detailId && !message && (catalog
      ? !options && requiresVillageBonnet(detailId)
      : selectedStyle?.id === detailId) && <span className="creator-preview-caption">
      {catalog ? "Includes the Village bonnet." : requiresVillageBonnet(detailId)
        ? "Includes the Village bonnet. Continue to Hair color."
        : "Continue to Hair color."}
    </span>}
    {missing && <WardrobePackPicker key={missing.id} onReady={async () => {
      const check = attempt.current;
      if (await restoreHairFile(missing) && !check?.signal.aborted) {
        ready.current.add(missing.id);
        selectHair(missing.id, fileGroom);
        setMissing(undefined);
        setMessage("");
      }
    }} />}
    {missing && <label className="hairstyle-file">Preview from Files
      <input type="file" data-creator-option={catalog ? undefined : "hairstyle-file"} aria-label={"Preview " + missing.label + " from Files"} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void importPreview(missing, file);
      }} />
    </label>}
  </div>;
}
