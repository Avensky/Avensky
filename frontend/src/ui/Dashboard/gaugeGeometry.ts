export const degrees = (radians: number) => radians * 180 / Math.PI;

export const MPH_TO_KPH = 1.609344;
export const SPEED_START = Math.PI / 3;
export const SPEED_SWEEP = 4 * Math.PI / 3;
export const SPEED_MAX_KPH = 260;
export const SPEED_MAX_MPH = 160;

export interface DialTick { value: number; angle: number; major: boolean; medium: boolean }

// Build a scale once, rather than painting or counting its marks per frame.
export function linearTicks(max: number, minorStep: number, majorStep: number, angleFor: (value: number) => number): readonly DialTick[] {
  if (!(max > 0 && minorStep > 0 && majorStep >= minorStep) || !Number.isInteger(max / minorStep)) throw new Error("Invalid dial divisions");
  return Array.from({ length: max / minorStep + 1 }, (_, index) => {
    const value = index * minorStep;
    return { value, angle: angleFor(value), major: value % majorStep === 0, medium: value % (majorStep / 2) === 0 };
  });
}

// Both the SVG cluster and the cockpit texture use one physical scale per
// needle. For example, 160 mph stops just before 260 km/h.
export const speedFaceMax = (kph = SPEED_MAX_KPH) => Math.max(80, Math.ceil(kph / 20) * 20);
export const speedAngle = (kph: number, maxKph = SPEED_MAX_KPH) => SPEED_START + kph / maxKph * SPEED_SWEEP;
export function speedTicks(maxKph: number) {
  const mphMax = Math.floor(maxKph / MPH_TO_KPH / 5) * 5;
  return [
    linearTicks(mphMax, 5, maxKph <= 160 ? 10 : 20, value => speedAngle(value * MPH_TO_KPH, maxKph)),
    linearTicks(maxKph, 5, 20, value => speedAngle(value, maxKph)),
  ] as const;
}
export const [MPH_TICKS, KPH_TICKS] = speedTicks(SPEED_MAX_KPH);

export const RPM_START = 3 * Math.PI / 4, RPM_END = 2 * Math.PI - Math.PI / 36;
export const rpmFaceMax = (rpm = 9000) => Math.max(1000, Math.ceil(rpm / 500) * 500);
export const rpmAngle = (rpm: number, max: number) => RPM_START + Math.min(1, Math.max(0, rpm / max)) * (RPM_END - RPM_START);
export const rpmTicks = (max: number) => linearTicks(max / 1000, .25, 1, value => rpmAngle(value * 1000, max));

// Follow the left outer edge of the neighboring RPM circle, not the speed hub.
// Matches the 36% / 40% cluster layout and its 5% overlap.
export const SPEED_LAMP_POSITIONS = [
  // FR-S reference: blue high beam is right of the speed hub, level with it.
  { x: 154, y: 108 },
  ...[190, 175, 160].map(angle => ({
  x: 283 + 130 * Math.cos(angle * Math.PI / 180),
  y: 100 + 130 * Math.sin(angle * Math.PI / 180),
}))];

export function arcPath(x: number, y: number, radius: number, start: number, end: number) {
  return `M ${x + radius * Math.cos(start)} ${y + radius * Math.sin(start)} A ${radius} ${radius} 0 ${end - start > Math.PI ? 1 : 0} 1 ${x + radius * Math.cos(end)} ${y + radius * Math.sin(end)}`;
}
