import { useMotionView } from "../store/session/networkViews";

import { windBearingLabel } from "./boatPropulsion";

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
