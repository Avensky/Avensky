import { releaseRadioMedia, setRadioMediaLevel } from "../../audio/radioWaterMix";
import type { DjCue } from "../../store/radio/djProgram";
import { beginBroadcast, useRadioStore } from "../../store/radio/radioStore";
import pack from "../../store/radio/djPack.json";
import redLight from "./radio/lola-1.mp3?url";
import playlist from "./radio/lola-2.mp3?url";

const lola = new Map([[pack.perreo.signOn[0][1], redLight], [pack.perreo.signOn[2][1], playlist]]);

// Hold the mix through the beat after each line. A blocked or missing voice
// leaves the music alone. Neither path submits text to a remote voice service.
export function readBroadcast(line: DjCue, volume: number, done: () => void, spanish = false) {
  if (!useRadioStore.getState().inRange) return;
  let release: (() => void) | undefined;
  let active = true;
  const start = () => {
    if (active && !release) release = beginBroadcast(!!line.long);
  };
  const end = () => {
    if (!active) return;
    active = false;
    done();
  };
  const source = line.speaker === "Lola" && lola.get(line.text);
  if (source && typeof Audio !== "undefined") {
    const audio = new Audio(source);
    setRadioMediaLevel(audio, volume, useRadioStore.getState().submerged);
    const unsubscribe = useRadioStore.subscribe(s => {
      if (!s.inRange) { active = false; audio.pause(); }
      else setRadioMediaLevel(audio, s.muted ? 0 : s.volume, s.submerged);
    });
    audio.onplaying = () => {
      if (active) start();
      else audio.pause();
    };
    audio.onended = audio.onerror = end;
    void audio.play().then(() => { if (!active) audio.pause(); }, end);
    return () => {
      active = false;
      unsubscribe();
      audio.onplaying = audio.onended = audio.onerror = null;
      audio.pause();
      releaseRadioMedia(audio);
      release?.();
    };
  }
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance || synth.speaking || synth.pending) return;
  const lang = spanish ? /^es(-|$)/i : /^en(-|$)/i;
  const voices = synth.getVoices().filter(v => v.localService && lang.test(v.lang));
  if (!voices.length) return;
  const name = line.speaker;
  const slot = name === "Bea" ? 0 : name === "Cal" ? 1 : 2 + name.charCodeAt(0);
  const speech = new window.SpeechSynthesisUtterance(line.segment === "Sponsor" ? name + ". " + line.text : line.text);
  speech.voice = voices[slot % voices.length];
  speech.lang = speech.voice.lang;
  speech.volume = volume;
  speech.rate = name === "Mara" ? 0.91 : name === "Bea" ? 1.04 : name === "Cal" ? 0.97 : 1;
  speech.onstart = start;
  speech.onend = speech.onerror = end;
  // Speech can still be queued when the listener steps away. Cancel this
  // turn immediately, even before React cleans up the caption effect.
  const unsubscribe = useRadioStore.subscribe(s => {
    if (!s.inRange && active) {
      active = false;
      synth.cancel();
    }
  });
  synth.speak(speech);
  return () => {
    unsubscribe();
    speech.onstart = speech.onend = speech.onerror = null;
    if (active && !synth.pending) synth.cancel();
    active = false;
    release?.();
  };
}
