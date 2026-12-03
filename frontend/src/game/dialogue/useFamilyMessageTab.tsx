import { Transcript } from "./VoicemailTranscript";
import { useEffect } from "react";
import type { MenuTab } from "../../components/menus/TabbedMenu";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { canUseDeviceCharacter, selectCharacterSlot, selectEquippedCharacter, useSocialStore } from "../../store/social/socialStore";
import { useLocalCharacter } from "../characters/deviceCharacter";
import { dialogueActorKey, hasSisterMessage } from "./garageStory";
import { nativeLanguage } from "./socialSpeech";
import { sisterMessageUrl } from "./voiceAudition";
import { useRecordedVoice } from "./useRecordedVoice";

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
