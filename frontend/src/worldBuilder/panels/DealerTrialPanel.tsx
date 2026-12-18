import { useEffect, useRef, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { type createDealerRun, demoSpec, lap, trialPose } from "../generation/dealerTrial";
import { vehicleAsset } from "../vehicles/vehicleCatalog";

type DealerRun = ReturnType<typeof createDealerRun>;

export function DealerTrialPanel({ run, leave, showroom, goal }: {
  run: DealerRun; leave: () => void; showroom: string; goal: boolean;
}) {
  const [sample, setSample] = useState(run.read());
  const keys = useRef({ throttle: false, brake: false });
  const complete = sample.status === "passed" || sample.status === "delivered" || sample.status === "missed";
  useEffect(() => {
    if (complete) return;
    const inputs = keys.current;
    let frame = 0, last = performance.now(), display = 0;
    const release = () => { inputs.throttle = inputs.brake = false; last = performance.now(); };
    const step = (now: number) => {
      run.tick((now - last) / 1000, inputs.throttle, inputs.brake);
      last = now;
      if (now - display >= 66 || run.read().status !== "driving") {
        setSample(run.read());
        display = now;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", release);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", release);
      release();
    };
  }, [complete, run]);

  function pedal(which: "brake" | "throttle", label: string) {
    const up = () => { keys.current[which] = false; };
    return <button className="ww-button chamfered-frame" type="button" style={{ touchAction: "none", userSelect: "none" }}
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        keys.current[which] = true;
      }}
      onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onBlur={up}
      onKeyDown={e => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault(); e.stopPropagation(); keys.current[which] = true;
        }
      }}
      onKeyUp={e => { if (e.key === " " || e.key === "Enter") up(); }}>{label}</button>;
  }

  const { x, z } = trialPose(sample.distance);
  const name = vehicleAsset(sample.car)?.label;
  const remaining = lap - sample.distance;
  const stop = sample.speed * sample.speed / (2 * demoSpec(sample.car).brake);
  const cue = sample.speed > 0 && remaining <= stop + Math.max(1, sample.speed * .24);
  return <section className="ww-route" aria-label="Showroom demo">
    <strong>{name} · assisted test drive</strong>
    <svg viewBox="-31 -23 62 46" width="100%" aria-label="Oval with three checkpoints and a gold return bay">
      <rect x="-31" y="-23" width="62" height="46" fill="#132430"/>
      <ellipse rx="23" ry="17" stroke="#42586b" strokeWidth="6" fill="none"/>
      <path d="M-26 0h6M0 -20v6M20 0h6" stroke="#85e0e4" strokeWidth=".8"/>
      <rect x="-5" y="14" width="10" height="6" fill="#e8bb5b"/>
      <text y="1" textAnchor="middle" fill="white" fontSize="5">{Math.round(3.6 * sample.speed)} km/h</text>
      <text y="7" textAnchor="middle" fill="#afdadd" fontSize="3.3">{sample.gates} / 3 gates</text>
      <circle cx={x} cy={z} r="1.8" fill="white" stroke="#19323c" strokeWidth=".5"/>
    </svg>
    {!complete && <>
      <p className="ww-route-note">Hold the accelerator. Steering follows the oval. Brake to a stop inside the gold bay after the third gate.</p>
      <strong>{cue ? "Brake now" : remaining < 5 ? "Stop in the bay" : Math.ceil(remaining) + " m to return"}</strong>
      <div className="ww-route-actions">{pedal("brake", "Brake")}{pedal("throttle", "Accelerate")}</div>
    </>}
    {sample.status === "missed" && <p role="status">You passed the bay. Try again and brake earlier.</p>}
    {sample.status === "passed" && <WorldButton className="ww-primary" onPress={() => {
      run.takeKeys();
      setSample(run.read());
    }}>Preview key handover</WorldButton>}
    {sample.status === "delivered" && <div role="status" style={{ padding: 12, border: "1px solid #e8bb5b", background: "#132430", color: "#fff" }}>
      <small style={{ color: "#e8bb5b" }}>{goal ? "★ DREAM CAR" : "KEY HANDOVER"} · PREVIEW</small>
      <h3>{name}</h3>
      <p>{showroom} · {Math.round(lap)} m · 3 gates</p>
      <p>You stopped within {Math.abs(remaining).toFixed(1)} m of the mark.</p>
    </div>}
    <p className="ww-route-note">Preview only. No AVB is spent and your garage stays unchanged.</p>
    <WorldButton onPress={leave}>Back to the lot</WorldButton>
  </section>;
}
