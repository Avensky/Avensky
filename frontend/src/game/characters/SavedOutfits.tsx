import { rookPieceName } from "./rookWardrobeLabels";
import { ROOK_LAYER_PIECES, rookLayersFor } from "./rookWardrobe";
import { useScreenNotice } from "../../components/menus/useScreenNotice";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { requestSocial } from "../../net/socialClient";
import { canEditCharacter, useUIStore } from "../../store/menus/uiStore";
import { useSocialStore } from "../../store/social/socialStore";
import { characterAppearance, characterLook, type CharacterChoice } from "./characterCatalog";
import { clothingPieceLabel, wornClothing } from "./clothingPieces";
import { resolveCharacterWardrobe, wardrobeOverEase, WARDROBE_CORSETS, WARDROBE_WAIST_OPTIONS } from "./wardrobe";
import { getWardrobeGarment, visibleWardrobeGarments } from "./wardrobeGarments";
import { LOCAL_OUTFITS_KEY, OUTFIT_NAME_CONFLICT, readLocalOutfits, writeLocalOutfit } from "./localOutfits";
import { restoreLocalOutfitHair, localOutfitHairLabel } from "./fittedWardrobe/localOutfitHair";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { WardrobeThumbnail } from "./WardrobeThumbnail";
import "./savedOutfits.css";

const MAX_OUTFITS = 24;
const MAX_NAME_LENGTH = 48;

function outfitForCharacter(outfit: CharacterChoice, wearer: CharacterChoice): CharacterChoice {
  const preview = { ...outfit };
  if (outfit.identity !== wearer.identity) preview.identity = wearer.identity;
  if (outfit.driver_id !== wearer.driver_id) preview.driver_id = wearer.driver_id;
  // Older saves can be just an outfit ID, with no appearance of their own.
  if (!outfit.appearance && wearer.appearance) preview.appearance = wearer.appearance;
  else if (outfit.appearance && outfit.appearance.personality !== wearer.appearance?.personality) {
    preview.appearance = { ...outfit.appearance, personality: wearer.appearance?.personality };
  }
  return preview;
}

function outfitDetails(choice: CharacterChoice) {
  if (choice.rookWardrobe) {
    const ids = Object.values(rookLayersFor(choice).slots);
    return ROOK_LAYER_PIECES.filter(item => ids.includes(item.id)).map(rookPieceName).join(" · ") || "No clothing equipped";
  }
  const visiblePieces = wornClothing(choice);
  const wardrobe = visiblePieces.includes("corset") ? resolveCharacterWardrobe(choice) : undefined;
  const corset = WARDROBE_CORSETS.find(item => item.id === wardrobe?.set);
  const pieces = Object.values(visibleWardrobeGarments(choice) ?? {}).flatMap(id => {
    const garment = getWardrobeGarment(id);
    return garment ? [garment.label] : [];
  });
  if (corset) pieces.unshift(corset.name);
  const ease = wardrobeOverEase(choice);
  const fit = WARDROBE_WAIST_OPTIONS.find(item => item.waist === wardrobe?.waist && item.ease === ease);
  if (fit) pieces.push(fit.label);
  if (pieces.length) return pieces.join(" · ");
  return choice.removedClothing?.length
    ? visiblePieces.map(clothingPieceLabel).join(" · ")
    : characterLook(choice)?.outfit.name;
}

