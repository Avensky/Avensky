import { useEffect, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import { CHARACTER_VOICES, type CharacterVoiceId } from "../dialogue/characterVoices";
import { useDeviceSpeech } from "../dialogue/useDeviceSpeech";
import { voiceAuditionSamples } from "../dialogue/voiceAudition";
import "./creatorVoice.css";

export function CreatorVoice({ selected, suggested, busy, onSelect }: {
  selected: CharacterVoiceId;
  suggested: CharacterVoiceId;
  busy: boolean;
  onSelect: (voice: CharacterVoiceId) => void;
}) {
  const [sampleIndex, setSampleIndex] = useState(0);
  const { voices, playing, message, stop, toggle } = useDeviceSpeech();
  const voice = voices.find((candidate) => candidate.default) ?? voices[0];
  const profile = CHARACTER_VOICES.find((candidate) => candidate.id === selected)!;
  const sample = voiceAuditionSamples[sampleIndex];

  useEffect(() => {
    if (busy) stop();
  }, [busy, stop]);

  return <section className="creator-voice" aria-label="Character voice">
    <p className="creator-voice-help">Choose a voice for this character. It is saved when you create them.</p>
    <div className="creator-voice-options" role="group" aria-label="Voice profiles">
      {CHARACTER_VOICES.map((option) =>
        <GameButton key={option.id} variant="custom" pressFeedback
          className="chamfered-frame creator-voice-option" data-creator-option={`voice-${option.id}`}
          aria-pressed={selected === option.id} disabled={busy}
          onPress={() => { if (option.id !== selected) stop(); onSelect(option.id); }}>
          <span className="creator-voice-option-heading"><strong>{option.label}</strong>
            {option.id === suggested && <small>Suggested</small>}</span>
          <span>{option.pitchLabel} pitch · {option.delivery}</span>
        </GameButton>
      )}
    </div>
    <div className="creator-voice-preview menu-panel-frame">
      <div className="creator-voice-sample">
        <strong>{sample?.label}</strong>
        <span>{sample?.text}</span>
      </div>
      <div className="creator-voice-actions">
        <GameButton variant="custom" className="chamfered-frame creator-voice-action"
          data-creator-option="voice-play" disabled={busy || (!playing && (!voice || !sample))}
          onPress={() => { if (voice && sample) toggle(sample.text, voice, profile); else stop(); }}>
          <MenuIcon name={playing ? "audio" : "play"} />{playing ? "Stop preview" : "Play preview"}
        </GameButton>
        <GameButton variant="custom" className="chamfered-frame creator-voice-action"
          data-creator-option="voice-next-line" disabled={busy || voiceAuditionSamples.length < 2}
          onPress={() => { stop(); setSampleIndex((index) => (index + 1) % voiceAuditionSamples.length); }}>
          Next line
        </GameButton>
      </div>
      <small role="status">{message || (!voice ? "Preview requires an English voice on this device." : "Preview uses a voice from this device.")}</small>
    </div>
  </section>;
}
