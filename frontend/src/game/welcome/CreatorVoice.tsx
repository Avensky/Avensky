import { useEffect, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon } from "../../components/menus/MenuIcon";
import type { CharacterBody } from "../characters/characterStyles";
import { VOICE_PACES, nextVoicePace, voicesForBody, type CharacterVoiceId, type VoicePace } from "../dialogue/characterVoices";
import { useRecordedVoice } from "../dialogue/useRecordedVoice";
import { voiceAuditionSamples, voiceAuditionUrl } from "../dialogue/voiceAudition";
import "./creatorVoice.css";

export function CreatorVoice({ body, selected, suggested, pace, busy, onSelect, onPace }: {
  body: CharacterBody;
  pace: VoicePace;
  onPace: (pace: VoicePace) => void;
  selected: CharacterVoiceId;
  suggested: CharacterVoiceId;
  busy: boolean;
  onSelect: (voice: CharacterVoiceId) => void;
}) {
  const [sampleIndex, setSampleIndex] = useState(0);
  const { playing, message, stop, toggle } = useRecordedVoice();
  const sample = voiceAuditionSamples[sampleIndex];
  const url = voiceAuditionUrl(selected, sample);
  const pacing = VOICE_PACES.find(option => option.id === pace) ?? VOICE_PACES[0];

  useEffect(() => {
    if (busy) stop();
  }, [busy, stop]);

  return <section className="creator-voice" aria-label="Character voice">
    <p className="creator-voice-help">Choose a voice for this character. It is saved when you create them.</p>
    <div className="creator-voice-options" role="group" aria-label="Voice profiles">
      {voicesForBody(body).map((option) =>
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
      <GameButton variant="custom" className="chamfered-frame creator-voice-action creator-voice-pace"
        data-creator-option="voice-pace" aria-label={`Voice pace, ${pacing.label}`} disabled={busy}
        onPress={() => { stop(); onPace(nextVoicePace(pace)); }}>
        <span>Pace</span><strong>{pacing.label}</strong>
      </GameButton>
      <div className="creator-voice-actions">
        <GameButton variant="custom" className="chamfered-frame creator-voice-action"
          data-creator-option="voice-play" disabled={busy || (!playing && !url)}
          onPress={() => toggle(url, pacing.rate)}>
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
