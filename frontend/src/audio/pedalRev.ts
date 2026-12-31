/** The merged pedal can be pressed and released between two 20 Hz mix ticks.
 * Arm only near rest so analog travel and key repeat cannot replay a rev. */
export function createPedalPress(initial: number, onPress: () => void) {
  let armed = initial <= .05;
  return (throttle: number) => {
    if (throttle <= .05) armed = true;
    else if (armed && throttle >= .15) {
      armed = false;
      onPress();
    }
  };
}

/** Use a short section after the garage recording's 420 ms fade-in.
 * The existing engine filter, gain and spatial routing own the output. */
export function playPedalRev(context: AudioContext, destination: AudioNode, buffer: AudioBuffer, load: number) {
  const now = context.currentTime;
  const source = context.createBufferSource(), level = context.createGain();
  const peak = .56 + .34 * load;
  source.buffer = buffer;
  source.loop = false;
  source.connect(level).connect(destination);
  level.gain.setValueAtTime(0, now);
  level.gain.linearRampToValueAtTime(peak, now + .016);
  level.gain.linearRampToValueAtTime(peak * .85, now + .15);
  level.gain.linearRampToValueAtTime(0, now + .42);
  let ended = false;
  source.onended = () => {
    ended = true;
    source.disconnect();
    level.disconnect();
  };
  source.start(now, .45, .43);
  return {
    get active() { return !ended && context.currentTime < now + .42; },
    stop(fade = false) {
      if (ended) return;
      const at = context.currentTime;
      if (fade) {
        const current = level.gain.value;
        level.gain.cancelScheduledValues(at);
        level.gain.setValueAtTime(current, at);
        level.gain.linearRampToValueAtTime(0, at + .012);
      }
      source.stop(fade ? at + .012 : at);
    },
  };
}
