import { AppearanceHeading } from "./AppearanceHeading";
import { WardrobeThumbnail } from "./WardrobeThumbnail";
import { WardrobeBackArrow, ItemPreviewActions, type ItemActions } from "./WardrobeItemPreview";
import { GameButton } from "../../components/GameButton";
import { FittingAngleRail } from "./FittingCameraToolbar";
import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { CHARACTER_APPEARANCE_OPTIONS, ROOK_ID, VILLAGER_ID, characterLook, type CharacterChoice } from "./characterCatalog";
import type { AccessoryPreviewSlot } from "./applyWardrobeItem";
import { CHARACTER_CAMERAS, focusClothingPiece, useCharacterPreviewStore } from "./characterPreviewStore";
import { UNDERBUST_WARDROBE_SET, WARDROBE_CORSETS, WARDROBE_WAIST_OPTIONS, corsetModelUrl, hasSeparateWardrobeTop, hasTuckedUnderbust, hasUnderbustCut, resolveWardrobe, withWardrobeWaist, type WardrobeChoice } from "./wardrobe";
import { ClothingColorEntry, ClothingColorToolbar, RookLayerColorToolbar } from "./ClothingColorToolbar";
import { ROOK_LAYER_PIECES, ROOK_LAYER_LABELS, ROOK_LAYER_FOCUS, getRookLayer, rookLayerAvailable, rookLayerRequirement, previewRookPiece, rookLayersFor, rookMedievalOutfit, withRookLayer, type RookLayerPiece } from "./rookWardrobe";
import { braFitsWith, clothingPieceLabel, UNDERWEAR_PIECES, underwearColors, wornClothing, type ClothingPiece, type UnderwearPiece } from "./clothingPieces";
import { FittingCameraSelect } from "./FittingCameraSelect";
import { getWardrobeGarment, importedWardrobeItems, setWardrobeGarment, setWardrobeRemoval, wardrobeGarmentModelUrl, villageWardrobeItems, wardrobeRemovalPieces, type WardrobeGarmentSlot, type WardrobeRemoval } from "./wardrobeGarments";
import { WardrobePackPicker } from "./WardrobePackPicker";
import type { WardrobeTilePreview } from "./WardrobeThumbnail";
import { ApparelItemArt } from "./ApparelItemArt";
import { apparelGarmentArt, apparelLayerArt, rookLayerArt } from "./apparelArt";
import { SavedOutfits } from "./SavedOutfits";
import { rookLayerNote, rookMenuSlot, rookPieceGroup, rookPieceName } from "./rookWardrobeLabels";
import { useRookArchive } from "./rookArchive";
import { useRookDorian } from "./rookVisualState";
import "./dressingRoom.css";
import "./apparel.css";

const CATEGORIES = [
  { id: "outfits", label: "Outfits", icon: "outfits" },
  { id: "saved", label: "Saved outfits", icon: "saved" },
  { id: "underwear", label: "Underwear", icon: "layers", femaleOnly: true },
  { id: "corsets", label: "Corsets", icon: "corsets", femaleOnly: true },
  { id: "tops", label: "Tops", icon: "tops", femaleOnly: true },
  { id: "bottoms", label: "Skirts", icon: "skirts", femaleOnly: true },
  { id: "trousers", label: "Trousers", icon: "trousers", femaleOnly: true },
  { id: "footwear", label: "Shoes & socks", icon: "footwear" },
  { id: "headwear", label: "Headwear", icon: "headwear" },
  { id: "bows", label: "Bows", icon: "bows", femaleOnly: true },
  { id: "glasses", label: "Glasses", icon: "glasses" },
  { id: "harnesses", label: "Harnesses", icon: "harness", femaleOnly: true },
  { id: "belts", label: "Belts", icon: "belt", femaleOnly: true },
  { id: "ties", label: "Ties", icon: "tie" },
  { id: "mantles", label: "Hoods & gorgets", icon: "headwear" },
  { id: "waistwear", label: "Kilts & waist pieces", icon: "skirts" },
  { id: "pouches", label: "Pouches", icon: "props" },
  { id: "bracers", label: "Bracers", icon: "bracer", femaleOnly: true },
  { id: "props", label: "Handheld props", icon: "props" },
] as const;
export type WardrobeNavigation = { back: () => boolean };
type Category = typeof CATEGORIES[number]["id"];
const ACCESSORY_CATEGORIES = new Set<Category>(["headwear", "bows", "glasses", "harnesses", "belts", "ties", "mantles", "pouches", "bracers", "props"]);
const ACCESSORY_PIECES = new Set<ClothingPiece>(["hat", "bow", "glasses", "bag", "harness", "bracer", "belt"]);
type Icon = typeof CATEGORIES[number]["icon"] | "remove";
const ICON_PATHS: Record<Icon, string> = {
  outfits: "M9 4h6l2 5-3 2 3 9H7l3-9-3-2z M9 4l3 3 3-3 M9 14h6",
  saved: "M7 4h10v16l-5-4-5 4z",
  remove: "M5 5l14 14M19 5 5 19",
  layers: "M12 4 3 8l9 4 9-4z M3 12l9 4 9-4 M3 16l9 4 9-4",
  corsets: "M5 5l3 2 4 1 4-1 3-2-2 9 1 5-6 2-6-2 1-5zm4 4 6 7m0-7-6 7",
  tops: "m8 4-5 3 2 5 3-1v9h8v-9l3 1 2-5-5-3 M8 4l4 4 4-4",
  trousers: "M7 4h10l2 16h-5l-2-10-2 10H5z M7 7h10",
  skirts: "M8 5h8l5 15H3z M7 8h10 M10 8l-1 12 M14 8l1 12",
  footwear: "M5 4h7v8l7 3 2 3v3H3v-9h2z M3 18h18 M12 12l-2 3",
  headwear: "M6 14v-3a6 6 0 0 1 12 0v3 M3 16c4-3 14-3 18 0l-3 3H6z",
  bows: "m10 10-6-4v12l6-4m4-4 6-4v12l-6-4 M10 10h4v4h-4z",
  harness: "m6 3 12 15 M18 3 6 15 M5 3l1 12v5h12v-5l1-12 M6 16h12",
  belt: "M3 9h18v6H3z M10 8h6v8h-6z M13 12h3",
  tie: "m9 3 6 0-1.5 4h-3z M10.5 7l-2 11 3.5 3 3.5-3-2-11",
  bracer: "m5 5 13-2 2 14-9 4z M7 9l11-2 M10 16l9-3",
  glasses: "m2 10 3-1 2 1h3l2 2 2-2h3l2-1 3 1 M4 10l1 6h5l2-4 2 4h5l1-6",
  props: "M5 8h14l1 13H4z M8 8V6a4 4 0 0 1 8 0v2",
};

function WardrobeIcon({ name }: { name: Icon }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON_PATHS[name]} /></svg>;
}

const LAYERS = ["Underwear", "Inner", "Middle", "Outer", "Overwear"] as const;
const OUTFIT_LAYERS: readonly WardrobeRemoval[] = ["dress", "top", "corset", "skirt", "hat", "shoes", "socks", "bow", "harness", "bracer", "coat", "sleeves", "underskirt", "belt"];
type ClothingLayer = typeof LAYERS[number];
type ApparelEntry = "Outfits" | ClothingLayer;
const ROOK_ENTRY_LABELS: Partial<Record<ApparelEntry, string>> = {
  Middle: "Shirts & tunics", Outer: "Bottoms & shoes", Overwear: "Coats & vests",
};
const ROOK_DIRECT: Partial<Record<ApparelEntry, Category>> = { Middle: "tops", Overwear: "outfits" };
const ROOK_CATALOG_ORDER = { original: 0, medieval: 1, base: 2 };
const rookCatalogPieces = [...ROOK_LAYER_PIECES].sort((left, right) => ROOK_CATALOG_ORDER[left.source] - ROOK_CATALOG_ORDER[right.source]);
const GARMENT_LAYERS: Record<WardrobeGarmentSlot, ClothingLayer> = {
  bra: "Underwear", briefs: "Underwear",
  top: "Middle", skirt: "Outer", pants: "Outer", coat: "Overwear", dress: "Outer", hat: "Overwear", socks: "Inner", bow: "Overwear", harness: "Overwear", bracer: "Overwear",
  sleeves: "Middle", belt: "Overwear", underskirt: "Inner", shoes: "Overwear",
};

