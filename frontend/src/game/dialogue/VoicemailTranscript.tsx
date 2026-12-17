import { useEffect } from "react";
import messages from "../../../../packages/dialogue-catalog/sister-message.v1.json";
import { type SpeechLanguage } from "./socialSpeech";


export function Transcript({ language, status, stop }: { language: SpeechLanguage; status: string; stop(): void }) {
  useEffect(() => stop, [stop, language]);
  return <section className="mission-log-content" aria-label="Voicemail from your sister">
    <p lang={language}>{messages[language]}</p>
    {language !== "en" && <p lang="en">{messages.en}</p>}
    {status && <p role="status">{status}</p>}
  </section>;
}
