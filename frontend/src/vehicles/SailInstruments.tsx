import { useMotionView } from "../store/session/networkViews";

export function windBearingLabel(angle: number | null) {
  if (angle === null) return "Calm";
  const degrees = Math.round(Math.abs(angle));
  if (degrees === 0) return "Dead ahead";
  if (degrees === 180) return "Astern";
  return `${degrees}° ${angle > 0 ? "starboard" : "port"}`;
}

export function SailInstruments() {
  const sheet = useMotionView(state => {
    const trim = state.getMe()?.sail_trim;
    return trim ? Math.round(trim[0] * 100) : undefined;
  });
  const wind = useMotionView(state => {
    const trim = state.getMe()?.sail_trim;
    return trim ? windBearingLabel(trim[1]) : undefined;
  });
  if (sheet === undefined || wind === undefined) return null;
  return <dl className="sail-instruments" aria-label="Sailing instruments">
    <div><dt>Sheet</dt><dd>{sheet}%</dd></div>
    <div><dt>Wind from</dt><dd>{wind}</dd></div>
  </dl>;
}
