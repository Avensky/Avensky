import { useInstalledNitrous } from "./cabinLayout";
import { hasNitrousFit } from "../../vehicles/nitrousFits";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { boxerRecording, hasStagedBoxer, stagedBoxerStatus, subscribeStagedBoxer } from "../../audio/boxerRecording";
import { localBoxer, setLocalBoxer } from "../../audio/localBoxer";
import { isBoxerCoupe } from "../../audio/boxerAudio";
import { startEngineRev } from "../../audio/engineRev";
import { unlockVehicleAudio } from "../../audio/sharedAudio";
import { useVehicleAudioSettings } from "../../audio/vehicleAudioSettings";
import { useGameStore } from "../../store/presentation/gameStore";
import { buildFor, subscribeRide } from "../../net/rideSetup";
import { garageSpec, subscribeGarageSpecs } from "../../net/garageSpecs";
import {
  chooseKit,
  editPart,
  engineParts,
  engineStats,
  installedEngine,
  installEngine,
  kits,
  sameEngine,
  type EnginePart,
  type Kit,
  type Setup,
} from "../../vehicles/engine/engineBuild";
import {
  currentEngine,
  presentEngine,
  watchEngine,
  type EngineShot,
} from "../../vehicles/engine/enginePreview";
import { hasBay } from "../../vehicles/engine/enginePose";
import factory from "../../vehicles/engine/factory.webp";
import single from "../../vehicles/engine/single.webp";
import twin from "../../vehicles/engine/twin.webp";
import blower from "../../vehicles/engine/blower.webp";
import { getVehicleTuningLimits } from "./vehiclePerformance";

