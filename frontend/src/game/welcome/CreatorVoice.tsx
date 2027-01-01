import { useEffect, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import type { CharacterBody } from "../characters/characterStyles";
import { CHARACTER_VOICES, VOICE_PACES, nextVoicePace, voicesForBody, type CharacterVoiceId, type VoicePace } from "../dialogue/characterVoices";
import { useRecordedVoice } from "../dialogue/useRecordedVoice";
import { auditionModes, auditionModeLabel, type AuditionMode, characterAuditionSamples, voiceAuditionUrl } from "../dialogue/voiceAudition";
import "./creatorVoice.css";

export function CreatorVoice({ body, selected, suggested, pace, busy, onSelect, onPace, existingCharacter = false, saved, onEquip, equipFeedback }: {
  body: CharacterBody;
  pace: VoicePace;
  onPace: (pace: VoicePace) => void;
  selected: CharacterVoiceId;
  suggested: CharacterVoiceId;
  busy: boolean;
  onSelect: (voice: CharacterVoiceId) => void;
  existingCharacter?: boolean;
  onEquip?: () => void;
  equipFeedback?: string;
  saved?: CharacterVoiceId;
}) {
  const [sampleIndex, setSampleIndex] = useState(0);
  const { playing, message, stop, toggle } = useRecordedVoice();
  const [reading, setReading] = useState<AuditionMode>("garage");
  const modes = auditionModes(selected);
  const mode = modes.includes(reading) ? reading : "garage";
  const samples = characterAuditionSamples(selected, mode);
  const sample = samples[sampleIndex % samples.length];
  const url = voiceAuditionUrl(selected, sample);
  const pacing = VOICE_PACES.find(option => option.id === pace) ?? VOICE_PACES[0];

  useEffect(() => {
    if (busy) stop();
  }, [busy, stop]);
  useEffect(() => { stop(); }, [body, selected, stop]);

  return <section className="creator-voice" data-voice-audition={existingCharacter || undefined} aria-label="Character voice">
    {existingCharacter ? <p className="creator-voice-help">
      {saved && <>Equipped voice <strong>{CHARACTER_VOICES.find(option => option.id === saved)?.label}</strong></>}
    </p> : <p className="creator-voice-help">Choose a voice for this character. It is saved when you create them.</p>}
    <div className="creator-voice-options" role="group" aria-label={existingCharacter ? "Audition voices" : "Voice profiles"} data-controller-row={existingCharacter || undefined} data-controller-columns={existingCharacter ? "2" : undefined}>
      {voicesForBody(body).map((option) =>
        <GameButton key={option.id} variant="custom" pressFeedback
          className="chamfered-frame creator-voice-option" data-creator-option={`voice-${option.id}`}
          aria-pressed={selected === option.id} disabled={busy}
          onPress={() => { if (option.id !== selected) stop(); onSelect(option.id); }}>
          <span className="creator-voice-option-heading"><strong>{option.label}</strong>
            {"selected" in option && option.selected && <small>Selected cast</small>}
            {!existingCharacter && option.id === suggested && <small>Suggested</small>}</span>
          <span>{option.pitchLabel} pitch · {option.delivery}</span>
        </GameButton>
      )}
    </div>
    <div className="creator-voice-preview menu-panel-frame">
      <div className="creator-voice-sample">
        <strong>{sample?.label}</strong>
        <span>{sample?.text}</span>
      </div>
      <GameButton variant="custom" className="chamfered-frame creator-voice-action creator-voice-pace"
        data-creator-option="voice-pace" aria-label={`Voice pace, ${pacing.label}`} disabled={busy}
        onPress={() => { stop(); onPace(nextVoicePace(pace)); }}>
        <span>Pace</span><strong>{pacing.label}</strong>
      </GameButton>
      <div className="creator-voice-actions" data-controller-row={existingCharacter || undefined}>
        <GameButton variant="custom" className="chamfered-frame creator-voice-action"
          data-creator-option="voice-language" disabled={busy}
          aria-label={`Preview language, ${auditionModeLabel(mode)}`}
          onPress={() => { stop(); if (mode === "garage") setSampleIndex(0); setReading(modes[(modes.indexOf(mode) + 1) % modes.length]); }}>
          {auditionModeLabel(mode)}
        </GameButton>
        <GameButton variant="custom" className="chamfered-frame creator-voice-action"
          data-creator-option="voice-play" disabled={busy || (!playing && !url)}
          onPress={() => toggle(url, pacing.rate)}>
          <MenuIcon name={playing ? "audio" : "play"} />{playing ? "Stop preview" : "Play preview"}
        </GameButton>
        <GameButton variant="custom" className="chamfered-frame creator-voice-action"
          data-creator-option="voice-next-line" disabled={busy || samples.length < 2}
          onPress={() => { stop(); setSampleIndex((index) => (index + 1) % samples.length); }}>
          Next line
        </GameButton>
      </div>
      {onEquip && <GameButton variant="custom" className="chamfered-frame creator-voice-action"
        aria-label="Equip voice" disabled={busy} onPress={() => { stop(); onEquip(); }}>Equip voice</GameButton>}
      <small role="status">{message || equipFeedback || (!url ? "Preview unavailable for this line." : "")}</small>
    </div>
  </section>;
}
