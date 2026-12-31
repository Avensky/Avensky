import { peekVehicleAudio, smoothAudioParam } from "./sharedAudio";

// Use the native volume control on land whenever the browser honors it.
// Devices with fixed media volume share the submerged media route, with a
// dedicated gain after the shelf so engine volume never changes the radio.
type RadioRoute = {
  source: MediaElementAudioSourceNode;
  shelf: BiquadFilterNode;
  trim: GainNode;
  submerged: boolean;
};
const routes = new WeakMap<HTMLMediaElement, RadioRoute>();
const mutedByMixer = new WeakSet<HTMLMediaElement>();

export function setRadioMediaLevel(element: HTMLMediaElement, level: number, submerged: boolean) {
  const target = level * (submerged ? .78 : 1);
  try {
    element.volume = target;
  } catch {
    // Some mobile media elements expose volume as a read-only control.
  }
  const native = element.volume;
  const fixed = Math.abs(native - target) > .001;
  let route = routes.get(element);
  if ((submerged || fixed) && !route) {
    const context = peekVehicleAudio()?.context;
    if (context?.state === "running") {
      try {
        const shelf = context.createBiquadFilter(), trim = context.createGain();
        shelf.type = "highshelf";
        shelf.frequency.value = 850;
        const source = context.createMediaElementSource(element);
        source.connect(shelf);
        shelf.connect(trim);
        trim.connect(context.destination);
        route = { source, shelf, trim, submerged: false };
        routes.set(element, route);
      } catch {
        // Native media playback continues on browsers without routable media.
      }
    }
  }
  if (route) {
    route.trim.gain.value = fixed && native > 0 ? Math.min(1, target / native) : 1;
    if (route.submerged !== submerged) {
      route.submerged = submerged;
      smoothAudioParam(route.shelf.gain, submerged ? -18 : 0, route.shelf.context.currentTime, .12);
    }
  }
  // Keep mute effective before Web Audio is unlocked. Never unmute a track
  // that was independently silenced outside this mixer.
  if (!route && fixed && target === 0 && !element.muted) {
    element.muted = true;
    mutedByMixer.add(element);
  } else if ((route || target > 0) && mutedByMixer.delete(element)) {
    element.muted = false;
  }
}

/** The player calls this only when retiring an element permanently. */
export function releaseRadioMedia(element: HTMLMediaElement) {
  const route = routes.get(element);
  if (!route) return;
  route.source.disconnect();
  route.shelf.disconnect();
  route.trim.disconnect();
  routes.delete(element);
}