const art = { factory, single, twin, blower };
const parts = {
  turbo: "Boost stage",
  intake: "Intake",
  exhaust: "Exhaust",
  intercooler: "Intercooler",
  radiator: "Radiator",
  nitrous: "Nitrous",
};
const signed = (n: number) => (n > 0 ? "+" : "") + n + "%";
function useInstalled(vehicle: string) {
  const build = useSyncExternalStore(subscribeRide, () => buildFor(vehicle));
  useSyncExternalStore(subscribeGarageSpecs, () => garageSpec(vehicle));
  return useMemo(() => installedEngine(vehicle, build), [vehicle, build]);
}
const stagingMessages = {
  loading: "Loading recordings from staging…",
  ready: "Staging recordings ready.",
  failed: "Using default audio. Press Rev to retry.",
};
function BoxerRecordings({ stop }: { stop: () => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const automatic = hasStagedBoxer();
  const staged = useSyncExternalStore(subscribeStagedBoxer, stagedBoxerStatus);
  const [loaded, setLoaded] = useState<"device" | "session" | null>(null);
  const [working, setWorking] = useState(true);
  const [warning, setWarning] = useState("");
  useEffect(() => {
    let active = true;
    void localBoxer().then(current => {
      if (!active) return;
      // Warm the bank while the driver is choosing a kit. Rev keeps its own
      // bounded wait, and a slow connection never blocks the controls.
      if (!current) void boxerRecording();
      setLoaded(current ? current.persisted ? "device" : "session" : null);
      setWorking(false);
    });
    return () => { active = false; };
  }, []);
  async function select(file: File | null) {
    stop();
    setWorking(true);
    setWarning("");
    try {
      const recording = await setLocalBoxer(file);
      if (!recording) void boxerRecording();
      setLoaded(recording ? recording.persisted ? "device" : "session" : null);
    } catch {
      setWarning(file ? "Choose BRZ-Recordings.wav from the sound studio." : "Could not remove the saved recording.");
    } finally { setWorking(false); }
  }
  return (
    <div className="es-recordings">
      <input type="file" hidden ref={picker} accept=".wav,audio/wav" aria-label="BRZ recordings"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void select(file);
        }} />
      <button type="button" disabled={working} onClick={() => loaded ? void select(null) : picker.current?.click()}>
        {loaded ? "Remove recordings" : automatic ? "Use local WAV" : "Load recordings"}
      </button>
      <p role="status">
        {warning || (loaded ? (loaded === "device" ? "Recorded audio on this device." : "Recorded audio for this session.") :
          automatic ? stagingMessages[staged] : "Use the BRZ sound studio WAV on this device.")}
      </p>
      {(loaded || automatic) && (
        <p>
          Adapted GT86 audio by{" "}
          <a href="https://freesound.org/people/dezoris/sounds/191194/" target="_blank" rel="noreferrer">dezoris</a>
          {" · "}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
        </p>
      )}
    </div>
  );
}
export function EngineShop({
  vehicle,
  view,
  onInstalled,
  reduced = false,
  hood = hasBay(vehicle),
  camera,
}: {
  vehicle: string;
  view: (shot: EngineShot) => void;
  onInstalled?: (stages: Record<string, number>) => void;
  reduced?: boolean;
  hood?: boolean;
  camera?: EngineShot;
}) {
  const bottle = useInstalledNitrous(vehicle);
  const installed = useInstalled(vehicle);
  const [draft, change] = useState<Setup>(installed);
  const [compare, setCompare] = useState(false);
  const [support, setSupport] = useState(false);
  const [localShot, setShot] = useState<EngineShot>("bay");
  const shot = camera ?? localShot;
  const [pulse, spin] = useState(0);
  const [status, tell] = useState("");
  const selected = compare ? installed : draft;
  const sound = useGameStore((state) => state.sound);
  const audible = useVehicleAudioSettings((s) => s.enabled && s.master > 0 && s.engines > 0) && sound;
  const stopRev = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => () => stopRev.current?.(), [vehicle, selected, audible]);
  function rev() {
    stopRev.current?.();
    const fail = () => tell("Engine audio is unavailable.");
    const runtime = unlockVehicleAudio();
    if (!runtime) return fail();
    stopRev.current = startEngineRev(runtime, vehicle, selected, useVehicleAudioSettings.getState, fail);
    if (!reduced && selected.kit !== "factory" && shot !== "car") spin((n) => n + 1);
  }
  const dirty = !sameEngine(installed, draft);
  const limit = getVehicleTuningLimits(vehicle).maxStage;
  const stats = engineStats(vehicle, selected);
  const release = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    release.current = presentEngine({ vehicle, setup: selected, shot, pulse });
  }, [vehicle, selected, shot, pulse]);
  useLayoutEffect(() => () => release.current?.(), [vehicle]);
  function frame(s: EngineShot) {
    setShot(s);
    view(s);
  }
  function edit(next: Setup) {
    change(next);
    tell("");
    setCompare(false);
    if (shot === "car" && next !== installed) frame("bay");
  }
  function install() {
    const { stages, persisted } = installEngine(vehicle, draft);
    onInstalled?.(stages);
    tell(persisted ? "Installed on this device." : "Installed for this session only.");
  }
  function stage(part: EnginePart) {
    return (
      <div className="es-stage" key={part} data-controller-row role="group" aria-label={parts[part]}>
        <span>{parts[part]}</span>
        {Array.from({ length: limit + 1 }, (_, i) => (
          <button
            type="button"
            key={i}
            disabled={compare}
            aria-label={parts[part] + " · " + (i ? "Stage " + i : "Stock")}
            data-engine-part={part}
            data-stage={i}
            aria-pressed={(selected.stages[part] ?? 0) === i}
            onClick={() => edit(editPart(vehicle, draft, part, i))}
          >
            {i || "Stock"}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="es" aria-label="Engine upgrades" role="group">
      <div className="es-title" data-controller-row>
        <h2>Engine</h2>
        <small>{compare ? "Comparing · installed" : dirty ? "Preview" : "Installed"}</small>
        <button
          type="button"
          data-engine-rev
          disabled={!audible}
          aria-label={`Rev ${kits[selected.kit].name} engine`}
          title={audible ? "Play a short engine rev" : "Enable sound and raise engine volume to preview"}
          onClick={rev}
        >
          Rev
        </button>
      </div>
      <div className="es-nav" data-controller-row>
        {["Induction", "Supporting parts"].map((label, i) => (
          <button
            type="button"
            data-engine-page={i}
            key={label}
            aria-pressed={support === !!i}
            onClick={() => setSupport(!!i)}
          >
            {label}
          </button>
        ))}
      </div>
      {support ? (
        <div className="es-support">
          {engineParts.slice(1).filter(part => part !== "nitrous" || bottle).map(stage)}
          <p>Intake and exhaust add drive force. Intercooler and radiator improve cooling. {bottle ? "Nitrous is fitted." : hasNitrousFit(vehicle) && "Fit a bottle under Performance → Engine → Nitrous bottles."}</p>
        </div>
      ) : (
        <>
          <div className="es-grid" data-controller-row data-controller-columns="2">
            {(Object.keys(kits) as Kit[]).map((k) => (
              <button
                type="button"
                disabled={compare}
                key={k}
                aria-pressed={selected.kit === k}
                data-kit={k}
                onClick={() => edit(chooseKit(draft, k))}
              >
                <img src={art[k]} alt="" draggable={false} />
                <strong>{kits[k].name}</strong>
                {installed.kit === k && <span aria-label="Installed">✓</span>}
              </button>
            ))}
          </div>
          <p>{kits[selected.kit].note}</p>
          {stage("turbo")}
          <p>All three kits share the same power gain at each stage.</p>
          {isBoxerCoupe(vehicle) && <BoxerRecordings stop={() => stopRev.current?.()} />}
        </>
      )}
      <div className="es-specs">
        <div>
          <small>Est. power</small>
          <b>{stats.power}</b>
        </div>
        <div>
          <small>{stats.capped ? "Force cap" : "Drive force"}</small>
          <b>{signed(stats.gain)}</b>
        </div>
        <div>
          <small>Cooling</small>
          <b>{signed(stats.cooling)}</b>
        </div>
      </div>
      <div className="es-cameras" data-controller-row>
        {(["bay", "detail", "car"] as const).map((key, i) => (
          <button
            type="button"
            key={key}
            aria-pressed={shot === key}
            data-engine-view={key}
            onClick={() => frame(key)}
          >
            {[hood ? "Engine bay" : "Under hood", "Close-up", "Whole car"][i]}
          </button>
        ))}
        {!reduced && (
          <button
            type="button"
            data-engine-spin
            disabled={selected.kit === "factory"}
            onClick={() => {
              if (shot !== "detail") frame("detail");
              spin((n) => n + 1);
            }}
          >
            Test spin
          </button>
        )}
      </div>
      <p role="status">
        {compare
          ? "Showing the installed setup. Resume to keep editing."
          : status ||
            (!hood
              ? "Preview with a fitted hood and support rod."
              : dirty
                ? "Changes are temporary until you apply them."
                : "Select a kit to preview it under the hood.")}
      </p>
      <div className="es-actions" data-controller-row>
        <button type="button" disabled={!dirty} data-engine-discard onClick={() => edit(installed)}>
          Discard
        </button>
        <button
          type="button"
          disabled={!dirty}
          data-engine-compare
          aria-pressed={compare}
          onClick={() => setCompare(!compare)}
        >
          {compare ? "Resume" : "Compare"}
        </button>
        <button type="button" disabled={!dirty || compare} data-engine-apply onClick={install}>
          {dirty ? "Apply" : "Applied"}
        </button>
      </div>
    </div>
  );
}
export function EngineHud({ vehicle, name }: { vehicle: string; name: string }) {
  const installed = useInstalled(vehicle);
  const setup = useSyncExternalStore(watchEngine, () => currentEngine(vehicle))?.setup ?? installed;
  const stats = engineStats(vehicle, setup);
  return (
    <aside className="vehicle-studio-details gt-hud" aria-label="Engine estimates">
      <header className="hud-id">
        <h2>{name}</h2>
        <span>{sameEngine(installed, setup) ? "Installed" : "Preview"}</span>
      </header>
      <dl>
        <div>
          <dt>Est. power</dt>
          <dd>{stats.power}</dd>
        </div>
        <div>
          <dt>0–60 MPH</dt>
          <dd>{stats.acceleration}</dd>
        </div>
        <div>
          <dt>Top speed</dt>
          <dd>{stats.speed}</dd>
        </div>
      </dl>
      <dl>
        <div>
          <dt>Induction</dt>
          <dd>{kits[setup.kit].name}</dd>
        </div>
        <div>
          <dt>Boost stage</dt>
          <dd>{setup.stages.turbo || "Stock"}</dd>
        </div>
        <div>
          <dt>Cooling</dt>
          <dd>{signed(stats.cooling)}</dd>
        </div>
      </dl>
    </aside>
  );
}
