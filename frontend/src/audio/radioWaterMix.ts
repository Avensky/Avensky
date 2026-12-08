import { peekVehicleAudio, smoothAudioParam } from "./sharedAudio";

// Only media elements that actually go underwater need a Web Audio route.
// The shelf has unity gain on land. The track keeps its original media clock.
type RadioRoute = { source: MediaElementAudioSourceNode; shelf: BiquadFilterNode; submerged: boolean };
const routes = new WeakMap<HTMLMediaElement, RadioRoute>();

export function setRadioMediaLevel(element: HTMLMediaElement, level: number, submerged: boolean) {
  let route = routes.get(element);
  if (submerged && !route) {
    const context = peekVehicleAudio()?.context;
    if (context?.state === "running") {
      try {
        const shelf = context.createBiquadFilter();
        shelf.type = "highshelf";
        shelf.frequency.value = 850;
        // Use the radio's own power, mute and volume, independently of engine gain.
        const source = context.createMediaElementSource(element);
        source.connect(shelf);
        shelf.connect(context.destination);
        route = { source, shelf, submerged: false };
        routes.set(element, route);
      } catch {
        // Native media playback continues on browsers without routable media.
      }
    }
  }
  if (route && route.submerged !== submerged) {
    route.submerged = submerged;
    smoothAudioParam(route.shelf.gain, submerged ? -18 : 0, route.shelf.context.currentTime, .12);
  }
  element.volume = level * (submerged ? .78 : 1);
}

/** The player calls this only when retiring an element permanently. */
export function releaseRadioMedia(element: HTMLMediaElement) {
  const route = routes.get(element);
  if (!route) return;
  route.source.disconnect();
  route.shelf.disconnect();
  routes.delete(element);
}