// Device and profile records can have different key order and omit default fields.
function outfitSignature(choice: CharacterChoice) {
  return JSON.stringify([choice.id, choice.outfit, choice.wardrobe, choice.wardrobeTrial, choice.wardrobeEase ?? 0,
    choice.garments ?? {}, choice.rookWardrobe, (choice.removedClothing ?? []).slice().sort(), choice.bra, choice.prop, characterAppearance(choice)],
    (_key, value) => value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
}

type SavedOutfitsProps = {
  choice: CharacterChoice;
  equippedChoice?: CharacterChoice;
  equipPreview?: { disabled: boolean; label?: string; hint?: string; onEquip: () => void };
  onTryOn: (choice: CharacterChoice) => void;
  onEndPreview?: () => void;
  clearPreview?: boolean;
};

export function SavedOutfits({ choice, equippedChoice, equipPreview, onTryOn, onEndPreview, clearPreview }: SavedOutfitsProps) {
  const editingAllowed = useUIStore(canEditCharacter);
  const owner = useSocialStore(({ view }) => view?.profile.progression ? view.profile.id : undefined);
  const profileOutfits = useSocialStore(state => state.view ? state.view.profile.progression?.character_outfits : state.cachedCosmetics?.character_outfits);
  const [localOutfits, setLocalOutfits] = useState(readLocalOutfits);
  const [source, setSource] = useState<"device" | "profile">(() =>
    Object.values(localOutfits).some(item => item.id === choice.id) || !Object.values(profileOutfits ?? {}).some(item => item.id === choice.id)
      ? "device" : "profile");
  const records = source === "device" ? localOutfits : profileOutfits;
  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key === null || event.key === LOCAL_OUTFITS_KEY) setLocalOutfits(readLocalOutfits());
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const setMessage = useScreenNotice();
  const requestPending = useRef(false);
  const [manage, setManage] = useState(false);
  const manageId = useId();
  const [selected, setSelected] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const entries = Object.entries(records ?? {});
  const looks = entries.filter(([, outfit]) => outfit.id === choice.id).sort(([a], [b]) => a.localeCompare(b));
  const trimmedName = name.trim();
  const existing = records && Object.hasOwn(records, trimmedName) ? records[trimmedName] : undefined;
  const saveProblem = Array.from(trimmedName).length > MAX_NAME_LENGTH || /\p{Cc}/u.test(trimmedName)
    ? "Use up to 48 characters and leave out line breaks."
    : existing && existing.id !== choice.id
      ? OUTFIT_NAME_CONFLICT
      : !existing && entries.length >= MAX_OUTFITS
        ? "Delete a saved outfit to make room for another."
        : "";

  function deviceWriteFailed(error: unknown, fallback: string) {
    setLocalOutfits(readLocalOutfits());
    setMessage(error instanceof Error && error.message === OUTFIT_NAME_CONFLICT ? OUTFIT_NAME_CONFLICT : fallback);
  }

  function saveDeviceCopy(name: string, outfit: CharacterChoice) {
    if (!canEditCharacter()) return;
    if (Object.hasOwn(localOutfits, name)) {
      setMessage(`A device outfit named ${name} already exists. Use This device to update it.`);
      return;
    }
    if (Object.keys(localOutfits).length >= MAX_OUTFITS) {
      setMessage("Delete a device outfit to make room for a copy.");
      return;
    }
    try {
      setLocalOutfits(writeLocalOutfit(name, outfit));
      setMessage(`Copied ${name} to this device.`);
    } catch (error) {
      deviceWriteFailed(error, "Browser storage could not save the copy.");
    }
  }

  async function changeOutfits(action: "character_outfit_save" | "character_outfit_delete", name: string, character?: CharacterChoice) {
    if (!canEditCharacter()) return;
    if (source === "device") {
      try {
        setLocalOutfits(writeLocalOutfit(name, character));
        if (!character) setName(current => current.trim() === name ? "" : current);
        setMessage(character ? `Saved ${name} on this device.` : `Deleted ${name} from this device.`);
      } catch (error) {
        deviceWriteFailed(error, "Browser storage could not update your outfits.");
      }
      return;
    }
    if (requestPending.current || !owner || useSocialStore.getState().view?.profile.id !== owner) return;
    requestPending.current = true;
    setPending(true);
    setMessage("Updating saved outfits…");
    try {
      const result = await requestSocial(action, character ? { name, character } : { name });
      const outfits = result.character_outfits;
      if (!outfits || typeof outfits !== "object" || Array.isArray(outfits)) {
        throw new Error("The server did not confirm the saved outfits.");
      }
      useSocialStore.getState().acknowledgeProgression(owner, progression => ({
        ...progression, character_outfits: outfits as Record<string, CharacterChoice>,
      }), result);
      if (useSocialStore.getState().view?.profile.id === owner) {
        if (!character) setName(current => current.trim() === name ? "" : current);
        setMessage(character ? `Saved ${name}.` : `Deleted ${name}.`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not change the saved outfits.");
    } finally {
      requestPending.current = false;
      setPending(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (trimmedName && !saveProblem) void changeOutfits("character_outfit_save", trimmedName, choice);
  }

  const profileReadOnly = source === "profile" && !owner;
  const readOnly = !editingAllowed || profileReadOnly;

  const equipped = equippedChoice && outfitSignature(equippedChoice);
  const preview = onEndPreview && outfitSignature(choice);
  const cards = looks.map(([outfitName, outfit]) => {
    const savedLook = outfitForCharacter(source === "device" ? restoreLocalOutfitHair(outfit) : outfit, equippedChoice ?? choice);
    const signature = outfitSignature(savedLook);
    return { outfitName, savedLook, signature, worn: signature === equipped,
      details: [outfitDetails(outfit), source === "device" && localOutfitHairLabel(outfit)].filter(Boolean).join(" · ") };
  });
  const active = cards.find(card => card.signature === preview && card.outfitName === selected)
    ?? cards.find(card => card.signature === preview);
  const manageOpen = manage || !cards.length;

  function endPreview() {
    onEndPreview?.();
    setName("");
    setSelected("");
    setMessage("");
    list.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  return <div className="saved-outfits">
    <div className="saved-outfit-sources" role="group" aria-label="Outfit storage" data-controller-row>
      {(["device", "profile"] as const).map(location => <button key={location} type="button" className="menu-control"
        aria-pressed={source === location} disabled={pending} onClick={() => {
          if (location !== source) { setSource(location); setName(""); setSelected(""); }
          setMessage("");
        }}>{location === "device" ? "This device" : "Profile"}</button>)}
    </div>
    {cards.length ? <div ref={list} className="saved-outfit-list" role="group" aria-label="Saved outfits" data-controller-row data-controller-columns="auto">
      {cards.map(card => <button key={card.outfitName} type="button" className="menu-control saved-outfit-preview chamfered-frame"
        aria-label={card.outfitName} aria-description={[card.worn && "Equipped", card.details].filter(Boolean).join(". ")}
        aria-pressed={active === card} disabled={!editingAllowed} onClick={() => {
          if (!canEditCharacter()) return;
          onTryOn(card.savedLook);
          setName(card.outfitName);
          setSelected(card.outfitName);
          setMessage(`Previewing ${card.outfitName}.`);
        }}>
        <WardrobeThumbnail preview={{ kind: "outfit", choice: card.savedLook, tall: true }}><MenuIcon name="wardrobe" /></WardrobeThumbnail>
        {card.worn && <span className="saved-outfit-equipped" aria-hidden="true" title="Equipped">✓</span>}
        <strong>{card.outfitName}</strong>
      </button>)}
    </div> : <p className="dressing-empty">No saved outfits for this character.</p>}
    <div className="saved-outfit-actions" data-controller-row>
      {(onEndPreview || clearPreview) && <button type="button" className="menu-control"
        aria-label={clearPreview ? "Clear saved outfit preview" : undefined} data-clear-section={clearPreview || undefined}
        disabled={!onEndPreview} onClick={endPreview}>Return to equipped</button>}
      {equippedChoice && cards.length > 0 && <button type="button" className="menu-control saved-outfit-wear"
        data-equip-outfit title={equipPreview?.hint} disabled={!equipPreview || equipPreview.disabled || !active || active.worn}
        onClick={equipPreview?.onEquip}>{equipPreview?.label ?? "Wear outfit"}</button>}
    </div>
    {active && equipPreview?.label && <p className="saved-outfit-message" role="status">{equipPreview.hint}</p>}
    {profileReadOnly && <p className="saved-outfit-message">Connect your profile to change profile saves. Cached outfits can still be tried on.</p>}
    {cards.length > 0 && <div data-controller-row><button className="menu-control saved-outfit-manage-toggle" type="button"
      aria-expanded={manageOpen} aria-controls={manageId} onClick={() => setManage(!manageOpen)}>Manage outfits</button></div>}
    <div id={manageId} hidden={!manageOpen}>
      <form className="saved-outfit-form" aria-label="Save current outfit" onSubmit={save}
        hidden={pending} aria-busy={pending} style={pending ? { display: "none" } : undefined}>
        <label data-controller-row>Outfit name
          <input className="menu-control" value={name} maxLength={MAX_NAME_LENGTH * 2} autoComplete="off"
            onChange={event => { setName(event.target.value); setMessage(""); }} />
        </label>
        <div data-controller-row>
          <button type="submit" className="menu-control" disabled={readOnly || pending || !trimmedName || Boolean(saveProblem)}>
            {existing?.id === choice.id ? "Update outfit" : "Save outfit"}
          </button>
          {source === "profile" && existing?.id === choice.id && <button type="button" className="menu-control" disabled={pending || !editingAllowed}
            onClick={() => saveDeviceCopy(trimmedName, existing)}>Copy profile outfit to this device</button>}
          {existing?.id === choice.id && <button type="button" className="menu-control saved-outfit-delete"
            aria-label={`Delete ${trimmedName}`} disabled={readOnly || pending} onClick={() => void changeOutfits("character_outfit_delete", trimmedName)}>Delete outfit</button>}
        </div>
      </form>
      {pending && <p className="saved-outfit-message" role="status">Updating saved outfits…</p>}
      {saveProblem && <p className="saved-outfit-message" role="status">{saveProblem}</p>}
    </div>
  </div>;
}
