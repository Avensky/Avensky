import { releaseRadioMedia, setRadioMediaLevel } from "../../audio/radioWaterMix";

// One speculative deck, never a second queue owner. The outgoing media clock
// controls the blend, so a throttled timer cannot advance the playlist.
export type Deck = { element: HTMLAudioElement; url: string };
export function crossfade(volume: () => number, submerged: () => boolean) {
  let pending: AbortController | undefined;
  let incoming: Deck | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let started = false;
  let ready = false;
  let progress = 0;

  function apply(outgoing: HTMLAudioElement) {
    const level = volume();
    setRadioMediaLevel(outgoing, level * Math.cos(progress * Math.PI / 2), submerged());
    if (incoming) setRadioMediaLevel(incoming.element, level * Math.sin(progress * Math.PI / 2), submerged());
  }

  function clear(outgoing: HTMLAudioElement, promote = false) {
    clearInterval(timer);
    pending?.abort();
    const deck = incoming;
    const keep = promote && ready && deck && !deck.element.paused && !deck.element.ended;
    pending = incoming = undefined;
    started = ready = false;
    progress = 0;
    if (deck) {
      deck.element.onerror = null;
      if (!keep) {
        deck.element.pause();
        releaseRadioMedia(deck.element);
        deck.element.removeAttribute("src");
        deck.element.load();
        if (deck.url.startsWith("blob:")) URL.revokeObjectURL(deck.url);
      }
    }
    if (keep) {
      setRadioMediaLevel(deck.element, volume(), submerged());
      return deck;
    }
    apply(outgoing);
  }

  function update(outgoing: HTMLAudioElement, load: (signal: AbortSignal) => Promise<string>) {
    const remaining = outgoing.duration - outgoing.currentTime;
    if (outgoing.paused || !Number.isFinite(remaining) || outgoing.duration < 8 || remaining > 10 || remaining <= 0) return;
    if (!pending) {
      const request = pending = new AbortController();
      const element = new Audio();
      element.volume = 0;
      // Some mobile browsers ignore volume writes. Never overlap at full gain.
      if (element.volume !== 0) return;
      void load(request.signal).then(url => {
        if (request.signal.aborted) {
          if (url.startsWith("blob:")) URL.revokeObjectURL(url);
          return;
        }
        incoming = { element, url };
        element.onerror = () => { if (!request.signal.aborted) fail(); };
        element.preload = "auto";
        element.src = url;
        update(outgoing, load);
      }).catch(() => { /* Normal end-of-track selection retries the request. */ });
    }
    function fail() {
      clear(outgoing);
      // Suppress repeated autoplay attempts until the next track.
      pending = new AbortController();
    }
    if (!incoming || started || remaining > 3 || remaining < .2) return;
    started = true;
    const deck = incoming;
    apply(outgoing);
    void deck.element.play().then(() => {
      // A late play completion cannot take a discarded deck back on air.
      if (incoming !== deck) { deck.element.pause(); return; }
      ready = true;
      const span = Math.max(.1, outgoing.duration - outgoing.currentTime);
      timer = setInterval(() => {
        if (outgoing.paused || deck.element.paused || deck.element.ended) return;
        progress = Math.min(1, Math.max(0, 1 - (outgoing.duration - outgoing.currentTime) / span));
        apply(outgoing);
      }, 30);
    }).catch(() => { if (incoming === deck) fail(); });
  }
  return { update, clear, apply };
}
