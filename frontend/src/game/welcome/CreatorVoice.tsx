import { useEffect, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { CHARACTER_VOICES, type CharacterVoiceId } from "../dialogue/characterVoices";
import { useRecordedVoice } from "../dialogue/useRecordedVoice";
import { voiceAuditionSamples, voiceAuditionUrl } from "../dialogue/voiceAudition";
import "./creatorVoice.css";

export function CreatorVoice({ selected, suggested, busy, onSelect, auditionOnly = false, saved }: {
  selected: CharacterVoiceId;
  suggested: CharacterVoiceId;
  busy: boolean;
  onSelect: (voice: CharacterVoiceId) => void;
  auditionOnly?: boolean;
  saved?: CharacterVoiceId;
}) {
  const [sampleIndex, setSampleIndex] = useState(0);
  const { playing, message, stop, toggle } = useRecordedVoice();
  const sample = voiceAuditionSamples[sampleIndex];
  const url = voiceAuditionUrl(selected, sample);

  useEffect(() => {
    if (busy) stop();
  }, [busy, stop]);

  return <section className="creator-voice" data-voice-audition={auditionOnly || undefined} aria-label="Character voice">
    {auditionOnly ? <p className="creator-voice-help">
      {saved ? <>Saved voice: <strong>{CHARACTER_VOICES.find(option => option.id === saved)?.label}</strong></> : "No saved voice"} · Preview only
    </p> : <p className="creator-voice-help">Choose a voice for this character. It is saved when you create them.</p>}
    <div className="creator-voice-options" role="group" aria-label={auditionOnly ? "Audition voices" : "Voice profiles"} data-controller-row={auditionOnly || undefined} data-controller-columns={auditionOnly ? "2" : undefined}>
      {CHARACTER_VOICES.map((option) =>
        <GameButton key={option.id} variant="custom" pressFeedback
          className="chamfered-frame creator-voice-option" data-creator-option={`voice-${option.id}`}
          aria-pressed={selected === option.id} disabled={busy}
          onPress={() => { if (option.id !== selected) stop(); onSelect(option.id); }}>
          <span className="creator-voice-option-heading"><strong>{option.label}</strong>
            {!auditionOnly && option.id === suggested && <small>Suggested</small>}</span>
          <span>{option.pitchLabel} pitch · {option.delivery}</span>
        </GameButton>
      )}
    </div>
    <div className="creator-voice-preview menu-panel-frame">
      <div className="creator-voice-sample">
        <strong>{sample?.label}</strong>
        <span>{sample?.text}</span>
      </div>
      <div className="creator-voice-actions" data-controller-row={auditionOnly || undefined}>
        <GameButton variant="custom" className="chamfered-frame creator-voice-action"
          data-creator-option="voice-play" disabled={busy || (!playing && !url)}
          onPress={() => toggle(url)}>
          <MenuIcon name={playing ? "audio" : "play"} />{playing ? "Stop preview" : "Play preview"}
        </GameButton>
        <GameButton variant="custom" className="chamfered-frame creator-voice-action"
          data-creator-option="voice-next-line" disabled={busy || voiceAuditionSamples.length < 2}
          onPress={() => { stop(); setSampleIndex((index) => (index + 1) % voiceAuditionSamples.length); }}>
          Next line
        </GameButton>
      </div>
      <small role="status">{message || (!url ? "Preview unavailable for this line." : "")}</small>
    </div>
  </section>;
}