type WardrobeFocus = ClothingPiece | "Face" | "Hands" | "Full body";
const ROOK_LAYER_MENU = {
  top: { category: "tops", layer: "Middle", empty: "No shirt or tunic" },
  outer: { category: "outfits", layer: "Overwear", empty: "No coat or vest" },
  pants: { category: "trousers", layer: "Outer", empty: "No trousers" },
  shoes: { category: "footwear", layer: "Outer", empty: "No shoes" },
  waist: { category: "waistwear", layer: "Outer", empty: "No waist piece" },
  tie: { category: "ties", layer: "Overwear", empty: "No tie" },
  harness: { category: "harnesses", layer: "Overwear", empty: "No harness" },
  mantle: { category: "mantles", layer: "Overwear", empty: "No hood or gorget" },
  belt: { category: "belts", layer: "Overwear", empty: "No belt" },
  pouch: { category: "pouches", layer: "Overwear", empty: "No pouch" },
  leftArm: { category: "bracers", layer: "Overwear", empty: "Bare left arm" },
  rightArm: { category: "bracers", layer: "Overwear", empty: "Bare right arm" },
} as const satisfies Record<RookLayerPiece["slot"], { category: Category; layer: ClothingLayer; empty: string }>;
const REMOVAL_CARDS: { category: Category; slot: WardrobeRemoval; label: string; section: string; focus: WardrobeFocus; layer: ClothingLayer }[] = [
  { category: "corsets", slot: "corset", label: "corset", section: "Gothic corsets", focus: "corset", layer: GARMENT_LAYERS.top },
  { category: "tops", slot: "top", label: "top", section: "Tops", focus: "shirt", layer: "Middle" },
  { category: "footwear", slot: "socks", label: "socks", section: "Socks", focus: "socks", layer: "Inner" },
  { category: "footwear", slot: "shoes", label: "shoes", section: "Shoes", focus: "shoes", layer: "Overwear" },
  { category: "headwear", slot: "bonnet-bow", label: "bonnet bow", section: "Bonnets", focus: "Face", layer: "Overwear" },
  { category: "headwear", slot: "hat", label: "headwear", section: "Headwear", focus: "Face", layer: "Overwear" },
  { category: "bows", slot: "bow", label: "bow", section: "Bows", focus: "bow", layer: "Overwear" },
  { category: "harnesses", slot: "harness", label: "harness", section: "Harnesses", focus: "harness", layer: "Overwear" },
  { category: "bracers", slot: "bracer", label: "bracer", section: "Bracers", focus: "bracer", layer: "Overwear" },
];
type Item = {
  id: string; label: string; section: string; icon: Icon; description?: string; preview?: WardrobeTilePreview;
  selected?: boolean; unavailable?: string;
  color?: string; accent?: string; focus?: WardrobeFocus; choose?: () => void; remove?: () => void; clear?: (choice: CharacterChoice) => CharacterChoice;
  pieces?: "outfit" | readonly ClothingPiece[]; included?: boolean; set?: string; layer?: ClothingLayer;
  underwear?: UnderwearPiece;
  rookLayer?: RookLayerPiece; emptyRookSlot?: boolean;
};
function entryFor(category: Category, item: Item): ApparelEntry {
  // Complete looks are browsed together. Separately fitted dresses can share
  // their manifest category while still belonging to the Outer layer.
  return item.layer ?? (category === "outfits" ? "Outfits" : "Overwear");
}

function categoryLabel(category: Category, entry: ApparelEntry, dorian: boolean) {
  if (dorian && category === "outfits" && entry === "Overwear") return ROOK_LAYER_LABELS.outer;
  if (dorian && category === "tops") return ROOK_LAYER_LABELS.top;
  if (category === "outfits") return entry === "Outfits" ? "Complete outfits" : entry === "Overwear" ? "Coats" : "Dresses";
  if (category === "tops" && entry === "Outer") return "Armor";
  if (category === "bottoms" && entry === "Inner") return "Petticoats";
  if (category === "footwear") return entry === "Inner" ? "Socks" : "Shoes";
  if (category === "underwear") return "Bras, briefs & swimwear";
  return CATEGORIES.find(item => item.id === category)!.label;
}

const OUTFIT_DESCRIPTIONS: Record<string, string> = {
  dockwear: "A fitted bodice with a full skirt, petticoat and bonnet.",
  "night-run": "The hill-run outfit pairs a dark coat and trousers with gloves and belt pouches.",
  "race-crew": "The race-crew outfit uses warm brown fabric and gold trim on the coat and accessories.",
};
const CORSET_PREVIEW_WAISTS: Partial<Record<string, WardrobeChoice["waist"]>> = {
  "gothic-02": "tucked",
  "gothic-05": "tucked",
};
function focusView(camera: "Face" | "Hands" | "Full body", preserveOrbit = false) {
  useCharacterPreviewStore.setState(s => ({ camera, zoom: 1, emote: null, focusRevision: s.focusRevision + 1,
    preserveOrbitRevision: preserveOrbit ? s.focusRevision + 1 : null }));
}

function inspectWardrobe(focus: WardrobeFocus, preserveOrbit = false) {
  if (focus === "Face" || focus === "Hands" || focus === "Full body") focusView(focus, preserveOrbit);
  else focusClothingPiece(focus, preserveOrbit);
}

