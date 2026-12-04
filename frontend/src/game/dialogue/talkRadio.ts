import type { DjCue } from "../../store/radio/djProgram";

// Only authored English copy is sent to an installed, local voice. The global
// speech queue may be in use by accessibility tools, so never interrupt it.
export function readBroadcast(line: DjCue, volume: number, done: () => void) {
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance || synth.speaking || synth.pending) return;
  const voices = synth.getVoices().filter(v => v.localService && /^en(-|$)/i.test(v.lang));
  if (!voices.length) return;
  const name = line.speaker;
  const slot = name === "Bea" ? 0 : name === "Cal" ? 1 : 2 + name.charCodeAt(0);
  const speech = new window.SpeechSynthesisUtterance(line.segment === "Sponsor" ? name + ". " + line.text : line.text);
  speech.voice = voices[slot % voices.length];
  speech.lang = speech.voice.lang;
  speech.volume = volume;
  speech.rate = name === "Bea" ? 1.04 : name === "Cal" ? 0.97 : 1;
  let active = true;
  speech.onend = speech.onerror = () => { active = false; done(); };
  synth.speak(speech);
  return () => {
    speech.onend = speech.onerror = null;
    if (active && !synth.pending) synth.cancel();
  };
}
