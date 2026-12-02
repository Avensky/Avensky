type SpeechKind = "hero" | "peer" | "npc" | "audition";
const priorities: Record<SpeechKind, number> = { hero: 1, peer: 1, npc: 2, audition: 3 };

/** Speech has one foreground owner, including a take that is still decoding.
 * Explicit previews and conversations take precedence over ambient hero lines.
 * Releasing an old request cannot stop its replacement. Music/engines are separate.
 */
export function createCharacterSpeechChannel() {
  let active: { key: string; kind: SpeechKind; cancel(): void } | null = null;
  return {
    reserve(kind: SpeechKind, key: string, cancel: () => void) {
      if (active && (active.key === key || priorities[active.kind] > priorities[kind])) return null;
      const previous = active;
      active = null;
      previous?.cancel();
      const entry = { kind, key, cancel };
      active = entry;
      return {
        current: () => active === entry,
        release() { if (active === entry) active = null; },
      };
    },
    stop() {
      const previous = active;
      active = null;
      previous?.cancel();
    },
  };
}

export const characterSpeech = createCharacterSpeechChannel();
if (import.meta.hot) import.meta.hot.dispose(() => characterSpeech.stop());
