type SpeechKind = "hero" | "peer" | "npc" | "audition";
const priorities: Record<SpeechKind, number> = { hero: 1, peer: 1, npc: 2, audition: 3 };

/** Speech has one foreground owner, including a take that is still decoding.
 * Explicit previews and conversations take precedence over ambient hero lines.
 * Releasing an old request cannot stop its replacement. Music/engines are separate.
 */
export function createCharacterSpeechChannel() {
  let active: { key: string; kind: SpeechKind; cancel(): void } | null = null;
  const listeners = new Set<() => void>();
  const hasForegroundSpeech = () => active !== null && active.kind !== "hero";
  const change = (next: typeof active) => {
    const wasBusy = hasForegroundSpeech();
    active = next;
    if (hasForegroundSpeech() !== wasBusy) for (const listener of listeners) listener();
  };
  return {
    hasForegroundSpeech,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    reserve(kind: SpeechKind, key: string, cancel: () => void) {
      if (active && (active.key === key || priorities[active.kind] > priorities[kind])) return null;
      const previous = active;
      change(null);
      previous?.cancel();
      const entry = { kind, key, cancel };
      change(entry);
      return {
        current: () => active === entry,
        release() { if (active === entry) change(null); },
      };
    },
    stop() {
      const previous = active;
      change(null);
      previous?.cancel();
    },
  };
}

export const characterSpeech = createCharacterSpeechChannel();
if (import.meta.hot) import.meta.hot.dispose(() => characterSpeech.stop());