/** One live scene; browsing the catalog never changes or saves the equipped look. */
export function DressingRoom({ onRootBack, rookOwner, choice, equippedChoice = choice, onChange, onPreviewOutfit = onChange, onTryOn, onLoad = onTryOn,
  equipPreview, onDiscardPreview, onEndPreview, navigation, onColors = onChange, onPreviewProp = onTryOn,
  onPreviewAccessory = (_slot, next) => onTryOn(next), itemActions, accessories = false }: {
  rookOwner?: string;
  onRootBack?: () => void; navigation?: Ref<WardrobeNavigation>;
  choice: CharacterChoice; equippedChoice?: CharacterChoice; onChange: (choice: CharacterChoice) => void;
  onPreviewOutfit?: (choice: CharacterChoice) => void; onTryOn: (choice: CharacterChoice) => void;
  equipPreview?: { disabled: boolean; label?: string; hint?: string; onEquip: () => void };
  onDiscardPreview?: () => void;
  onLoad?: (choice: CharacterChoice) => void; onEndPreview?: () => void;
  onColors?: (choice: CharacterChoice) => void;
  accessories?: boolean;
  onPreviewProp?: (choice: CharacterChoice) => void; itemActions?: ItemActions;
  onPreviewAccessory?: (slot: AccessoryPreviewSlot, choice: CharacterChoice) => void;
}) {
  const [entry, setEntry] = useState<ApparelEntry>();
  const { everyday, temporary, toggle } = useRookArchive(rookOwner);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [openCategory, setOpenCategory] = useState<Category>();
  const category = openCategory ?? "outfits";
  const catalogOpen = openCategory !== undefined;
  const [inspectedId, setInspectedId] = useState<string>();
  const [colorOpen, setColorOpen] = useState(false);
  const [outfitColorId, setOutfitColorId] = useState<string>();
  function inspectItem(id: string | undefined) {
    if ((openCategory === "props" || accessorySlot) && id !== inspectedId) itemActions?.onDiscard();
    setColorOpen(false);
    setOutfitColorId(undefined);
    setInspectedId(id);
  }

  const [collection, setCollection] = useState<string>();
  const catalogId = useId(), detailsId = useId();
  const detailsRef = useRef<HTMLElement>(null);
  const catalogRef = useRef<HTMLElement>(null);
  const categoryRef = useRef<HTMLElement>(null);
  const focusDestination = useRef<string>(undefined);
  const look = characterLook(choice)!;
  const { character, outfit, appearance, wardrobe, corset, garments, overEase, outfitRemovals, removedClothing, requiresBonnet } = look;
  const waistSelection = removedClothing.includes("corset") || removedClothing.includes("top") || hasSeparateWardrobeTop(choice) ? undefined : corset ?? wardrobe;
  const selectedPiece = useCharacterPreviewStore(s => s.selectedPiece);
  const camera = useCharacterPreviewStore(s => s.camera);
  const pieces = wornClothing(choice);
  const sleevesRemoved = removedClothing.includes("sleeves");
  const stockSleeves = pieces.includes("sleeves")
    || (sleevesRemoved && wornClothing(setWardrobeRemoval(choice, "sleeves", false)).includes("sleeves"));
  const sleeveSource = getWardrobeGarment(garments?.dress)?.detachableSleeves ? garments?.dress
    : stockSleeves ? choice.garments?.sleeves ?? outfit.id : undefined;
  const sleeveToggle = <button type="button" className="menu-control" data-wardrobe-remove="sleeves"
    onClick={() => onTryOn(setWardrobeRemoval(choice, "sleeves", !sleevesRemoved))}>
    {sleevesRemoved ? "Restore sleeves" : "Remove sleeves"}
  </button>;
  const canWearBra = braFitsWith(pieces, corset?.set);
  const piece = camera !== "Selected item" && garments?.dress && pieces.includes("dress") ? "dress"
    : pieces.includes(selectedPiece) ? selectedPiece : pieces[0];
  const female = choice.id === VILLAGER_ID;
  const dorian = useRookDorian(choice.id);
  const categories = CATEGORIES.filter(item => ACCESSORY_CATEGORIES.has(item.id) === accessories
    && (female || !("femaleOnly" in item) || (dorian && ["tops", "trousers", "belts", "harnesses", "bracers"].includes(item.id)))
    && (!["ties", "waistwear", "mantles", "pouches"].includes(item.id) || dorian) && !(dorian && item.id === "headwear"));
  const directGallery = dorian && entry && ROOK_DIRECT[entry] === openCategory && catalogOpen;
  const categoryAvailable = !openCategory || (categories.some(item => item.id === openCategory)
    && !(choice.id === ROOK_ID && !dorian && entry === "Overwear" && openCategory === "outfits"));
  useLayoutEffect(() => {
    if (categoryAvailable) return;
    // A settled legacy fallback may not provide the opened starter category.
    // Retire that panel without changing the saved outfit or its dyes.
    setEntry(undefined); setOpenCategory(undefined); setInspectedId(undefined);
    setColorOpen(false); setCollection(undefined);
  }, [categoryAvailable]);
  const hasAuthoredMale = choice.id === ROOK_ID && Boolean(__ROOK_MODEL_URL__);
  const accessorySlot: AccessoryPreviewSlot | undefined = category === "glasses" ? "glasses"
    : category === "headwear" && !female && !hasAuthoredMale ? "headwear" : undefined;
  const upperPiece = female ? "corset" : dorian ? "shirt" : "coat";
  const categoryFocus: Record<Category, WardrobeFocus> = {
    outfits: garments?.dress ? "Full body" : upperPiece, saved: "Full body", underwear: "Full body",
    corsets: "corset", tops: "shirt", bottoms: "skirt", trousers: "pants", bows: "bow",
    footwear: "shoes", headwear: pieces.includes("hat") ? "hat" : "Face", glasses: pieces.includes("glasses") ? "glasses" : "Face",
    harnesses: "harness", belts: "belt", ties: "collar", waistwear: "skirt", mantles: "hat", pouches: "pouches", bracers: "bracer", props: pieces.includes("bag") ? "bag" : "Hands",
  };

  useLayoutEffect(() => {
    // Entering/leaving the Apparel tab should preserve the chosen face/body
    // shot. Only retire the vehicle-only view when entering the dressing room.
    // Restoring a stale camera on unmount previously sent the eye behind walls.
    if (useCharacterPreviewStore.getState().camera === "Whole car") focusView("Full body");
  }, []);
  useLayoutEffect(() => {
    const requested = focusDestination.current;
    if (requested === undefined) return;
    focusDestination.current = undefined;
    const panel = inspectedId ? detailsRef.current : catalogOpen ? catalogRef.current : categoryRef.current;
    if (!panel) return;
    const destination = (requested && panel.querySelector<HTMLElement>(requested))
      || panel.querySelector<HTMLElement>(".dressing-item:not([data-unavailable]), [data-apparel-entry], [data-collection], [data-category]")
      || panel.querySelector<HTMLElement>("button:not(:disabled), [role=button]:not([aria-disabled=true]), input:not(:disabled)")
      || panel.querySelector<HTMLElement>("[data-apparel-title]");
    if (!requested) panel.scrollTop = 0;
    destination?.focus({ preventScroll: true });
    destination?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [entry, openCategory, collection, inspectedId, catalogOpen, colorOpen]);

  function outfitChoice(outfit: string): CharacterChoice {
    const newOutfit = outfit !== choice.outfit || Boolean(choice.wardrobe || choice.garments?.dress);
    return { ...choice, outfit, rookWardrobe: undefined, wardrobe: undefined, garments: undefined,
      ...(newOutfit && { appearance: { ...appearance, color: "original", accent: undefined } }),
      wardrobeTrial: undefined, wardrobeEase: undefined, removedClothing: undefined, bra: undefined };
  }
  function tryCorset(set: string) {
    const compatible = { ...choice.garments };
    delete compatible.dress;
    delete compatible.top;
    const current = hasSeparateWardrobeTop(choice) ? undefined : choice.wardrobeTrial;
    const waist = current?.set === set ? current.waist : CORSET_PREVIEW_WAISTS[set] ?? "over";
    const cut = current?.set === set ? current.cut : undefined;
    onTryOn({ ...setWardrobeRemoval(setWardrobeRemoval(choice, "top", false), "corset", false), wardrobeTrial: resolveWardrobe({ set, shirt: "none", waist, cut }, { includeRetired: true }),
      wardrobeEase: current?.set === set ? choice.wardrobeEase : undefined,
      bra: compatible.bra ? true : corset?.set === set ? choice.bra : undefined,
      garments: Object.keys(compatible).length ? compatible : undefined });
  }
  function underwearChoice(piece: UnderwearPiece) {
    const base = garments?.dress ? setWardrobeRemoval(choice, "dress", true) : choice;
    return piece === "bra"
      ? { ...setWardrobeRemoval(setWardrobeRemoval(base, "top", true), "corset", true), bra: true }
      : setWardrobeRemoval(base, "skirt", true);
  }
  function revealUnderwear(piece: UnderwearPiece) {
    focusDestination.current = "[data-apparel-title]";
    const next = underwearChoice(piece);
    if (next !== choice) onTryOn(next);
    inspectItem(garments?.[piece] ?? `underwear-${piece}`);
    focusClothingPiece(piece);
  }
  function options(field: "glasses" | "headwear", section: string, icon: Icon): Item[] {
    const defaultOption = CHARACTER_APPEARANCE_OPTIONS[field][0].id;
    const piece = field === "glasses" ? "glasses" : "hat";
    return CHARACTER_APPEARANCE_OPTIONS[field].map(option => ({
      id: `${field}:${option.id}`, label: option.label, section, icon,
      selected: (appearance[field] ?? defaultOption) === option.id,
      preview: option.id !== "none" ? { kind: "outfit", piece,
        choice: { ...choice, appearance: { ...appearance, [field]: option.id } } } : undefined,
      focus: option.id === "none" ? "Face" : piece,
      pieces: option.id === "none" ? undefined : [piece],
      choose: () => onPreviewAccessory(field, { ...choice, appearance: { ...appearance, [field]: option.id } }),
      clear: option.id === defaultOption && (appearance[field] ?? defaultOption) !== defaultOption
        ? next => ({ ...next, appearance: { ...(next.appearance ?? appearance), [field]: defaultOption } }) : undefined,
    }));
  }
  const outfitChoices = character.outfits.filter(item => item.id !== "shop-crew").map(item => {
    const garment = getWardrobeGarment(item.id);
    const preset = garment?.outfit ? garment : undefined;
    const installed = (!preset || Boolean(wardrobeGarmentModelUrl(preset, "garage"))) && (!preset?.nativeRig || dorian);
    return { item, preset, installed };
  });
  const defaultOutfit = outfitChoices.find(option => option.installed)?.item.id;
  const completeOutfits = outfitChoices.map(({ item, preset, installed }): Item => {
    const selected = !choice.rookWardrobe && (dorian || (!wardrobe && !corset && !choice.garments && !choice.removedClothing?.length)) && outfit.id === item.id;
    return {
      id: item.id, label: preset?.label ?? (dorian ? item.id === "race-crew" ? "Race crew" : "Night run" : item.name),
      section: preset?.section ?? (female ? "Dresses" : "Complete outfits"), icon: "outfits",
      description: preset?.outfit?.description ?? (dorian ? "A fitted shirt, trousers, leather belt and shoes. Customize each piece's color."
        : OUTFIT_DESCRIPTIONS[item.id]), pieces: "outfit",
      selected: installed && selected, color: item.jacket, accent: item.trim, focus: preset ? "Full body" : undefined,
      unavailable: installed ? undefined : preset?.nativeRig && !dorian ? "Requires Rook’s original character model" : "Pack not installed",
      remove: selected && preset && !preset.nativeRig ? () => onTryOn(setWardrobeRemoval(choice, "dress", true)) : undefined,
      preview: installed ? { kind: "outfit", choice: outfitChoice(item.id) } : undefined,
      choose: installed ? () => onPreviewOutfit(outfitChoice(item.id)) : undefined,
      clear: defaultOutfit && !wardrobe && outfit.id === item.id && (outfit.id !== defaultOutfit || choice.rookWardrobe)
        ? next => ({ ...next, outfit: defaultOutfit, rookWardrobe: undefined }) : undefined,
    };
  });
  if (female) {
    const tennisDress = "local-tennis-dress", shoes = "local-wave-wedges";
    const installed = [tennisDress, shoes].every(id => {
      const item = getWardrobeGarment(id);
      return item && wardrobeGarmentModelUrl(item, "garage");
    });
    const tennis: CharacterChoice = { ...outfitChoice("dockwear"), garments: { dress: tennisDress, shoes }, removedClothing: ["hat"],
      appearance: { ...appearance, color: "original", accent: undefined } };
    completeOutfits.push({
      id: "court-doubles", label: "Court Doubles", section: "Sport", icon: "outfits", pieces: "outfit", focus: "Full body",
      description: "The fitted tennis dress with Wave Wedge Sandals.",
      selected: garments?.dress === tennisDress && garments.shoes === shoes,
      unavailable: installed ? undefined : "Pack not installed",
      preview: installed ? { kind: "outfit", choice: tennis } : undefined,
      choose: installed ? () => onPreviewOutfit(tennis) : undefined,
    });
  }
  const outfitRemoved = OUTFIT_LAYERS.every(slot => choice.removedClothing?.includes(slot));
  function removeOutfit() {
    onTryOn({ ...choice, removedClothing: [...new Set([...(choice.removedClothing ?? []), ...OUTFIT_LAYERS])] });
    inspectItem(undefined);
    focusView("Full body");
  }

  const originalOutfit = getWardrobeGarment(look.garments?.dress);
  const rookGear = dorian ? rookLayersFor(choice) : undefined;
  if (dorian) {
    for (let number = 1; number <= 7; number++) {
      const code = String(number).padStart(2, "0");
      const id = `rook-medieval:outfit-${code}`;
      const next = rookMedievalOutfit(choice, number);
      const worn = Object.values(next.rookWardrobe?.slots ?? {});
      const installed = worn.includes(id) && worn.every(id => {
        const item = getRookLayer(id);
        return item && rookLayerAvailable(item);
      });
      const selected = Boolean(choice.rookWardrobe && worn.length === Object.keys(rookGear?.slots ?? {}).length
        && worn.every(id => Object.values(rookGear!.slots).includes(id)));
      completeOutfits.push({ id: `rook-set-${code}`, label: getRookLayer(id)?.label ?? `Medieval outfit ${code}`, section: "Medieval outfits", icon: "outfits",
        pieces: "outfit", selected, included: true, focus: "Full body",
        preview: installed ? { kind: "outfit", choice: next } : undefined,
        unavailable: installed ? undefined : "Pack not installed",
        choose: installed && !selected ? () => onTryOn(next) : undefined });
    }
  }

  const allItems: Record<Category, Item[]> = {
    outfits: completeOutfits.slice(),
    saved: [],
    underwear: female ? UNDERWEAR_PIECES.map((item): Item => {
      const revealed = pieces.includes(item) && !garments?.[item];
      return {
        id: `underwear-${item}`, label: item === "briefs" && appearance.briefs_style === "boxer-briefs" ? "Short boxer briefs" : clothingPieceLabel(item), section: "Underwear", icon: "layers",
        description: item === "bra" ? "Can also be worn under the Gothic Underbust Vest." : undefined,
        choose: garments?.[item] ? () => onTryOn(setWardrobeGarment(underwearChoice(item), item)) : undefined,
        focus: item, layer: "Underwear", underwear: item, pieces: [item], included: true,
        preview: { kind: "outfit", choice: setWardrobeGarment(underwearChoice(item), item), piece: item },
        selected: revealed, ...underwearColors(look, item),
        clear: revealed || (item === "bra" && choice.bra !== undefined) ? next => {
          const covered = setWardrobeRemoval(next, "dress", false);
          return item === "bra"
            ? { ...setWardrobeRemoval(setWardrobeRemoval(covered, "top", false), "corset", false), bra: undefined }
            : setWardrobeRemoval(covered, "skirt", false);
        } : undefined,
      };
    }) : [],
    corsets: female ? WARDROBE_CORSETS.map((set): Item => {
      const fit = { set: set.id, shirt: "none", waist: "over" } as const;
      const modelUrl = corsetModelUrl(fit, "garage");
      const installed = Boolean(modelUrl);
      const portrait = corsetModelUrl(fit, "portrait") ?? modelUrl;
      const selected = corset?.set === set.id;
      const underbust = set.id === UNDERBUST_WARDROBE_SET;
      return {
        id: set.id, set: set.id, label: underbust ? "Gothic Underbust Vest" : set.name, section: "Gothic corsets", icon: "corsets",
        preview: installed && portrait ? { kind: "garment", modelUrl: portrait, nodes: ["UNDERBUST_SOURCE_REFIT", "CLOTH_CORSET_OVER", "CLOTH_CORSET_TUCKED"] } : undefined,
        selected, focus: "corset", pieces: ["corset"], layer: GARMENT_LAYERS.top,
        unavailable: installed ? undefined : "Pack not installed",
        description: underbust
          ? (hasTuckedUnderbust()
            ? "Choose Tucked into skirt or Over skirt. The vest replaces the current top and can be worn with a bra."
            : "The rebuilt vest appears in Over skirt. Tucked into skirt uses the original fit. The vest replaces the current top and can be worn with a bra.")
          : undefined,
        choose: installed ? () => tryCorset(set.id) : undefined,
        remove: selected ? () => onTryOn(setWardrobeRemoval(choice, "corset", true)) : undefined,
        clear: choice.wardrobeTrial?.set === set.id
          ? next => ({ ...next, wardrobeTrial: undefined, wardrobeEase: undefined }) : undefined,
      };
    }) : [],
    tops: [], bottoms: [], trousers: [], waistwear: [],
    footwear: female || dorian ? [] : [{ id: "outfit-shoes", label: "Outfit boots", section: "Shoes", icon: "footwear", selected: !removedClothing.includes("shoes"),
      preview: { kind: "outfit", choice: setWardrobeRemoval(choice, "shoes", false), piece: "shoes" },
      pieces: ["shoes"], included: true, layer: "Overwear", focus: "shoes",
      choose: removedClothing.includes("shoes") ? () => onTryOn(setWardrobeRemoval(choice, "shoes", false)) : undefined }],
    headwear: female ? []
      : hasAuthoredMale ? [] : options("headwear", "Hats", "headwear"),
    bows: [],
    glasses: options("glasses", "Glasses", "glasses"),
    harnesses: [], belts: [], ties: [], bracers: [], pouches: [], mantles: [],
    props: [
      { id: "empty-hands", label: "Empty hands", section: "Handheld props", icon: "props", focus: "Hands", selected: !choice.prop, choose: () => onPreviewProp({ ...choice, prop: undefined }) },
      { id: "shop-bag", label: "Shop bag", section: "Handheld props", icon: "props", focus: "bag", description: "Carry a shop bag to use the bag emotes.", pieces: ["bag"], selected: choice.prop === "shop-bag", choose: () => onPreviewProp({ ...choice, prop: "shop-bag" }),
        preview: __CHARACTER_BAG_URL__ ? { kind: "garment", modelUrl: __CHARACTER_BAG_URL__ } : undefined,
        clear: choice.prop ? next => ({ ...next, prop: undefined }) : undefined },
    ],
  };
  if (rookGear) {
    const top = getRookLayer(rookGear.slots.top);
    const topIsCoat = top && rookMenuSlot(top) === "outer";
    const layerChoice = choice.rookWardrobe ? choice : { ...choice, rookWardrobe: rookGear };
    for (const slot of Object.keys(ROOK_LAYER_MENU) as RookLayerPiece["slot"][]) {
      const { category, layer, empty } = ROOK_LAYER_MENU[slot];
      const icon = CATEGORIES.find(row => row.id === category)!.icon;
      const clearSlot = slot === "outer" && topIsCoat ? "top" : slot;
      const current = slot === "top" && topIsCoat ? undefined : rookGear.slots[clearSlot];
      allItems[category].push({ id: `rook-empty:${slot}`, label: empty, section: ROOK_LAYER_LABELS[slot], icon, layer,
        selected: !current, included: true, emptyRookSlot: true, focus: "Full body",
        choose: current ? () => onTryOn(withRookLayer(choice, clearSlot)) : undefined });
      for (const item of rookCatalogPieces.filter(row => rookMenuSlot(row) === slot)) {
        const focus = ROOK_LAYER_FOCUS[item.slot];
        const selected = item.id === rookGear.slots[item.slot];
        const available = rookLayerAvailable(item);
        const trial = selected ? choice : previewRookPiece(layerChoice, item);
        const unavailable = !available ? "Pack not installed" : !trial ? rookLayerRequirement(layerChoice, item) ?? "Pack not installed" : undefined;
        const next = trial ?? choice;
        const dyes = next.rookWardrobe?.dyes ?? rookGear.dyes;
        const dyed = item.channels.map(key => dyes?.[item.id]?.[key]).filter((color): color is string => Boolean(color));
        allItems[category].push({ id: item.id, label: rookPieceName(item), section: rookPieceGroup(item), icon, layer, focus, color: dyed[0], accent: dyed[1],
          selected, unavailable, included: true, rookLayer: item, pieces: [focus],
          preview: available && !selected && item.source === "medieval" && item.url ? { kind: "garment", modelUrl: item.url }
            : unavailable ? undefined : { kind: "outfit", choice: next, piece: focus },
          choose: !selected && !unavailable ? () => onTryOn(next) : undefined,
          remove: selected ? () => onTryOn(withRookLayer(choice, item.slot)) : undefined });
      }
    }
  }
  if (female) for (const item of importedWardrobeItems) {
    if (item.outfit) continue;
    const category = CATEGORIES.find(category => category.id === item.category);
    if (!category) continue;
    const modelUrl = wardrobeGarmentModelUrl(item, "garage");
    if ((item.slot === "pants" || item.dye) && !modelUrl) continue;
    const portrait = wardrobeGarmentModelUrl(item, "portrait");
    const selected = garments?.[item.slot] === item.id;
    const clearGarment = (next: CharacterChoice) => {
      const cleared = setWardrobeGarment(next, item.slot);
      if (selected && item.slot === "pants") return setWardrobeRemoval(cleared, "skirt", true);
      return selected && (item.slot === "top" || item.slot === "skirt") ? setWardrobeRemoval(cleared, item.slot, true) : cleared;
    };
    allItems[category.id].push({
      id: item.id, label: item.label, section: item.section, icon: category.icon, ...item.dye,
      preview: modelUrl && portrait ? { kind: "garment", modelUrl: portrait } : undefined,
      selected, focus: item.piece, pieces: [item.piece],
      layer: item.piece === "armor" ? "Outer" : GARMENT_LAYERS[item.slot],
      unavailable: requiresBonnet && item.slot === "hat" ? "Classic Braid includes its bonnet" : modelUrl ? undefined : "Pack not installed",
      description: item.description,
      choose: modelUrl && !(requiresBonnet && item.slot === "hat") ? () => onTryOn(setWardrobeGarment(
        item.slot === "bra" || item.slot === "briefs" ? underwearChoice(item.slot) : choice, item.slot, item.id)) : undefined,
      remove: selected ? () => onTryOn(item.slot === "dress" || item.slot === "top" || item.slot === "skirt"
        ? setWardrobeRemoval(choice, item.slot, true) : clearGarment(choice)) : undefined,
      clear: choice.garments?.[item.slot] === item.id && !(requiresBonnet && item.slot === "hat") ? clearGarment : undefined,
    });
  }
  if (female) for (const item of villageWardrobeItems) {
    if (item.slot === "bra" || item.slot === "briefs") continue;
    const category = CATEGORIES.find(entry => entry.id === item.category)!;
    const removal = item.id === "village-bodice" ? "corset" : item.slot === "pants" ? "skirt" : item.slot;
    const stock = !wardrobe && !(corset && item.slot === "top") && pieces.includes(item.piece) && !garments?.[item.slot];
    const sharedStock = (item.slot === "shoes" || item.slot === "hat") && pieces.includes(item.piece) && !garments?.[item.slot];
    const selected = garments?.[item.slot] === item.id || stock || sharedStock;
    const modelUrl = wardrobeGarmentModelUrl(item, "garage");
    const installed = Boolean(modelUrl);
    const portrait = wardrobeGarmentModelUrl(item, "portrait") ?? modelUrl;
    allItems[category.id].push({
      id: item.id, label: item.label, section: item.section, icon: category.icon, selected,
      preview: installed && portrait && item.villageNode ? { kind: "garment", modelUrl: portrait, nodes: [item.villageNode] } : undefined,
      pieces: [item.piece], focus: item.piece,
      included: true, layer: GARMENT_LAYERS[item.slot], unavailable: installed ? undefined : "Pack not installed",
      description: requiresBonnet && item.slot === "hat" ? "Included with Classic Braid. Choose another hairstyle to change headwear." : undefined,
      choose: installed && !selected ? () => onTryOn(setWardrobeGarment(choice, item.slot, item.id)) : undefined,
      remove: selected && !(requiresBonnet && item.slot === "hat") ? () => onTryOn(setWardrobeRemoval(choice, removal, true)) : undefined,
    });
  }
  const wearsBonnet = !removedClothing.includes("hat") && (!garments?.hat || garments.hat === "village-bonnet");
  if (female) for (const { category, slot, label, section: defaultSection, focus, layer } of REMOVAL_CARDS) {
    if (outfitRemovals.includes(slot) || (slot === "hat" && requiresBonnet) || (slot === "bonnet-bow" && !wearsBonnet)) continue;
    if (slot === "bracer" && !choice.garments?.bracer) continue;
    const section = slot === "hat" ? getWardrobeGarment(choice.garments?.hat ?? "village-bonnet")?.section ?? defaultSection : defaultSection;
    const name = slot === "hat" && !choice.garments?.hat ? "bonnet" : label;
    const selected = removedClothing.includes(slot);
    const wornInOtherSection = Object.values(garments ?? {}).some(id => {
      const garment = getWardrobeGarment(id);
      return garment?.slot === slot && garment.section !== section;
    });
    const hasBundledLayer = slot === "corset" || slot === "top" || slot === "shoes"
      || slot === "hat" || slot === "bow";
    allItems[category].unshift({
      id: `remove-${slot}`, label: selected ? `Restore ${name}` : `Remove ${name}`, section, focus, layer,
      icon: "remove", selected, description: "",
      choose: () => onTryOn(setWardrobeRemoval(choice, slot, !selected)),
      clear: hasBundledLayer && !selected && !wornInOtherSection && wardrobeRemovalPieces[slot].some(piece => pieces.includes(piece))
        ? next => setWardrobeRemoval(next, slot, true) : undefined,
    });
  }
  function entriesFor(id: Category) {
    return accessories ? allItems[id] : allItems[id].filter(item => entryFor(id, item) === entry);
  }
  const categoryItems = catalogOpen ? entriesFor(category) : [];
  const skirtCatalog = openCategory === "bottoms" && entry === "Outer";
  function collectionFor(id: Category, item: Item) {
    if (id === "bottoms" && item.layer === "Outer") {
      return item.section === "Gothic skirts" || item.section === "Swim cover-ups" ? item.section : "Classic skirts";
    }
    if (id === "headwear") return item.section;
    if (id === "outfits" && female && !item.layer) return item.section;
  }
  // Filter tiles only. Inspectors, camera shortcuts and saved looks need all IDs.
  const curatable = (item: Item) => dorian && (Boolean(item.rookLayer) || item.pieces === "outfit");
  const archived = (item: Item) => curatable(item) && !everyday.has(item.id);
  const shelves = categoryItems.some(curatable);
  const archive = shelves ? categoryItems.filter(archived) : [];
  const showArchive = archiveOpen && archive.length > 0;
  // Put garments together above the removal controls on a small phone.
  const shortList = shelves && !showArchive;
  const items = shortList ? categoryItems.filter(item => !archived(item) || item.selected)
    .sort((a, b) => Number(Boolean(a.emptyRookSlot)) - Number(Boolean(b.emptyRookSlot)))
    : showArchive ? archive : collection ? categoryItems.filter(item => collectionFor(category, item) === collection) : categoryItems;
  const headwearCatalog = openCategory === "headwear";
  const collectionMenu = skirtCatalog || headwearCatalog;
  const collections = headwearCatalog
    ? [...new Set(categoryItems.filter(item => item.icon !== "remove").map(item => item.section))]
    : ["Classic skirts", "Gothic skirts", ...(categoryItems.some(item => item.section === "Swim cover-ups") ? ["Swim cover-ups"] : [])];
  const singleSection = shortList && !directGallery;
  const sections = singleSection ? (items.length ? ["Everyday"] : []) : collection ? [collection] : [...new Set(items.map(item => item.section))];
  const inspected = categoryItems.find(item => item.id === inspectedId);
  const inspectedGear = inspected?.rookLayer;
  const layerNote = inspectedGear && inspected?.selected && !inspected.unavailable && rookGear
    && rookLayerNote(inspectedGear, rookGear.slots);
  const currentGear = inspectedGear && rookLayersFor(equippedChoice).slots;
  const supportingChanges = inspectedGear && currentGear && rookGear
    ? (Object.keys(ROOK_LAYER_LABELS) as RookLayerPiece["slot"][])
      .filter(slot => slot !== inspectedGear.slot && currentGear[slot] !== rookGear.slots[slot])
      .map(slot => {
        const piece = getRookLayer(rookGear.slots[slot] ?? currentGear[slot]);
        return piece && (rookGear.slots[slot] ? "" : "Remove ") + rookPieceName(piece);
      })
      .filter(Boolean)
    : [];
  const underwearColor = inspected?.underwear;
  const underbust = corset?.set === UNDERBUST_WARDROBE_SET && inspected?.set === corset.set;
  const underbustOver = underbust && corset.waist === "over";
  const itemPieces = inspected?.unavailable ? [] : inspected?.pieces === "outfit"
    ? pieces.filter(item => item !== "glasses" && item !== "bag") : inspected?.pieces?.filter(item => pieces.includes(item)) ?? [];

  // A covered base layer can be dyed before it is shown. Other dyes belong to the worn garment.
  const matchesOutfit = inspected?.pieces === "outfit" && inspected.id === (wardrobe?.set ?? outfit.id);
  const colorPiece = underwearColor ?? ((inspected?.selected || matchesOutfit) && !inspected?.unavailable
    ? (itemPieces.includes(piece) ? piece : itemPieces[0]) : undefined);
  const outfitGear = rookGear && inspected?.pieces === "outfit" && inspected.selected && !inspected.unavailable
    ? Object.values(rookGear.slots).map(getRookLayer).filter((row): row is RookLayerPiece => Boolean(row)) : undefined;
  const gearColor = inspected?.selected && !inspected.unavailable
    ? inspected.rookLayer ?? outfitGear?.find(row => row.id === outfitColorId) ?? outfitGear?.[0] : undefined;
  const showingColors = colorOpen && Boolean(gearColor || colorPiece);
  const inspectedSleeves = sleeveSource && (inspected?.id === sleeveSource || (inspected?.selected && inspected.pieces !== "outfit"
    && inspected.pieces?.some(piece => piece === "corset" || piece === "shirt" || piece === "sleeves")));

  function clearSection(next: CharacterChoice) {
    if (category === "props") {
      inspectItem("empty-hands");
      onPreviewProp(next);
      focusView("Hands", accessories);
      return;
    }
    if (accessorySlot) {
      inspectItem(`${accessorySlot}:${CHARACTER_APPEARANCE_OPTIONS[accessorySlot][0].id}`);
      onPreviewAccessory(accessorySlot, next);
      focusView("Face", accessories);
      return;
    }
    inspectItem(undefined);
    if (dorian) onTryOn(next);
    else if (next.appearance !== choice.appearance || next.outfit !== choice.outfit || next.wardrobe !== choice.wardrobe) onChange(next);
    else onTryOn(next);
    inspectWardrobe(categoryFocus[category], accessories);
  }

  function enterLayer(next: ApparelEntry) {
    focusDestination.current = "";
    setEntry(next);
    const direct = dorian && ROOK_DIRECT[next];
    if (direct) {
      setOpenCategory(direct);
      setArchiveOpen(false);
      setCollection(undefined);
      inspectWardrobe(direct === "tops" ? "shirt" : "coat");
    }
  }
  function enterCategory(next: Category, group?: string) {
    setArchiveOpen(false);
    focusDestination.current = "";
    setOpenCategory(next);
    setCollection(group);
    const representative = entriesFor(next).find(item => item.focus && item.icon !== "remove" && (!group || collectionFor(next, item) === group));
    inspectWardrobe(next === "outfits" && entry === "Outfits" ? "Full body" : representative?.focus ?? categoryFocus[next], accessories);
  }
  function closeColors() {
    focusDestination.current = "[data-apparel-open-color]";
    setColorOpen(false);
  }
  function closeDetails(focus = inspected?.focus ?? categoryFocus[category]) {
    focusDestination.current = `[data-wardrobe-item="${inspectedId}"]`;
    inspectItem(undefined);
    inspectWardrobe(focus, accessories);
  }

  function back() {
    if (showingColors) closeColors();
    else if (inspectedId) closeDetails();
    else if (collectionMenu && collection) {
      focusDestination.current = `[data-collection="${collection}"]`;
      setCollection(undefined);
    } else if (openCategory && !directGallery) {
      focusDestination.current = collection ? `[data-collection="${collection}"]` : `[data-category="${openCategory}"]`;
      setCollection(undefined);
      setOpenCategory(undefined);
    } else if (entry) {
      focusDestination.current = `[data-apparel-entry="${entry.toLowerCase()}"]`;
      setOpenCategory(undefined);
      setEntry(undefined);
      focusView("Full body");
    } else return false;
    return true;
  }
  useImperativeHandle(navigation, () => ({ back }));

  const entryLabel = entry && ((dorian && ROOK_ENTRY_LABELS[entry]) || entry);
  const catalogTitle = collection ?? (entry ? categoryLabel(category, entry, dorian) : CATEGORIES.find(item => item.id === category)?.label);
  const parentTitle = showingColors ? inspected!.label : inspected ? catalogTitle
    : collectionMenu && collection ? (headwearCatalog ? "Headwear" : "Skirts") : accessories ? "Accessories" : directGallery ? "Apparel" : entryLabel ?? "Apparel";
  const backArrow = <WardrobeBackArrow parent={parentTitle ?? "Apparel"} onBack={back} />;

  function revealCameraItem(next: Category, item: Item) {
    setArchiveOpen(false);
    if (!accessories) setEntry(entryFor(next, item));
    setOpenCategory(next);
    inspectItem(item.id);
    setCollection(collectionFor(next, item));
  }

  function inspectWornPiece(piece: ClothingPiece) {
    const garment = Object.values(garments ?? {}).map(getWardrobeGarment).find(item => item && !item.nativeRig && item.piece === piece);
    for (const { id } of categories) {
      const item = allItems[id].find(candidate => garment ? candidate.id === garment.id
        : candidate.selected && candidate.icon !== "remove" && candidate.pieces !== "outfit" && candidate.pieces?.includes(piece));
      if (item) {
        revealCameraItem(id, item);
        return;
      }
    }
    // Bundled pieces such as a Gothic skirt or Rook's gloves belong to the outfit card.
    const bundledPiece = originalOutfit?.nativeRig && originalOutfit.pieces?.includes(piece);
    const source = !accessories && (bundledPiece || !ACCESSORY_PIECES.has(piece))
      && allItems.outfits.find(item => item.id === (wardrobe?.set ?? outfit.id));
    if (source) revealCameraItem("outfits", source);
    else inspectItem(undefined);
  }

  function selectWornPiece(piece: ClothingPiece) {
    focusClothingPiece(piece);
    inspectWornPiece(piece);
  }

  function selectCameraView(view: typeof CHARACTER_CAMERAS[number]) {
    focusView(view);
    if (view === "Full body") {
      if (accessories) { inspectItem(undefined); return; }
      const dress = getWardrobeGarment(garments?.dress);
      const worn = completeOutfits.find(item => item.selected) ?? allItems.outfits.find(item => item.id === dress?.id);
      if (worn) revealCameraItem("outfits", worn);
      else if (dress) inspectWornPiece(dress.piece);
      else inspectItem(undefined);
      return;
    }
    const targets: ClothingPiece[] = view === "Face" ? ["glasses", "hat"] : ["bag", "bracer", "gloves"];
    const worn = targets.find(item => pieces.includes(item));
    if (worn) inspectWornPiece(worn);
    else inspectItem(undefined);
  }

  function controls(title: string, children: ReactNode, columns?: number) {
    return <section className="dressing-layer-group" aria-label={title}><h3>{title}</h3><div className="dressing-layer-options" data-controller-row data-controller-columns={columns}>{children}</div></section>;
  }

  function restorePreviewFocus(control: HTMLButtonElement) {
    if (document.activeElement !== control) return;
    const next = inspected
      ? detailsRef.current?.querySelector<HTMLElement>("[data-apparel-title]")
      : catalogOpen
        ? catalogRef.current?.querySelector<HTMLElement>("[data-apparel-title]")
        : categoryRef.current?.querySelector<HTMLElement>("[data-apparel-entry], [data-category]");
    next?.focus({ preventScroll: true });
  }

  const previewActions = (onDiscardPreview || skirtCatalog) && (
    <div className="dressing-preview-actions wardrobe-item-actions" data-controller-row>
      <button type="button" className="menu-control" data-equip-outfit title={equipPreview?.hint}
        disabled={!equipPreview || equipPreview.disabled || Boolean(inspected?.unavailable)} onClick={event => {
          equipPreview?.onEquip();
          restorePreviewFocus(event.currentTarget);
        }}>{equipPreview?.label ?? "Equip"}</button>
      <button type="button" className="menu-control" data-discard-outfit-preview
        data-restore-equipped={skirtCatalog && !inspected || undefined} disabled={!onDiscardPreview} onClick={event => {
          onDiscardPreview?.();
          if (inspected) closeDetails();
          else restorePreviewFocus(event.currentTarget);
        }}>Discard</button>
      {onDiscardPreview && (equipPreview?.hint || !equipPreview) && <small className="dressing-note">
        {equipPreview?.hint ?? "Fitting preview. Use Saved outfits to keep your custom combination."}
      </small>}
    </div>
  );
  function renderItem(item: Item) {
    return <GameButton key={item.id} variant="custom" pressFeedback data-wardrobe-item={item.id}
      data-inspected={inspected?.id === item.id || undefined} data-unavailable={item.unavailable ? true : undefined}
      className="dressing-item menu-control chamfered-frame" aria-description={item.unavailable} aria-pressed={item.selected ?? false}
      aria-controls={detailsId} onPress={() => {
        focusDestination.current = "[data-apparel-title]";
        inspectItem(item.id);
        item.choose?.();
        inspectWardrobe(item.focus ?? categoryFocus[category], accessories);
      }}>
      <span className="dressing-item-art" style={{ "--item-color": item.color ?? "var(--app-muted)", "--item-accent": item.accent ?? item.color ?? "var(--app-accent)" } as CSSProperties}>
        <ApparelItemArt item={item} look={look}><WardrobeIcon name={item.emptyRookSlot ? "remove" : item.icon} /></ApparelItemArt>
        {item.selected && <span className="dressing-item-check" aria-hidden="true">✓</span>}
      </span>
      <span className="dressing-item-copy">
        <span className="dressing-item-name">{item.label}{!showArchive && archived(item) && " · Archived"}</span>
      </span>
    </GameButton>;
  }

  function navigationTile(label: string, image: ReactNode, target: { entry: ApparelEntry } | { category: Category; group?: string }) {
    const isEntry = "entry" in target;
    return <GameButton key={label} variant="custom" pressFeedback className="apparel-tile chamfered-frame menu-control"
      data-category={isEntry ? undefined : target.category} data-apparel-entry={isEntry ? target.entry.toLowerCase() : undefined}
      data-collection={isEntry ? undefined : target.group}
      aria-label={label} onPress={() => isEntry ? enterLayer(target.entry) : enterCategory(target.category, target.group)}>
      <span className="apparel-tile-art">{image}</span>
      <span className="apparel-tile-name">{label}</span>
    </GameButton>;
  }

  // Category artwork is independent of the equipped outfit. Item and saved
  // previews below still show exactly what the player is about to try on.
  function originalArt(piece?: ClothingPiece) {
    const sample = outfitChoices.find(({ preset, installed }) => installed && preset?.nativeRig && (!piece || preset.pieces?.includes(piece)));
    if (!sample) return null;
    return <WardrobeThumbnail preview={{ kind: "outfit", choice: outfitChoice(sample.item.id), piece }}><WardrobeIcon name="outfits" /></WardrobeThumbnail>;
  }

  function categoryTile(id: Category, icon: Icon, candidates: Item[], label: string, group?: string) {
    const hasArt = (item: Item) => Boolean(apparelGarmentArt(item.id) || item.preview);
    const sample = candidates.find(item => item.selected && hasArt(item)) ?? candidates.find(hasArt);
    const original = dorian && !accessories && (id === "outfits" || id === "tops" || id === "trousers" || id === "footwear")
      ? originalArt(id === "tops" ? "shirt" : id === "trousers" ? "pants" : id === "footwear" ? "shoes" : entry === "Overwear" ? "coat" : undefined)
      : null;
    const image = original ?? (sample ? <ApparelItemArt item={sample} look={look}><WardrobeIcon name={icon} /></ApparelItemArt> : <WardrobeIcon name={icon} />);
    return navigationTile(label, image, { category: id, group });
  }

  function layerArt(key: ApparelEntry) {
    const src = dorian ? rookLayerArt[key] : apparelLayerArt[key];
    if (!src) return <WardrobeIcon name="outfits" />;
    return <img src={src} loading="lazy" decoding="async" alt="" draggable={false} />;
  }

  return <>
    <aside data-wardrobe-focus-group="content" data-dressing-section={accessories ? "accessories" : "apparel"}
      className="dressing-wardrobe" aria-label={accessories ? "Accessories" : "Apparel"} hidden={Boolean(inspected)}>
      <div className="dressing-browser">
        <nav ref={categoryRef} className="dressing-categories" aria-label={accessories ? "Accessory categories" : entry ?? "Apparel layers"} hidden={catalogOpen}>
          {!catalogOpen && <>
            <AppearanceHeading title={entryLabel ?? (accessories ? "Accessories" : "Apparel")} section="apparel"
              parent={entry ? "Apparel" : "Garage"} onBack={entry ? back : onRootBack} />
            {!entry && !accessories && choice.id === ROOK_ID && __ROOK_DORIAN_ENABLED__ && !dorian &&
              <p className="dressing-note" role="status">The backup character model is in use. Rook’s original clothing requires his native model.</p>}
            <div className="dressing-category-grid apparel-grid" data-rook-layers={dorian && !accessories && !entry || undefined} data-controller-row data-controller-columns="auto">
              {accessories ? categories.map(({ id, icon, label }) => allItems[id].length > 0 && categoryTile(id, icon, allItems[id], label))
              : entry ? categories.map(({ id, icon }) => {
                const candidates = entriesFor(id);
                if (id === "saved" ? entry !== "Outfits" : !candidates.length) return null;
                if (id === "outfits" && entry === "Outfits" && female) {
                  return [...new Set(candidates.map(item => item.section))].map(group =>
                    categoryTile(id, icon, candidates.filter(item => item.section === group), group, group));
                }
                if (id === "saved") return navigationTile("Saved outfits", layerArt("Outfits"), { category: id });
                return categoryTile(id, icon, candidates, categoryLabel(id, entry, dorian));
              }) : (["Outfits", ...LAYERS] as const).filter(option => option === "Outfits" || categories.some(({ id }) =>
                allItems[id].some(item => entryFor(id, item) === option))).map(option =>
                  navigationTile((dorian && ROOK_ENTRY_LABELS[option]) || option, layerArt(option), { entry: option }))}
            </div>
          </>}
        </nav>
      <section ref={catalogRef} className="dressing-catalog" id={catalogId} aria-label={catalogTitle} hidden={!catalogOpen}>
        {catalogOpen && <AppearanceHeading section="apparel" title={catalogTitle ?? "Apparel"} parent={parentTitle} onBack={back} />}
        <div className="apparel-catalog-scroll" key={collection ?? category}>
        {category === "saved" && catalogOpen ? <SavedOutfits choice={choice} equippedChoice={equippedChoice} onTryOn={onLoad} onEndPreview={onEndPreview} equipPreview={equipPreview} clearPreview /> : catalogOpen && <>
        {shelves && <div className="dressing-layer-options rook-collection" role="group" aria-label="Wardrobe collection" data-controller-row data-controller-columns="2">
          <button type="button" className="menu-control" data-rook-everyday aria-pressed={!showArchive}
            onClick={() => setArchiveOpen(false)}>Everyday</button>
          <button type="button" className="menu-control" data-rook-archive aria-pressed={showArchive}
            disabled={!archive.length} onClick={() => setArchiveOpen(true)}>Archive ({archive.length})</button>
        </div>}
        {shortList && !items.some(curatable) &&
          <p className="dressing-note">Open Archive to try pieces and keep your favorites.</p>}
        {skirtCatalog && <div className="apparel-skirt-actions" data-controller-row data-controller-columns="2">
          <button type="button" className="menu-control" data-wardrobe-item="remove-skirt"
            disabled={!pieces.some(piece => piece === "skirt" || piece === "underskirt" || piece === "dress" || piece === "shorts")} onClick={() => {
              onTryOn(setWardrobeRemoval(choice, "skirt", true));
              focusClothingPiece("skirt");
            }}>Remove skirt</button>
        </div>}
        {collectionMenu && !collection && <div className="dressing-category-grid apparel-grid" data-controller-row data-controller-columns="2">
          {collections.map(group =>
            categoryTile(category, headwearCatalog ? "headwear" : "skirts", items.filter(item => collectionFor(category, item) === group), group, group))}
        </div>}
        {(!collectionMenu || collection) && sections.map(section => {
          const listed = collection || singleSection ? items : items.filter(item => item.section === section);
          const cleared = skirtCatalog ? choice : listed.reduce((next, item) => item.clear?.(next) ?? next, choice);
          return <section className="dressing-section" key={section} aria-label={section}>
            {!collection && entry && (directGallery || sections.length > 1) && section !== categoryLabel(category, entry, dorian) && <h4 className="apparel-collection-title">{section}</h4>}
            <div className="dressing-items" data-controller-row data-controller-columns="2">
              {listed.filter(item => item.icon !== "remove").map(renderItem)}
            </div>
            {!skirtCatalog && !listed.every(item => item.rookLayer || item.emptyRookSlot) && <div className="dressing-section-heading apparel-item-actions" data-controller-row>
              <button type="button" className="dressing-section-clear menu-control" data-clear-section
                aria-label={`Clear ${section}`} disabled={cleared === choice} onClick={event => {
                  const firstItem = event.currentTarget.closest("section")?.querySelector<HTMLButtonElement>("[data-wardrobe-item]:not([data-unavailable])");
                  const target = firstItem ?? catalogRef.current?.querySelector("[data-apparel-title]");
                  if (target instanceof HTMLElement) target.focus({ preventScroll: true });
                  clearSection(cleared);
                }}>Clear</button>
              {listed.filter(item => item.icon === "remove").map(item =>
                <button key={item.id} type="button" className="menu-control" data-wardrobe-item={item.id} onClick={() => {
                  item.choose?.();
                  inspectWardrobe(item.focus ?? categoryFocus[category], accessories);
                }}>{item.label}</button>)}
            </div>}
          </section>;
        })}
        {female && catalogOpen && entry === "Middle" && category === "tops" && <WardrobePackPicker />}
        {entry === "Outfits" && category === "outfits" && female && <div className="dressing-layer-options" data-controller-row>
          <button type="button" className="menu-control" data-remove-outfit disabled={outfitRemoved} onClick={removeOutfit}>Remove outfit</button>
        </div>}
        {category === "underwear" &&
          <div className="dressing-layer-options" role="group" aria-label="Underwear preview" data-controller-row>
            <button type="button" className="menu-control" data-wardrobe-remove="top" disabled={!pieces.some(piece =>
              ["corset", "shirt", "dress", "armor"].includes(piece))} onClick={() => revealUnderwear("bra")}>Remove tops</button>
            {sleeveSource && sleeveToggle}
            <button type="button" className="menu-control" data-wardrobe-remove="bottom" disabled={pieces.includes("briefs") && !pieces.includes("underskirt")} onClick={() => revealUnderwear("briefs")}>Remove skirt / pants</button>
          </div>}
        {(category === "corsets" || category === "tops") && sleeveSource &&
          <div className="dressing-layer-options" role="group" aria-label="Sleeve controls" data-controller-row>{sleeveToggle}</div>}
        {!shelves && !items.length && <p className="dressing-empty" role="status">No separate pieces for this character yet.</p>}
        </>}
        </div>
      </section>
      </div>
      {!inspected && category !== "saved" && previewActions}
    </aside>
    <div className="dressing-camera-block">
      <FittingAngleRail>
        <FittingCameraSelect views={CHARACTER_CAMERAS} view={camera} onViewChange={selectCameraView}
          allowReselect clothing={{ worn: pieces, onSelect: selectWornPiece }} />
      </FittingAngleRail>
    </div>
    <aside data-wardrobe-focus-group="content" ref={detailsRef} className="dressing-details" id={detailsId}
      data-detail-page={showingColors ? "color" : "item"} aria-label={showingColors ? "Item color" : "Item details"} hidden={!inspected}
      onKeyDown={event => {
        // Native pickers consume Escape while open. The shared menu leaves inputs alone when focus returns.
        if (showingColors && event.key === "Escape" && !event.defaultPrevented && event.target instanceof window.HTMLInputElement
          && event.target.type === "color") {
          event.preventDefault();
          closeColors();
        }
      }}>
      {inspected && <>
        <header className="appearance-heading dressing-catalog-heading apparel-detail-heading">
          {backArrow}
          {apparelGarmentArt(inspected.id) && <span className="apparel-detail-image">
            <ApparelItemArt item={inspected} look={look}><WardrobeIcon name={inspected.icon} /></ApparelItemArt>
          </span>}
          <div>
            <h2 data-apparel-title tabIndex={-1}>{showingColors ? "Color" : inspected.label}</h2>
            {showingColors && <small>{gearColor ? rookPieceName(gearColor) : inspected.label}{!gearColor && inspected.pieces === "outfit" && colorPiece && ` · ${clothingPieceLabel(colorPiece)}`}</small>}
          </div>
        </header>
        <div className="apparel-detail-scroll" key={showingColors ? "color" : "item"}>
          {showingColors && gearColor ? <RookLayerColorToolbar key={gearColor.id} choice={choice} item={gearColor} onChange={onTryOn} />
            : showingColors && colorPiece ? <ClothingColorToolbar key={`${inspected.id}:${colorPiece}`} choice={choice} piece={colorPiece}
              onChange={category === "props" ? onPreviewProp : accessorySlot ? next => onPreviewAccessory(accessorySlot, next) : onColors} /> : <>
            {layerNote && <p className="dressing-note" data-rook-layer-note>{layerNote}</p>}
            {gearColor ? <button type="button" className="menu-control apparel-color-entry" data-apparel-open-color
              onClick={() => { focusDestination.current = "[data-color-channel][aria-pressed=true]"; setColorOpen(true); }}>Color</button>
              : !inspected.rookLayer && !outfitGear && colorPiece && <ClothingColorEntry choice={choice} piece={colorPiece} onOpen={() => {
                focusDestination.current = "[data-color-channel][aria-pressed=true]";
                setColorOpen(true);
              }} />}
            {underbustOver && !hasUnderbustCut(corset.cut) &&
              <p className="dressing-note" role="status">This vest cut is missing. Pull the wardrobe models with Git LFS and restart Avensky.</p>}
            {inspected.unavailable && <p className="dressing-note">{inspected.unavailable}</p>}
            {supportingChanges.length > 0 && <p className="dressing-note">Also in this preview · {supportingChanges.join(", ")}</p>}
            {curatable(inspected) && <>
              <div className="dressing-layer-options" data-controller-row>
                <button type="button" className="menu-control" data-rook-move
                  disabled={Boolean(archived(inspected) && inspected.unavailable)}
                  onClick={() => toggle(inspected.id)}>
                  {archived(inspected) ? "Keep in Everyday" : "Move to Archive"}
                </button>
              </div>
              <p className="dressing-note" role="status">
                {temporary ? "Storage unavailable. Changes last until you leave this tab."
                  : "On this device only. Equipped and saved looks stay unchanged."}
              </p>
            </>}
            {inspected.remove && <div className="dressing-layer-options" data-controller-row>
              {inspectedGear && (inspectedGear.slot === "top" || inspectedGear.slot === "outer")
                && rookGear?.slots.top && rookGear.slots.outer &&
                <button type="button" className="menu-control" data-wear-separately
                  onClick={() => onTryOn(withRookLayer(choice, inspectedGear.slot === "top" ? "outer" : "top"))}>
                  {inspectedGear.slot === "top" ? "Wear without outerwear" : "Wear without shirt"}
                </button>}
              <button type="button" className="menu-control" data-remove-try-on onClick={() => {
                inspected.remove?.();
                closeDetails();
              }}>{inspectedGear ? "Remove " + rookPieceName(inspectedGear).split(" · ")[0].toLowerCase()
                : inspected.focus === "shirt" || inspected.focus === "armor" ? "Remove top" : inspected.focus === "corset" ? "Remove corset" : inspected.focus === "skirt" ? "Remove skirt" : inspected.included ? "Remove piece" : inspected.focus === "dress" || inspected.pieces === "outfit" ? "Remove dress" : "Remove piece"}</button>
            </div>}
            {(underwearColor === "bra" || underbust) && <div data-controller-row>
              <button type="button" className="menu-control" data-wardrobe-toggle="bra" disabled={!canWearBra}
                onClick={() => onTryOn({ ...choice, bra: !pieces.includes("bra") })}>
                {pieces.includes("bra") ? "Remove bra" : "Put on bra"}
              </button>
            </div>}
            {(underwearColor === "bra" || underbust) && controls("Bra style", ([undefined, "push-up"] as const).map(style =>
              <button key={style ?? "classic"} type="button" className="menu-control" disabled={!canWearBra}
                aria-pressed={pieces.includes("bra") && appearance.bra_style === style} onClick={() => {
                  onTryOn({ ...setWardrobeGarment(choice, "bra"), bra: true, appearance: { ...appearance, bra_style: style } });
                }}>{style === "push-up" ? "Push-up" : "Classic"}</button>), 2)}
            {underwearColor === "briefs" && controls("Briefs style", (["briefs", "boxer-briefs"] as const).map(style =>
              <button key={style} type="button" className="menu-control"
                aria-pressed={(appearance.briefs_style ?? "briefs") === style} onClick={() => {
                  onTryOn({ ...setWardrobeGarment(choice, "briefs"), appearance: { ...appearance, briefs_style: style === "briefs" ? undefined : style } });
                }}>{style === "briefs" ? "V-cut briefs" : "Short boxer briefs"}</button>), 2)}
            {inspectedSleeves && <div data-controller-row>{sleeveToggle}</div>}
            {outfitGear && outfitGear.length > 0 && controls("Outfit pieces", outfitGear.map(row => <button key={row.id}
              type="button" className="menu-control" data-rook-outfit-piece={row.id} onClick={() => {
                setOutfitColorId(row.id); focusClothingPiece(ROOK_LAYER_FOCUS[row.slot]); setColorOpen(true);
              }}>{rookPieceName(row)}</button>), 2)}
            {!outfitGear && inspected.pieces === "outfit" && itemPieces.length > 0 && controls("Outfit pieces", itemPieces.map(item => <button key={item} type="button" className="menu-control"
              data-dressing-piece={item} aria-pressed={camera === "Selected item" && selectedPiece === item} onClick={() => selectWornPiece(item)}>
              {dorian && item === "collar" ? "Tie" : clothingPieceLabel(item)}</button>), 2)}
            {waistSelection && inspected.set === waistSelection.set && !inspected.unavailable &&
              controls("Waist layering", WARDROBE_WAIST_OPTIONS.map(({ waist, ease, label }) => <button key={label} type="button" className="menu-control"
                aria-pressed={waistSelection.waist === waist && overEase === ease}
                onClick={() => {
                  const next = withWardrobeWaist(choice, waist, ease);
                  if (ease) onTryOn(next);
                  else onChange(next);
                  focusClothingPiece("corset");
                }}>{label}</button>), 2)}
            {underbustOver && (hasUnderbustCut("original") || corset.cut === "original") &&
              controls("Vest cut", ([undefined, "original"] as const).map(cut => <button key={cut ?? "restored"} type="button" className="menu-control"
                aria-pressed={corset.cut === cut} onClick={() => {
                  if (corset.cut !== cut) onTryOn({ ...choice, wardrobeTrial: { ...corset, cut } });
                }}>{cut === "original" ? "Original Cut" : "Restored Cut"}</button>), 2)}
            <details className="apparel-item-info" data-controller-row>
              <summary>Item information</summary>
              {inspected.description && <p className="dressing-item-description">{inspected.description}</p>}
              <dl><dt>Price</dt><dd>{inspected.unavailable ? "Not listed" : inspected.included ? "Included" : "0 credits"}</dd>
                <dt>Item ID</dt><dd className="dressing-item-id">{inspected.id}</dd>
                {inspected.layer && <><dt>Layer</dt><dd>{inspectedGear ? ROOK_LAYER_LABELS[rookMenuSlot(inspectedGear)] : inspected.layer}</dd></>}</dl>
            </details>
          </>}
        </div>
        {(category === "props" || accessorySlot) && itemActions ? <ItemPreviewActions onEquip={itemActions.onEquip && (() => {
          itemActions.onEquip?.();
          closeDetails();
        })} onDiscard={() => {
          const equippedPieces = wornClothing(equippedChoice);
          closeDetails(category === "props" ? equippedChoice.prop ? "bag" : "Hands"
            : accessorySlot === "glasses" ? equippedPieces.includes("glasses") ? "glasses" : "Face"
            : equippedPieces.includes("hat") ? "hat" : "Face");
        }} /> : previewActions}
      </>}
    </aside>
  </>;
}
