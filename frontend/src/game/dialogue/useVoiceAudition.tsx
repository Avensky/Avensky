import { useEffect, useState } from "react";
import type { MenuRow } from "../../components/menus/TabbedMenu";
import type { CharacterBody } from "../characters/characterStyles";
import { ROOK_ID } from "../characters/characterCatalog";
import { selectCharacterSlot, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { VOICE_PACES, equippedCharacterVoice, nextVoicePace, voicesForBody, type CharacterVoiceId, type VoicePace } from "./characterVoices";
import { auditionModes, auditionModeLabel, type AuditionMode, garageIdleVoiceSamples, characterAuditionSamples, voiceAuditionUrl, workshopVoiceSamples } from "./voiceAudition";
import { useRecordedVoice } from "./useRecordedVoice";


function AuditionStatus({ message, stop }: { message: string; stop: () => void }) {
  useEffect(() => stop, [stop]);
  return <p className="sr-only" role="status">{message}</p>;
}

export function useVoiceAudition() {
  const character = useSocialStore(selectEquippedCharacter);
  const savedVoice = useSocialStore(s => s.view?.profile.characters?.find(slot => slot.id === selectCharacterSlot(s))?.voice_profile);
  const [auditionBody, setAuditionBody] = useState<CharacterBody>();
  const body = auditionBody ?? (character?.id === ROOK_ID ? "male" : "female");
  const [choices, setChoices] = useState<Partial<Record<CharacterBody, CharacterVoiceId>>>({});
  const [pace, setPace] = useState<VoicePace>("natural");
  const [sampleIndex, setSampleIndex] = useState(0);
  const { playing, message, stop, toggle } = useRecordedVoice();

  const voices = voicesForBody(body);
  const equipped = equippedCharacterVoice(body, character?.appearance?.personality, savedVoice);
  const voice = voices.find(option => option.id === (choices[body] ?? equipped)) ?? voices[0];
  const pacing = VOICE_PACES.find(option => option.id === pace) ?? VOICE_PACES[0];
  const [reading, setReading] = useState<AuditionMode>("garage");
  const modes = auditionModes(voice.id);
  const mode = modes.includes(reading) ? reading : "garage";
  const samples = mode === "garage" ? [...characterAuditionSamples(voice.id), ...garageIdleVoiceSamples, ...workshopVoiceSamples]
    : characterAuditionSamples(voice.id, mode);
  const sample = samples[sampleIndex % samples.length];
  const url = voiceAuditionUrl(voice.id, sample);
  useEffect(() => stop, [url, pacing.rate, stop]);

  const rows: MenuRow[] = [
    {
      id: "dialogue-voice-category",
      label: "Voice category",
      value: body === "male" ? "Male" : "Female",
      adjustable: true,
      action: () => {
        stop();
        setAuditionBody(body === "male" ? "female" : "male");
      },
    },
    {
      id: "dialogue-voice",
      label: "Audition voice",
      description: "Preview a voice here. Equip it under Character → Voice.",
      value: voice.label,
      adjustable: true,
      action: (direction) => {
        stop();
        const index = voices.indexOf(voice);
        const next = voices[(index + direction + voices.length) % voices.length];
        setChoices(previous => ({ ...previous, [body]: next.id }));
      },
    },
    {
      id: "dialogue-voice-language", label: "Preview language", value: auditionModeLabel(mode), adjustable: true,
      action: direction => {
        stop();
        if (mode === "garage") setSampleIndex(0);
        setReading(modes[(modes.indexOf(mode) + direction + modes.length) % modes.length]);
      },
    },
    {
      id: "dialogue-sample",
      label: "Audition line",
      description: sample?.text,
      value: sample?.label,
      disabled: samples.length < 2,
      adjustable: true,
      action: (direction) => {
        stop();
        const count = samples.length;
        setSampleIndex((index) => (index + direction + count) % count);
      },
    },
    {
      id: "dialogue-voice-pace",
      label: "Audition pace",
      value: pacing.label,
      adjustable: true,
      action: (direction) => { stop(); setPace(current => nextVoicePace(current, direction)); },
    },
    {
      id: "dialogue-play-sample",
      label: playing ? "Stop voice preview" : "Play voice preview",
      description: message || (url ? undefined : "Preview unavailable for this line."),
      disabled: !playing && !url,
      action: () => toggle(url, pacing.rate),
    },
  ];

  return { rows, status: <AuditionStatus message={message || (playing ? "Playing voice preview." : "")} stop={stop} /> };
}
