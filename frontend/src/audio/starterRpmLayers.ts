// The available pull take changes speed during playback. Use steady four-cylinder
// synthesis until licensed constant-speed loops can replace these two buffers.
const sampleRate = 24000;
const banks = new WeakMap<BaseAudioContext, readonly AudioBuffer[]>();
export const referenceRpm = [2400, 4800] as const;

export function starterWave(band: 0 | 1) {
  // Half a second contains an integer number of complete four-stroke cycles.
  const pcm = new Float32Array(sampleRate / 2);
  const harmonics = band ? [.22, 1, .18, .56, .09, .38, .14, .21, .07, .12]
    : [.36, 1, .16, .31, .08, .17, .03, .08];
  for (let i = 0; i < pcm.length; i++) {
    const crank = 2 * Math.PI * referenceRpm[band] / 60 * i / sampleRate;
    let value = 0;
    for (let h = 0; h < harmonics.length; h++) {
      value += harmonics[h] * Math.sin((h + 1) * crank + .37 * h);
    }
    // Slight variation between the two crank rotations in a firing cycle.
    pcm[i] = .16 * value * (1 + .08 * Math.cos(crank / 2));
  }
  return pcm;
}

export function starterBank(context: BaseAudioContext) {
  let bank = banks.get(context);
  if (!bank) {
    bank = ([0, 1] as const).map(band => {
      const pcm = starterWave(band);
      const buffer = context.createBuffer(1, pcm.length, sampleRate);
      buffer.copyToChannel(pcm, 0);
      return buffer;
    });
    banks.set(context, bank);
  }
  return bank;
}

function fade(rpm: number, start: number, width: number) {
  const x = Math.min(1, Math.max(0, (rpm - start) / width));
  return x * x * (3 - 2 * x);
}

export function starterBlend(rpm: number, load: number) {
  const speed = Number.isFinite(rpm) ? Math.min(15000, Math.max(650, rpm)) : 900;
  const pedal = Number.isFinite(load) ? Math.min(1, Math.max(0, load)) : 0;
  const running = fade(speed, 1050, 1550);
  const high = fade(speed, 3000, 2400);
  const body = running * (.20 + .44 * pedal);
  // Both generated loops track the same crank phase. Linear blending avoids
  // an equal-power bump where their coherent firing harmonics overlap.
  return { speed, idle: 1 - .76 * running, mid: body * (1 - high), high: body * high * .9 };
}
