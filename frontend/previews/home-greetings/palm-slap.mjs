// A palm crack, the lower thump of the grip and two early room reflections.
// Generated locally. No sample download, speech or global volume change.
export function palmSlap(sampleRate) {
  let seed = 31829, low = 0, mid = 0, peak = 0;
  const pcm = new Float32Array(Math.ceil(sampleRate * .19));
  for (let i = 0; i < pcm.length; i++) {
    const t = i / sampleRate;
    seed = seed * 16807 % 2147483647;
    const noise = seed / 1073741824 - 1;
    low += (noise - low) * .077;
    mid += (noise - mid) * .56;
    const pop = Math.sin(2 * Math.PI * (298 - 570 * t) * t) * Math.exp(-77 * t);
    const snap = (mid - low) * (Math.exp(-165 * t) + .36 * Math.exp(-264 * Math.abs(t - .008)));
    const body = low * .57 * Math.exp(-37 * t);
    const slap = (snap + .23 * pop + body) * Math.min(1, t / .00055);
    const echo = delay => pcm[i - Math.round(delay * sampleRate)] || 0;
    pcm[i] = slap + .133 * echo(.023) + .066 * echo(.037);
    peak = Math.max(peak, Math.abs(pcm[i]));
  }
  return pcm.map(v => v * .71 / peak);
}
