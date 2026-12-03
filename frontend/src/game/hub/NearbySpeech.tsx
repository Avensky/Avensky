import { useEffect } from "react";
import { useHubStore } from "./hubStore";
import { useBoundHubQuest } from "./hubQuestBinding";
import { useBoundUri } from "./uriPrologueBinding";
import { useUriStore } from "./uriPrologueStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useUIStore } from "../../store/menus/uiStore";
import { languageLabel, socialReading } from "../dialogue/socialSpeech";
import { socialLine, socialVoiceUrl } from "../dialogue/voiceAudition";
import { useWorldDialogueAudio } from "../dialogue/useWorldDialogueAudio";

export function NearbySpeech() {
  const line = useHubStore(s => s.speech);
  const world = useHubStore(s => s.world);
  const voices = usePreferencesStore(s => s.characterVoices);
  const subtitles = usePreferencesStore(s => s.dialogueSubtitles);
  const covered = useUIStore(s => Boolean(s.overlay) || s.isModeLoading);
  const inez = useBoundHubQuest(), uri = useBoundUri();
  const uriLine = useUriStore(s => s.line);
  const visible = line && !covered && !inez?.npc.owned && !uri?.npc.owned && !(uri && uriLine) && performance.now() < line.expiresAt;
  useWorldDialogueAudio(voices, visible && line.voice ? {
    id: `${world}:${line.id}`, url: socialVoiceUrl(line.voice, line.language, line.intent), expiresAt: line.expiresAt,
  } : null, "peer");
  useEffect(() => {
    if (!line) return;
    const timer = window.setTimeout(() => {
      if (useHubStore.getState().speech === line) useHubStore.setState({ speech: null });
    }, Math.max(0, line.expiresAt - performance.now()));
    return () => window.clearTimeout(timer);
  }, [line]);
  return visible && subtitles ? <div className="tactical-preview-caption menu-panel-frame" role="status">
    <small>{line.name} · {languageLabel[line.language]}</small><strong>{line.language === "en" ? socialReading(line.voice, "en", line.intent, socialLine(line.intent).text) : socialLine(line.intent).text}</strong>
  </div> : null;
}
