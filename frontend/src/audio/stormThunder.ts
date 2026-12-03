import { smoothAudioParam, type SharedVehicleAudio } from "./sharedAudio.ts";

const buffers = new WeakMap<AudioContext, AudioBuffer>();

// A short crack rolls into low filtered noise. The waveform fades to silence
// at both ends and is shared by successive one-shot sources on the same bus.
function rumble(context: AudioContext) {
  const cached = buffers.get(context);
  if (cached) return cached;
  const rate = 12000;
  const buffer = context.createBuffer(1, 4 * rate, rate);
  const data = buffer.getChannelData(0);
  let seed = 1717, bass = 0, mid = 0, dc = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    bass += .046 * (noise - bass);
    mid += .24 * (noise - mid);
    dc += .014 * (bass - dc);
    const roll = .75 + .2 * Math.sin(9 * t) + .18 * Math.sin(15 * t);
    const fade = Math.min(1, t * 24, (data.length - 1 - i) / rate * 2);
    data[i] = fade * ((bass - dc) * 1.5 * roll * Math.exp(-.85 * t) + mid * .33 * Math.exp(-3 * t));
  }
  buffers.set(context, buffer);
  return buffer;
}

export function startThunder(audio: SharedVehicleAudio, distance: number, seed: number, ambience: number) {
  const { context, output } = audio;
  if (ambience <= 0 || context.state !== "running") return null;
  const source = context.createBufferSource(), gain = context.createGain();
  const strength = .68 / (1 + distance / 750);
  source.buffer = rumble(context);
  source.playbackRate.value = .85 + .3 * seed;
  gain.gain.value = strength * ambience;
  source.connect(gain).connect(output);
  let finished = false;
  const release = () => {
    if (finished) return;
    finished = true;
    source.disconnect();
    gain.disconnect();
  };
  source.onended = release;
  source.start();
  let volume = ambience;
  return {
    get finished() { return finished; },
    update(level: number) {
      if (finished || level === volume) return;
      volume = level;
      smoothAudioParam(gain.gain, strength * volume, context.currentTime);
    },
    stop() {
      if (!finished) {
        source.stop();
        release();
      }
    },
  };
}
