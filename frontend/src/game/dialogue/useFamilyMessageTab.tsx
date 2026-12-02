import { useEffect } from "react";
import messages from "../../../../packages/dialogue-catalog/sister-message.v1.json";
import type { MenuTab } from "../../components/menus/TabbedMenu";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { canUseDeviceCharacter, selectCharacterSlot, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { useLocalCharacter } from "../characters/deviceCharacter";
import { dialogueActorKey, hasSisterMessage } from "./garageStory";
import { nativeLanguage, type SpeechLanguage } from "./socialSpeech";
import { sisterMessageUrl } from "./voiceAudition";
import { useRecordedVoice } from "./useRecordedVoice";

function Transcript({ language, status, stop }: { language: SpeechLanguage; status: string; stop(): void }) {
  useEffect(() => stop, [stop, language]);
  return <section className="mission-log-content" aria-label="Voicemail from your sister">
    <p lang={language}>{messages[language]}</p>
    {language !== "en" && <p lang="en">{messages.en}</p>}
    {status && <p role="status">{status}</p>}
  </section>;
}

export function useFamilyMessageTab(): MenuTab[] {
  const local = useLocalCharacter(useSocialStore(canUseDeviceCharacter));
  const saved = useSocialStore(selectEquippedCharacter);
  const owner = useSocialStore(s => s.view?.profile.id ?? s.profileOwner);
  const slot = useSocialStore(selectCharacterSlot);
  const key = dialogueActorKey(owner, slot, (saved ?? local)?.id);
  const voice = useSocialStore(s => s.view?.profile.characters?.find(c => c.id === selectCharacterSlot(s))?.voice_profile);
  const enabled = usePreferencesStore(s => s.characterVoices);
  const { playing, toggle, message, stop } = useRecordedVoice();
  const language = voice ? nativeLanguage(voice) : "en";
  useEffect(() => { stop(); }, [key, enabled, language, stop]);
  if (!key || !hasSisterMessage(key)) return [];
  const url = sisterMessageUrl(language);
  return [{ id: "family-message", label: "Messages", rows: [{
    id: "sister-message", label: playing ? "Stop voicemail" : "Play sister’s voicemail",
    value: "By the window", disabled: !enabled || !url, adjustable: false, action: () => toggle(url),
  }], content: <Transcript language={language} status={message} stop={stop} /> }];
}
