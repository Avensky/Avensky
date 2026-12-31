// Existing car_start.mp3 has a solenoid transient, four starter pulses, then
// ignition at ~0.66 s. Repeat only the motor between matching troughs, so a
// held or unsuccessful start cannot reach combustion on its own.
const CRANK_IN = 0.148;
const CRANK_OUT = 0.568;
const CATCH_IN = 0.618;
const SETTLE_SECONDS = 1.65;

export async function loadEngineStart(context: AudioContext) {
  const response = await fetch("/sounds/car_start.mp3", { mode: "same-origin" });
  if (!response.ok) throw new Error("Starter clip unavailable");
  const clip = await context.decodeAudioData(await response.arrayBuffer());
  if (clip.duration < CATCH_IN + SETTLE_SECONDS) throw new Error("Incomplete starter clip");
  return clip;
}

export function playEngineStart(
  context: AudioContext, output: AudioNode, clip: AudioBuffer,
  stage: "crank" | "catch", level: number,
) {
  const now = context.currentTime;
  const source = context.createBufferSource();
  const volume = context.createGain();
  const gain = volume.gain;
  const cranking = stage === "crank";
  source.buffer = clip;
  source.connect(volume).connect(output);
  source.onended = () => {
    source.disconnect();
    volume.disconnect();
  };
  gain.setValueAtTime(0, now);
  if (cranking) {
    source.loop = true;
    source.loopStart = CRANK_IN;
    source.loopEnd = CRANK_OUT;
    gain.linearRampToValueAtTime(.47 * level, now + .008);
    source.start(now);
  } else {
    // A brief catch over the car's own running engine, then a smooth handoff
    // to its existing RPM-driven idle. Never replay the recording's long idle.
    gain.linearRampToValueAtTime(.48 * level, now + .025);
    gain.linearRampToValueAtTime(.34 * level, now + .28);
    gain.exponentialRampToValueAtTime(.0001, now + SETTLE_SECONDS);
    source.start(now, CATCH_IN, SETTLE_SECONDS);
  }
  return () => {
    const time = context.currentTime;
    const current = gain.value;
    gain.cancelScheduledValues(time);
    gain.setValueAtTime(current, time);
    gain.linearRampToValueAtTime(0, time + .018);
    source.stop(time + .02);
  };
}
