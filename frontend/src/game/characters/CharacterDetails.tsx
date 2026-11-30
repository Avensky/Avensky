import { useRef, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { CHARACTER_IDENTITIES } from "./characterCatalog";
import { characterPersonality, type CharacterPersonality } from "./characterPersonality";
import { CHARACTER_STYLES, type CharacterBody } from "./characterStyles";
import { CharacterProgression } from "./CharacterProgression";
import type { CreatorBuildSection } from "./CharacterBuildTiles";
import { CreatorVoice } from "../welcome/CreatorVoice";
import { equippedCharacterVoice, suggestCharacterVoice, type CharacterVoiceId, type VoicePace } from "../dialogue/characterVoices";
import { equipRosterVoice } from "../../net/socialClient";
import { findGaragePreviewEmote } from "./garageEmotes";
import type { PreviewEmote } from "./CharacterEmoteList";

function CharacterVoicePreview({ body, voice, savedPace, personality, owner, slotId, canEquip }: {
  body: CharacterBody;
  voice?: CharacterVoiceId;
  savedPace?: VoicePace;
  personality?: CharacterPersonality;
  owner?: string | null;
  slotId?: string | null;
  canEquip: boolean;
}) {
  const equipped = equippedCharacterVoice(body, personality, voice);
  const [selection, setSelection] = useState<CharacterVoiceId>();
  const [previewPace, setPreviewPace] = useState<VoicePace>();
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const selected = selection ?? (equipped === "warm" ? suggestCharacterVoice(body, personality, {}) : equipped);
  const pace = previewPace ?? savedPace ?? "natural";

  async function equip() {
    if (!owner || !slotId || !canEquip || pending.current) return;
    pending.current = true;
    setSaving(true);
    setFeedback("Saving voice…");
    try {
      await equipRosterVoice(owner, slotId, selected, pace);
      setSelection(undefined);
      setPreviewPace(undefined);
      setFeedback("Voice equipped.");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not equip the voice.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  const canSaveSelection = canEquip && owner && slotId && (selected !== voice || pace !== (savedPace ?? "natural"));
  return <CreatorVoice body={body} selected={selected} suggested={selected} busy={saving}
    onSelect={next => { setSelection(next); setFeedback(""); }}
    pace={pace} onPace={next => { setPreviewPace(next); setFeedback(""); }}
    existingCharacter saved={equipped} onEquip={canSaveSelection ? equip : undefined} equipFeedback={feedback} />;
}

export function CharacterDetails({ section, name, gender, body, voice, voicePace, voiceOwner, voiceSlotId, personality, bag, selectedId, disabled, onPreview, progressionDisabled = disabled }: {
  section: CreatorBuildSection;
  voice?: CharacterVoiceId;
  voicePace?: VoicePace;
  voiceOwner?: string | null;
  voiceSlotId?: string | null;
  body: CharacterBody;
  name?: string;
  gender: string;
  personality?: CharacterPersonality;
  bag: boolean;
  selectedId?: string;
  disabled: boolean; progressionDisabled?:boolean;
  onPreview: (emote: PreviewEmote) => void;
}) {
  const traits = characterPersonality(personality);
  const style = CHARACTER_STYLES.find(item => item.attitude === traits.id);
  const emotes = section === "style" ? traits.emotes.flatMap(id => findGaragePreviewEmote(id, bag) ?? []) : [];
  const styleContent = section === "style" && <>
    <header className="character-description"><h2>{name ?? "Your character"}</h2></header>
    <dl className="character-traits">
      <dt>Gender</dt><dd>{CHARACTER_IDENTITIES.find(item => item.id === gender)?.label ?? gender}</dd>
      <dt>Personality</dt><dd>{traits.label}</dd>
      {style && <><dt>Starter wardrobe</dt><dd>{style.name}</dd></>}
    </dl>
    <h3>Signature emotes</h3>
    <div className="character-signature-emotes" role="group" aria-label="Signature emotes" data-controller-row data-controller-columns="2">
      {emotes.map(item => <GameButton key={item.id} variant="menu" className="chamfered-frame" pressFeedback
        aria-label={`Preview ${item.name}`} aria-current={selectedId === item.id || undefined} disabled={disabled}
        onPress={() => onPreview(item)}><MenuIcon name="play" /><span>{item.name}</span></GameButton>)}
    </div>
  </>;
  return <section data-wardrobe-focus-group="content" className="character-controls menu-panel-frame character-details" aria-label="Character growth">
    {styleContent}
    {section === "voice" && <CharacterVoicePreview key={JSON.stringify([voiceOwner, voiceSlotId, body])}
      body={body} voice={voice} savedPace={voicePace} personality={personality} owner={voiceOwner}
      slotId={voiceSlotId} canEquip={!progressionDisabled} />}
    {section !== "style" && section !== "voice" && <CharacterProgression disabled={progressionDisabled} section={section} />}
  </section>;
}
