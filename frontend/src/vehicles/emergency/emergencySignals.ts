// Vehicle-agnostic emergency state, driven by the same synchronized room clock
// as the snapshot. No local timer, input binding, entitlement or network protocol.
export type EmergencyMode = 'off' | 'lights' | 'wail' | 'yelp';
export type EmergencySnapshot = { mode: EmergencyMode; changedAtMs: number; receivedAtMs: number };
export type EmergencyFrame = {
  mode: EmergencyMode; elapsedSeconds: number;
  negative: number; positive: number; center: number; siren: 'wail' | 'yelp' | null;
};
export const MAX_EMERGENCY_SNAPSHOT_AGE_MS = 1500;
const OFF: EmergencyFrame = Object.freeze({mode:'off',elapsedSeconds:0,negative:0,positive:0,center:0,siren:null});
export function emergencyFrame(state: EmergencySnapshot | null | undefined, nowMs: number, reducedMotion = false): EmergencyFrame {
  if (!state || !Number.isFinite(nowMs) || !Number.isFinite(state.changedAtMs) ||
      !Number.isFinite(state.receivedAtMs) || state.changedAtMs > state.receivedAtMs ||
      state.receivedAtMs > nowMs || nowMs-state.receivedAtMs > MAX_EMERGENCY_SNAPSHOT_AGE_MS ||
      !['lights','wail','yelp'].includes(state.mode)) return OFF;
  const elapsedSeconds=(nowMs-state.changedAtMs)/1000;
  // Alternating 1.25 Hz cycle, with a short dark interval between each side.
  const slot=(nowMs-state.changedAtMs)%800;
  const negative= reducedMotion ? .55 : slot<330 ? 1 : 0;
  const positive= reducedMotion ? .55 : slot>=400 && slot<730 ? 1 : 0;
  return {mode:state.mode,elapsedSeconds,negative,positive,center:reducedMotion?.55:Math.max(negative,positive)*.65,
    siren:state.mode==='wail'||state.mode==='yelp'?state.mode:null};
}
export function emergencyLens(frame: EmergencyFrame, side: 'negative-x'|'positive-x'|'center'): number {
  return side==='negative-x'?frame.negative:side==='positive-x'?frame.positive:side==='center'?frame.center:0;
}
