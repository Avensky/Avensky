import { useLayoutEffect, useState, useSyncExternalStore, useRef } from "react";
import {
  limits,
  settle,
  surfaces,
  testLimits,
  validTune,
  zero,
  type Tune,
  type Adjustments,
} from "../../vehicles/tuning/geometry.ts";
import {
  bump,
  commitTune,
  observeTune,
  previewTune,
  savedTune,
  currentTune,
} from "../../vehicles/tuning/store.ts";
import { readings } from "../preview/workshopTuning.ts";
import { garageSpec, subscribeGarageSpecs } from "../../net/garageSpecs.ts";
import { rideFor, subscribeRide } from "../../net/rideSetup.ts";
import { suspensionView } from "../preview/suspensionPreview.ts";
import type { RideView } from "./SuspensionShop.tsx";

export type TunerView = RideView | "rear" | "backWheel" | "nose" | "finish";
type TunerProps = {
  vehicle: string;
  view: (v: TunerView) => void;
  close: () => void;
  reduced?: boolean;
  standalone?: boolean;
};
const inches = (mm: number) => (mm > 0 ? "+" : "") + (mm / 25.4).toFixed(2) + " in";
const menu = ["Fitment", "Springs", "Physics", "Surfaces"];
const axles = ["front", "rear", "both"] as const;
const label = {
  travel: "Wheel position",
  offset: "Wheel offset",
  width: "Tire width",
  height: "Ride height",
  spring: "Spring rate",
  damping: "Damping ratio",
  brakes: "Brake force",
  bias: "Front brake bias",
  speed: "Test speed",
  drag: "Drag coefficient",
};
const ends = {
  travel: ["Back", "Forward"],
  offset: ["In", "Out"],
  width: ["Narrow", "Wide"],
  height: ["Lower", "Lift"],
};
type Control = keyof typeof label;
const same = (a: Tune, b: Tune) => JSON.stringify(a) === JSON.stringify(b);
const mm = (n: number) => (n / 25.4).toFixed(2) + " in";
function Slider({
  name,
  value,
  range,
  change,
  display,
  hint,
}: {
  name: Control;
  value: number;
  range: readonly [number, number];
  change: (value: number) => void;
  display: string;
  hint?: string;
}) {
  const [min, max] = range;
  return (
    <div className="gt-row" data-controller-row>
      <div>
        <b>{label[name]}</b>
        <small>{hint}</small>
        <output>{display}</output>
      </div>
      <div>
        <button
          type="button"
          aria-label={"Decrease " + label[name]}
          disabled={value <= min}
          onClick={() => change(value - 1)}
        >
          −
        </button>
        <input
          type="range"
          data-adjust={name}
          min={min}
          max={max}
          step={1}
          value={value}
          aria-label={label[name]}
          aria-valuetext={display}
          onChange={(e) => change(+e.target.value)}
          style={{ backgroundSize: ((value - min) / (max - min)) * 100 + "% 3px, 100% 3px" }}
        />
        <button
          type="button"
          aria-label={"Increase " + label[name]}
          disabled={value >= max}
          onClick={() => change(value + 1)}
        >
          +
        </button>
      </div>
    </div>
  );
}
export function GarageTuner({ vehicle, view, close, reduced, standalone }: TunerProps) {
  const installed = useSyncExternalStore(observeTune, () => savedTune(vehicle));
  useSyncExternalStore(subscribeGarageSpecs, () => garageSpec(vehicle));
  const roadMM = useSyncExternalStore(subscribeRide, () => suspensionView(vehicle).roadMM);
  useSyncExternalStore(subscribeRide, () => rideFor(vehicle));
  const [t, set] = useState(installed),
    [compare, see] = useState(false),
    [page, open] = useState(0);
  const [axle, choose] = useState<(typeof axles)[number]>("both");
  const [message, tell] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const active = compare ? installed : t,
    dirty = !same(t, installed);
  const stats = readings(vehicle, active);
  const baseline = readings(vehicle, { ...installed, speed: active.speed });
  // Replace the active draft directly, so dragging never flashes the saved paint or pose.
  const release = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    release.current = previewTune(vehicle, active);
  }, [active, vehicle]);
  useLayoutEffect(() => () => release.current?.(), [vehicle]);
  const edit = (next: Tune) => {
    set(next);
    see(false);
    tell("");
  };
  const select = (index: number) => {
    open(index);
    view(index === 3 ? "finish" : "side");
  };
  const patchAxle = (field: keyof Adjustments, n: number) => {
    const [min, max] = limits[field];
    const adjust = (key: "front" | "rear") => {
      if (axle !== "both" && axle !== key) return t[key];
      const value = axle === "both" ? t[key][field] + (n - t.front[field]) : n;
      return { ...t[key], [field]: Math.max(min, Math.min(max, value)) };
    };
    edit({ ...t, front: adjust("front"), rear: adjust("rear") });
  };
  function control(name: keyof typeof testLimits) {
    return (
      <Slider
        key={name}
        name={name}
        value={t[name]}
        range={testLimits[name]}
        display={
          name === "speed" ? t.speed + " MPH" : name === "drag" ? (t.drag / 100).toFixed(2) : t[name] + "%"
        }
        change={(n) => edit({ ...t, [name]: n })}
      />
    );
  }
  function exportFile() {
    const fileURL = URL.createObjectURL(
      new Blob([JSON.stringify({ format: "avensky-tune-1", vehicle, settings: t }, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = fileURL;
    link.download = vehicle + "-tune.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(fileURL), 2000);
  }
  async function importFile(f?: File) {
    if (!f) return;
    try {
      if (f.size > 8192) throw Error();
      const doc = JSON.parse(await f.text());
      if (doc.format !== "avensky-tune-1" || doc.vehicle !== vehicle || !validTune(doc.settings))
        throw Error();
      edit(doc.settings);
      tell("Imported for preview. Save to keep this setup.");
    } catch {
      tell("Choose a valid preset for this vehicle.");
    }
  }
  const fmt = (n: number) => n.toFixed(1);
  const field = axle === "rear" ? "rear" : "front";
  const graph = Array.from({ length: 121 }, (_, i) =>
    [i * 3, 29 - settle(i / 60, stats.freq, active.damping / 100)].join(","),
  ).join(" ");
  const motion =
    stats.outer > 35 || stats.inner > 25 || Math.min(t.front.height, t.rear.height) + roadMM < -35;
  return (
    <div className="gt" role="region" aria-label="Vehicle tuning">
      <div className="gt-bar" data-controller-row>
        <button type="button" data-tune-close onClick={close}>
          ‹ {standalone ? "Bodywork" : "Performance"}
        </button>
        <small>{compare ? "Saved view" : dirty ? "Preview" : "Local setup"}</small>
      </div>
      <h2>
        Tuning <em>Workshop</em>
      </h2>
      <div className="gt-tabs" data-controller-row>
        {menu.map((title, i) => (
          <button
            type="button"
            key={title}
            data-tune-page={i}
            aria-pressed={page === i}
            onClick={() => select(i)}
          >
            {title}
          </button>
        ))}
      </div>
      {page === 0 && (
        <>
          <div className="gt-choice" data-controller-row>
            {axles.map((a) => (
              <button
                type="button"
                key={a}
                data-axle={a}
                aria-pressed={axle === a}
                onClick={() => {
                  choose(a);
                  view(a === "both" ? "side" : a === "front" ? "arch" : "backWheel");
                }}
              >
                {a === "both" ? "Both axles" : a}
              </button>
            ))}
          </div>
          {(Object.keys(limits) as (keyof Adjustments)[]).map((name) => {
            const n = t[field][name],
              pair = axle === "both" && t.front[name] !== t.rear[name];
            return (
              <Slider
                key={name}
                name={name}
                range={limits[name]}
                value={n}
                change={(v) => patchAxle(name, v)}
                display={pair ? inches(t.front[name]) + " / " + inches(t.rear[name]) : inches(n)}
                hint={ends[name].join(" / ")}
              />
            );
          })}
          <div className="gt-metrics">
            <span>
              Front tire<b>{mm(stats.front.width)}</b>
            </span>
            <span>
              Rear tire<b>{mm(stats.rear.width)}</b>
            </span>
            <span>
              Wheelbase<b>{mm(stats.span * 1000)}</b>
            </span>
          </div>
          <div className="gt-choice" data-controller-row>
            <button type="button" onClick={() => view("side")}>
              Side
            </button>
            <button type="button" onClick={() => view(axle === "rear" ? "backWheel" : "arch")}>
              Wheel gap
            </button>
            <button type="button" onClick={() => view("nose")}>
              Track view
            </button>
          </div>
          <p className={motion ? "gt-caution" : ""}>
            {motion
              ? "Check fender and suspension clearance at this setting."
              : "Adjust in 1 mm steps. Height adds to the installed road tune."}
          </p>
        </>
      )}
      {page === 1 && (
        <>
          {control("spring")}
          {control("damping")}
          <div className="gt-row">
            <div>
              <b>Settling test</b>
              <small>2 sec</small>
              <output>{stats.freq.toFixed(2)} Hz</output>
            </div>
          </div>
          <svg
            className="gt-graph"
            role="img"
            aria-label="Body motion after a 32 mm compression"
            viewBox="0 0 360 76"
          >
            <path d="M0 29H360M90 0V76M180 0V76M270 0V76" stroke="currentColor" opacity=".25" />
            <polyline points={graph} fill="none" stroke="currentColor" strokeWidth="2.5" />
          </svg>
          <button
            type="button"
            data-controller-row
            data-tune-bump
            disabled={reduced}
            onClick={() => bump(vehicle)}
          >
            {reduced ? "Animation off · Reduced motion" : "Compress & release"}
          </button>
          <p>
            Release 1.26 in of compression. The graph estimates spring and damper response over two seconds.
          </p>
        </>
      )}
      {page === 2 && (
        <>
          {control("speed")}
          {control("bias")}
          {control("brakes")}
          {control("drag")}
          <div className="gt-metrics">
            <span>
              Stop est.<b>{fmt(stats.stop / 0.3048)} ft</b>
            </span>
            <span>
              Saved at {active.speed}
              <b>{fmt(baseline.stop / 0.3048)} ft</b>
            </span>
            <span>
              Drag loss<b>{fmt(stats.dragHP)} hp</b>
            </span>
            <span>
              CG height<b>{mm(stats.cg * 1000)}</b>
            </span>
            <span>
              Front load<b>{fmt(stats.load * 100)}%</b>
            </span>
            <span>
              Braking<b>{fmt(stats.brakingLoad * 100)}%</b>
            </span>
          </div>
          <p>
            Limited by {stats.limiting.toLowerCase()}. Level road, fixed brake bias, estimated frontal area{" "}
            {fmt(stats.projected * 10.764)} ft². No reaction time or downforce.
          </p>
        </>
      )}
      {page === 3 && (
        <>
          <div data-controller-row data-controller-columns="2" className="gt-surfaces">
            {surfaces.map((s, i) => (
              <button
                key={s}
                type="button"
                data-surface={s}
                aria-pressed={s === t.surface}
                onClick={() => edit({ ...t, surface: s })}
              >
                <i className={"gt-chip gt-chip-" + i} />
                {s}
              </button>
            ))}
          </div>
          <p>
            Swap the body texture. Glass, trim, lights and original files stay intact. Factory restores the
            original paint response.
          </p>
          <div className="gt-choice" data-controller-row>
            <button type="button" onClick={() => view("finish")}>
              Paint close-up
            </button>
            <button type="button" onClick={() => view("side")}>
              Side
            </button>
          </div>
        </>
      )}
      <div className="gt-controls" data-controller-row>
        <button type="button" onClick={() => edit(zero)}>
          Reset
        </button>
        <button type="button" onClick={() => file.current?.click()}>
          Import
        </button>
        <button type="button" onClick={exportFile}>
          Export
        </button>
      </div>
      <input
        hidden
        ref={file}
        type="file"
        accept=".json"
        onChange={(e) => {
          void importFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <p role="status">
        {message ||
          (vehicle === "supra-1998" ? "1998 uses proxy physics. " : "") +
            "Visual setup and estimates only. Driving stays unchanged."}
      </p>
      <div className="gt-actions" data-controller-row>
        <button type="button" onClick={() => edit(installed)} disabled={!dirty} data-tune-discard>
          Discard
        </button>
        <button
          type="button"
          disabled={!dirty}
          aria-pressed={compare}
          onClick={() => see(!compare)}
          data-tune-compare
        >
          {compare ? "Show edit" : "Compare"}
        </button>
        <button
          type="button"
          disabled={!dirty || compare}
          data-tune-save
          onClick={() =>
            tell(commitTune(vehicle, t) ? "Saved on this device." : "Saved for this session only.")
          }
        >
          {dirty ? "Save tune" : "Saved"}
        </button>
      </div>
    </div>
  );
}

export function TuningHud({ vehicle, name }: { vehicle: string; name: string }) {
  const selected = useSyncExternalStore(observeTune, () => currentTune(vehicle));
  useSyncExternalStore(subscribeGarageSpecs, () => garageSpec(vehicle));
  useSyncExternalStore(subscribeRide, () => rideFor(vehicle));
  const stats = readings(vehicle, selected);
  return (
    <aside className="vehicle-studio-details gt-hud" aria-label="Tuning estimates">
      <header className="hud-id">
        <h2>{name}</h2>
        <span>Estimate</span>
      </header>
      <dl>
        <div>
          <dt>CG height</dt>
          <dd>{mm(stats.cg * 1000)}</dd>
        </div>
        <div>
          <dt>Front load</dt>
          <dd>{(stats.load * 100).toFixed(1)}%</dd>
        </div>
        <div>
          <dt>Front track</dt>
          <dd>{mm(stats.front.track * 1000)}</dd>
        </div>
        <div>
          <dt>Rear track</dt>
          <dd>{mm(stats.rear.track * 1000)}</dd>
        </div>
      </dl>
      <dl>
        <div>
          <dt>Stop · {selected.speed} MPH</dt>
          <dd>{(stats.stop / 0.3048).toFixed(1)} ft</dd>
        </div>
        <div>
          <dt>Air drag</dt>
          <dd>{(stats.drag / 4.44822).toFixed(1)} lbf</dd>
        </div>
        <div>
          <dt>Shift · 0.5 g</dt>
          <dd>{(stats.rollFraction * 100).toFixed(1)}%</dd>
        </div>
      </dl>
    </aside>
  );
}
