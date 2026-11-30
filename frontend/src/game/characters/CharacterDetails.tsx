import { useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { CHARACTER_IDENTITIES } from "./characterCatalog";
import { characterPersonality, type CharacterPersonality } from "./characterPersonality";
import { CHARACTER_STYLES, type CharacterBody } from "./characterStyles";
import { CharacterProgression } from "./CharacterProgression";
import type { CreatorBuildSection } from "./CharacterBuildTiles";
import { CreatorVoice } from "../welcome/CreatorVoice";
import { suggestCharacterVoice, voicesForBody, type CharacterVoiceId, type VoicePace } from "../dialogue/characterVoices";
import { findGaragePreviewEmote } from "./garageEmotes";
import type { PreviewEmote } from "./CharacterEmoteList";

function CharacterVoicePreview({ body, voice, savedPace }: { body: CharacterBody; voice?: CharacterVoiceId; savedPace?: VoicePace }) {
  const [selected, setSelected] = useState<CharacterVoiceId>(
    () => voice && voicesForBody(body).some(option => option.id === voice) ? voice : suggestCharacterVoice(body, undefined, {}),
  );
  const [pace, setPace] = useState<VoicePace>(savedPace ?? "natural");
  return <CreatorVoice body={body} selected={selected} suggested={selected} busy={false} onSelect={setSelected}
    pace={pace} onPace={setPace} auditionOnly saved={voice} />;
}

export function CharacterDetails({ section, name, gender, body, voice, voicePace, personality, bag, selectedId, disabled, onPreview, progressionDisabled = disabled }: {
  section: CreatorBuildSection;
  voice?: CharacterVoiceId;
  voicePace?: VoicePace;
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
    {section === "voice" && <CharacterVoicePreview key={JSON.stringify([body, voice, voicePace])} body={body} voice={voice} savedPace={voicePace} />}
    {section !== "style" && section !== "voice" && <CharacterProgression disabled={progressionDisabled} section={section} />}
  </section>;
}
