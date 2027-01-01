import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from "react";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { inspectStagingWorld, runStagingLap, type LapReport, type PalmMovement, type StagingRoomStatus } from "./stagingLap.mjs";
import { saveLap } from "../../reviews/archive";
import "./stagingLap.css";

import { palmViews, palmVistas, type CameraMode } from "./palmVistas";
import type { PalmFrame } from "./PalmDriveView";
const PalmSignalCheck = lazy(() => import("./PalmSignalCheck"));
const PalmBenchCheck = lazy(() => import("./PalmBenchCheck"));
const CoronadoStreetsCheck = lazy(() => import("./CoronadoStreetsCheck"));
const CoronadoIslandCheck = lazy(() => import("./CoronadoIslandCheck"));
const StrandNorthCheck = lazy(() => import("./StrandNorthCheck"));
const Camera = lazy(async () => ({default:(await import("./PalmDriveView")).PalmDriveView}));

const journalKey = "avensky.staging.brzLap.v1";

function savedReports(): LapReport[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(journalKey) ?? "[]");
    if (Array.isArray(saved)) return saved.filter(report => report && typeof report.startedAt === "string").slice(0, 5);
  } catch { /* The drive also works when tab storage is unavailable. */ }
  return [];
}

function duration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
}

function range(values: number[] | null | undefined, unit: string) {
  return values?.length === 2 ? values.map(value => value.toFixed(1)).join("–") + " " + unit : "Awaiting samples";
}

function saveReport(report: LapReport) {
  const file = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "Avensky-BRZ-" + (report.routeKind ?? "drive") + "-" + report.startedAt.replace(/[:.]/g, "-") + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function movementName(lane: PalmMovement) {
  if (lane === "flyoverLeft") return "I-5 North flyover · Left lane to the mainline";
  if (lane === "flyoverRight") return "I-5 North flyover · Right lane toward Main Street";
  if (lane === "west") return "Palm Avenue west · I-5 to the beach and Silver Strand fork";
  if (lane === "east") return "Palm Avenue east · Beach and Silver Strand fork to I-5";
  if (lane === "left") return "I-5 North · Inside left onto Palm Avenue West";
  if (lane === "outsideLeft") return "I-5 North · Outside left onto Palm Avenue West";
  if (lane === "straight") return "I-5 North · Straight across Palm Avenue";
  return "Exit 5A · " + lane + " right";
}

function Measurements({ report }: { report: LapReport }) {
  const { bridge, palm, turn, pointLoma, exit5a, palmNorth, palmFlyover, palmAvenue } = report.checkpoints;
  const movement = palmAvenue ?? palmFlyover ?? palmNorth ?? exit5a;
  return <section className="staging-lap-report">
    <h2>{movement ? movementName(movement.lane) : report.routeKind === "palm" ? "Palm crest measurements" : "Loop measurements"}</h2>
    {report.error && <p role="alert">{report.error}</p>}
    {report.issues.map(issue => <p key={issue}>{issue}</p>)}
    {movement ? <>
      <progress aria-label={movementName(movement.lane)} value={movement.travelM} max={movement.lengthM || 1} />
      <p>{(movement.travelM/1609.344).toFixed(2)} of {(movement.lengthM/1609.344).toFixed(2)} mi
        {palmAvenue && <> · {palmAvenue.junctions.length}/{palmAvenue.junctionCount} intersections</>}
        {palmFlyover && <> · Samples through the return merge {palmFlyover.returnFrames}, mainline merge {palmFlyover.mainlineFrames}, past the merge {palmFlyover.runoutFrames}</>}
        {palmNorth && <> · {palmNorth.signalFrames} junction samples · {palmNorth.outboundFrames} {palmNorth.lane === "straight" ? "northbound" : "westbound"} samples</>}
        {exit5a && <> · {exit5a.bendFrames} turn samples · {exit5a.westboundFrames} westbound samples</>}</p>
      {palmAvenue && palmAvenue.junctions.length > 0 && <p>{palmAvenue.junctions.join(" → ")}</p>}
      {movement.frames > 0 && <p>Peak {movement.peakMph.toFixed(1)} mph · Minimum tire contact {movement.minGrounded}/4 · Largest lane error {movement.maxLaneErrorM.toFixed(2)} m</p>}
    </> : pointLoma ? <>
      <p>Timed lap {(report.lapDistanceM/1609.344).toFixed(2)} mi · {pointLoma.lapSeconds ? pointLoma.lapSeconds.toFixed(2)+" s" : report.status === "driving" ? "In progress" : "Untimed"}</p>
      {pointLoma.frames > 0 && <p>Peak {pointLoma.peakMph.toFixed(1)} mph · Minimum tire contact {pointLoma.minGrounded}/4</p>}
      <p>{Object.entries(pointLoma.underpasses).map(([name,n])=>name+" · "+n+" samples").join(" / ")}</p>
    </> : null}
    {(movement || pointLoma) ? (
      <table><caption>Suspension travel and load</caption>
        <thead><tr><th>Wheel</th><th>Travel</th><th>Load</th></tr></thead>
        <tbody>{Object.entries((movement ?? pointLoma)!.wheels).map(([name,w])=>
          <tr key={name}><th scope="row">{name}</th><td>{range(w.compressionMm,"mm")}</td><td>{range(w.normalForceN,"N")}</td></tr>)}</tbody>
      </table>
    ) : report.routeKind === "palm"
      ? <p>Palm crest suspension {palm.status ?? "unverified"}. Travel {range(palm.compressionMm, "mm")}. Wheel load {range(palm.normalForceN, "N")}.</p>
      : <>
        <p>Coronado Bridge left front travel {range(bridge.compressionMm, "mm")}. Wheel load {range(bridge.normalForceN, "N")}.</p>
        <p>I-5 South turn {turn.onset
          ? "braking began at " + turn.onset.speedMph.toFixed(1) + " mph. Distance to minimum speed " + (turn.brakingDistanceM ?? 0).toFixed(1) + " m."
          : "brake onset awaiting samples."}</p>
      </>}
    {palm.crestWheelForces && <table>
      <caption>Palm crest · sample {palm.crestWheelForces.apexOffsetM.toFixed(1)} m from the apex</caption>
      <thead><tr><th>Corner</th><th>Travel</th><th>Load</th><th>Contact</th></tr></thead>
      <tbody>{Object.entries(palm.crestWheelForces.wheels).map(([corner, wheel]) =>
        <tr key={corner}><th scope="row">{corner}</th>
          <td>{Number.isFinite(wheel.compressionMm) ? wheel.compressionMm.toFixed(1) + " mm" : "Unavailable"}</td>
          <td>{Number.isFinite(wheel.normalForceN) ? wheel.normalForceN.toFixed(0) + " N" : "Unavailable"}</td>
          <td>{wheel.grounded ? "Grounded" : "Airborne"}</td></tr>)}</tbody>
    </table>}
    <button type="button" onClick={() => saveReport(report)}>Save telemetry JSON</button>
    <details><summary>All measured values</summary><pre>{JSON.stringify(report, null, 2)}</pre></details>
  </section>;
}

function RoomDetails({ room }: { room: StagingRoomStatus }) {
  const p = room.pavement;
  const matchingMain = room.regionalWorldId !== null && room.mainWorldId === room.regionalWorldId;
  return <div>
    <p>Active character <strong>{room.activeCharacterName ?? "unavailable"}</strong> · Game Master {room.gameMaster ? "yes" : "no"}</p>
    <p>Regional world <strong>{room.worldName ?? "unavailable"}</strong> (ID {room.regionalWorldId ?? "unassigned"}).
      {" "}Main world {room.mainWorldId ?? "unassigned"} · Garage world {room.garageWorldId ?? "unassigned"}.</p>
    {room.worldName && <p>Map {room.map ?? "unknown"} · {room.listed === null ? "listing unknown" : room.listed ? "listed" : "unlisted"}
      {" · "}{room.locked === null ? "lock unknown" : room.locked ? "locked" : "unlocked"}
      {" · "}{room.mode ?? "Free Drive"}</p>}
    {matchingMain ? <p role="status">{room.selected ? "Selection verified. " : ""}The regional room is the main world.</p>
      : room.mainWorldId !== null ? <p>A different main world is already selected.</p>
      : !room.gameMaster ? <p>The staging Game Master must select the regional Free Drive room before this drive can start.</p>
      : !room.eligible ? <p>The signed-in character or regional listing is unavailable for selection.</p> : null}
    {p && <section aria-label="Installed road coverage">
      <h3>Installed road coverage</h3>
      <p role="status">{p.covered}/{p.total} areas with pavement · {p.joined}/{p.total} connected legs · {p.step} m cells</p>
      {!!p.missing.length && <p>Missing pavement near {p.missing.join(", ")}.</p>}
      {!!p.gaps.length && <p>Gaps between nearest samples on {p.gaps.join(" · ")}.</p>}
      <p>The overhead map combines road levels. Check ramp connections, paint and tire contact in Free Drive.</p>
      {p.widths.map((line,i) => <p key={i}>{line}</p>)}
      <details><summary>Installed revision</summary><pre>{JSON.stringify(p.identity,null,2)}</pre></details>
    </section>}
  </div>;
}

function localPreview() {
  return ["#palm-signals","#palm-saturn-west", "#palm-saturn-east", "#palm-saturn-north", "#palm-saturn-south", "#palm-16th-saturn", "#palm-early-lefts", "#strand-north", "#coronado-island", "#coronado-streets"].includes(location.hash) ? location.hash : "";
}

export default function StagingLapCheck() {
  const [preview,setPreview]=useState(localPreview);
  const [failedSave, setFailedSave] = useState(false);
  const [guide, setGuide] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [room, setRoom] = useState<StagingRoomStatus | null>(null);
  const [roomTask, setRoomTask] = useState<"checking" | "selecting" | "pavement" | null>(null);
  const [roomError, setRoomError] = useState("");
  const [viewError, setViewError] = useState("");
  const [progress, setProgress] = useState<LapReport | null>(null);
  const [history, setHistory] = useState<LapReport[]>(savedReports);
  const [receipt, setReceipt] = useState<Record<string,unknown>|null>(null);
  const [mode, setMode] = useState<CameraMode>(() => location.hash === "#palm-benches" ? "benches" : "east");
  const [samples, setSamples] = useState(0);
  const [sample, setSample] = useState(0);
  const frame = useRef<PalmFrame|null>(null);
  const trace = useRef<PalmFrame[]>([]);
  const reports = useRef(history);
  const owner = useRef<AbortController | null>(null);

  useEffect(() => {
    document.getElementById("startup-screen")?.remove();
    const abort = () => owner.current?.abort();
    window.addEventListener("pagehide", abort);
    return () => { window.removeEventListener("pagehide", abort); abort(); };
  }, []);

  async function inspectView(view: CameraMode, installedBench = false) {
    if (owner.current && !receipt) return;
    setMode(view);
    setViewError("");
    // The station and seats ship with the client. Never compete with a
    // player's tab for Free Drive admission just to show the animation.
    if (receipt || view === "chase" || (view === "benches" && !installedBench)) return;
    const task=new AbortController();
    owner.current=task;
    setRoomTask("checking");
    try {
      await inspectStagingWorld({signal:task.signal,onView:setReceipt});
    } catch (reason) {
      setViewError(reason instanceof Error ? reason.message : "Unable to open the installed crossing.");
    } finally {
      setRoomTask(null);
      owner.current=null;
    }
  }
  const openLink = useEffectEvent(() => {
    if (owner.current) return;
    const local=localPreview();
    setPreview(local);
    if(local)return;
    const view = palmViews.find(key => location.hash === "#palm-"+key);
    if (view) void inspectView(view);
  });
  useEffect(() => {
    if (location.origin !== "https://staging.avensky.com") return;
    const id = window.setTimeout(openLink, 0);
    window.addEventListener("hashchange", openLink);
    return () => { window.clearTimeout(id); window.removeEventListener("hashchange", openLink); };
  }, []); // Never start a drive from a link.

  function record(value: LapReport) {
    const next = [value, ...reports.current.filter(other => other.startedAt !== value.startedAt)].slice(0, 5);
    void saveLap(value).then(() => setFailedSave(false), () => setFailedSave(true));
    reports.current = next;
    setHistory(next);
    try { sessionStorage.setItem(journalKey, JSON.stringify(next)); } catch { /* Current page still has the report. */ }
  }

  async function checkRoom(expectedWorldId?: number, checkPavement = false) {
    if (owner.current) return;
    const task = new AbortController();
    owner.current = task;
    setRoomTask(checkPavement ? "pavement" : expectedWorldId === undefined ? "checking" : "selecting");
    setRoomError("");
    setRoom(null);
    try {
      setRoom(await inspectStagingWorld({ signal: task.signal, expectedWorldId, checkPavement }));
    } catch (reason) {
      setRoomError(reason instanceof Error ? reason.message : "Could not check the staging room.");
    } finally {
      owner.current = null;
      setRoomTask(null);
    }
  }

  async function start(exitLane?: PalmMovement) {
    if (owner.current || (!exitLane && !guide)) return;
    if (!exitLane && guide && (!guide.size || guide.size > 16000000)) {
      setError("Choose a reviewed BRZ guide.");
      return;
    }
    const task = new AbortController();
    owner.current = task;
    setError("");
    setViewError("");
    setProgress(null);
    setRunning(true);
    frame.current=null;
    trace.current=[];
    setSample(0);
    setSamples(0);
    if(exitLane) setMode("chase"); else { setReceipt(null); setMode("east"); }
    try {
      const route = exitLane ? {exitLane} : {routeBytes: await guide!.arrayBuffer()};
      // Keep the full avenue available for replay in the same bounded trace.
      const spacing = exitLane === "east" || exitLane === "west" ? 1.5 : .45;
      if (task.signal.aborted) return;
      const result = await runStagingLap({ ...route, signal: task.signal,
        onReceipt: setReceipt,
        onFrame: pose=>{
          frame.current=pose;
          // Keep only the local car's pose in memory for the current run.
          // Never copy a session, roster or raw server packets to the journal.
          const last=trace.current.at(-1);
          if ((!last || Math.hypot(last.position[0]-pose.position[0],last.position[2]-pose.position[2]) >= spacing) && trace.current.length<2200) {
            const {position,rotation,wheels}=pose;
            const collider="collider" in pose ? pose.collider : undefined;
            trace.current.push({position,rotation,wheels,...(collider ? {collider} : {})});
          }
        },
        onProgress: setProgress, onJournal: record });
      setSamples(trace.current.length);
      setSample(Math.max(0,trace.current.length-1));
      setProgress(result);
      record(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The staging drive stopped.");
    } finally {
      owner.current = null;
      setRunning(false);
    }
  }

  if (preview === "#coronado-streets") return <Suspense fallback={<p role="status">Loading street network…</p>}>
    <CoronadoStreetsCheck/>
  </Suspense>;
  if (preview === "#coronado-island") return <Suspense fallback={<p role="status">Loading Coronado…</p>}>
    <CoronadoIslandCheck/>
  </Suspense>;
  if (preview === "#strand-north") return <Suspense fallback={<p role="status">Loading Silver Strand…</p>}>
    <StrandNorthCheck/>
  </Suspense>;
  if (preview) return <Suspense fallback={<p role="status">Loading Palm Avenue…</p>}>
    <PalmSignalCheck key={preview}/>
  </Suspense>;
  const reviewed = progress?.checkpoints.palmAvenue ?? progress?.checkpoints.palmFlyover ?? progress?.checkpoints.palmNorth ?? progress?.checkpoints.exit5a;
  const previous = history.filter(report => report.startedAt !== progress?.startedAt);
  return <main className="staging-lap">
    <section>
      <h1>{mode === "benches" ? "Palm Station · Garden court" : "San Diego–Baja BRZ drive"}</h1>
      {!running && mode !== "benches" && <a href="/reviews?laps">Review saved BRZ runs</a>}
      {failedSave && <p role="alert">Browser archive unavailable. Download this report before closing the tab.</p>}
      {location.origin === "https://staging.avensky.com" && <section aria-label="Palm Avenue cameras" className="palm-cameras">
        {!running && !roomTask && <a href="#palm-signals">Preview Palm intersections without joining Free Drive</a>}
        {!running && !roomTask && <a href="#strand-north">Preview 9th Street to Orange Avenue via Silver Strand without joining Free Drive</a>}
        {!running && !roomTask && <a href="#coronado-island">Explore Orange Avenue, Hotel del Coronado and the bridge</a>}
        {mode === "benches" && <>
          <AssetBoundary fallback={<div role="alert">
            <p>The bench preview couldn’t start. Check staging access and WebGL, then reload this tab.</p>
            <button type="button" onClick={() => location.reload()}>Reload preview</button>
          </div>}>
            <Suspense fallback={<p role="status">Loading Palm Station…</p>}>
              <PalmBenchCheck key={receipt ? "installed" : "preview"} receipt={receipt}/>
            </Suspense>
          </AssetBoundary>
          {!receipt && !viewError && <button type="button" disabled={!!roomTask || running}
            onClick={() => void inspectView("benches", true)}>Load surroundings from Free Drive</button>}
        </>}
        {viewError && <div role="alert">
          <p>{viewError}</p>
          <button type="button" disabled={!!roomTask || running} onClick={() => void inspectView(mode, true)}>Retry camera</button>
        </div>}
        {mode === "benches" && <h2>Other Palm Avenue cameras</h2>}
        <div className="staging-lap-actions">
          {palmViews.map(view=><button key={view} type="button" aria-pressed={(!!receipt || view==="benches") && mode===view}
            disabled={!receipt && (!!roomTask || running)} onClick={()=>void inspectView(view)}>{palmVistas[view].title}</button>)}
          {receipt && (running || samples>0) && <button type="button" aria-pressed={mode==="chase"} onClick={()=>setMode("chase")}>BRZ chase</button>}
          {(receipt || mode === "benches") && !running && <button type="button" disabled={!!roomTask}
            onClick={()=>{ setReceipt(null); setMode("east"); setViewError(""); }}>Close view</button>}
        </div>
        {receipt && mode !== "benches" && <Suspense fallback={<p role="status">Loading road camera…</p>}>
          <Camera receipt={receipt} mode={mode} frame={frame}/>
        </Suspense>}
        {receipt && mode==="chase" && !running && samples>1 && <label className="palm-scrub">
          Review this drive{reviewed && " · " + movementName(reviewed.lane)}
          <input type="range" min={0} max={samples-1} value={sample} onChange={e=>{
            const index=Number(e.currentTarget.value);
            frame.current=trace.current[index]; setSample(index);
          }}/>
        </label>}
      </section>}
      <p>Palm Avenue drives start in Free Drive without a file. For a full lap, use a local guide that matches the installed room.</p>
      <section aria-label="Staging room">
        <h2>Staging room</h2>
        <button type="button" disabled={running || roomTask !== null} onClick={() => void checkRoom()}>Check room status</button>
        <button type="button" disabled={running || roomTask !== null} onClick={() => void checkRoom(undefined,true)}>Check installed pavement</button>
        <p>The pavement check joins Free Drive briefly without spawning a car.</p>
        {roomTask && <p role="status">{roomTask === "pavement" ? "Checking installed roads…" : roomTask === "checking" ? "Checking the signed-in room…" : "Verifying the main world selection…"}</p>}
        {roomError && <p role="alert">{roomError}</p>}
        {room && <RoomDetails room={room} />}
        {room?.eligible && room.regionalWorldId !== null && <button type="button" disabled={running || roomTask !== null}
          onClick={() => void checkRoom(room.regionalWorldId!)}>Set San Diego–Baja as main world</button>}
      </section>
      {location.origin === "https://staging.avensky.com" && <section aria-label="Exit 5A">
        <h2>I-5 South to Palm Avenue West</h2>
        <p>Start a stock BRZ at Exit 5A. The car follows your chosen lane through the right turn and stops on Palm Avenue. Keep this tab open.</p>
        <div className="staging-lap-actions">
          <button type="button" disabled={running || roomTask !== null} onClick={() => void start("inside")}>Drive inside right</button>
          <button type="button" disabled={running || roomTask !== null} onClick={() => void start("outside")}>Drive outside right</button>
        </div>
      </section>}
      {location.origin === "https://staging.avensky.com" && <section aria-label="I-5 North at Palm Avenue">
        <h2>I-5 North at Palm Avenue</h2>
        <p>Take the exit in a stock BRZ. Turn left onto westbound Palm Avenue or cross the intersection to rejoin I-5 North.</p>
        <div className="staging-lap-actions">
          <button type="button" disabled={running || roomTask !== null} onClick={() => void start("left")}>Drive inside left onto Palm West</button>
          <button type="button" disabled={running || roomTask !== null} onClick={() => void start("outsideLeft")}>Drive outside left onto Palm West</button>
          <button type="button" disabled={running || roomTask !== null} onClick={() => void start("straight")}>Drive straight to I-5 North</button>
        </div>
      </section>}
      {location.origin === "https://staging.avensky.com" && <section aria-label="I-5 North flyover">
        <h2>Palm East to I-5 North</h2>
        <p>Drive the stock BRZ over Palm and through both merges. The left lane joins I-5 and the right lane continues toward Main Street.</p>
        <div className="staging-lap-actions">
          <button type="button" disabled={running || roomTask !== null} onClick={() => void start("flyoverLeft")}>Drive left flyover lane</button>
          <button type="button" disabled={running || roomTask !== null} onClick={() => void start("flyoverRight")}>Drive right flyover lane</button>
        </div>
      </section>}
      {location.origin === "https://staging.avensky.com" && <section aria-label="Full Palm Avenue">
        <h2>Palm Avenue · I-5 to the beach and Silver Strand fork</h2>
        <p>Follow the stock BRZ past each intersection. Keep this tab open until the car stops.</p>
        <div className="staging-lap-actions">
          <button type="button" disabled={running || roomTask !== null} onClick={() => void start("west")}>Drive west to the fork</button>
          <button type="button" disabled={running || roomTask !== null} onClick={() => void start("east")}>Drive east to I-5</button>
        </div>
      </section>}
      <label htmlFor="lap-guide">Other routes · local guide</label>
      <input id="lap-guide" type="file" accept=".json,application/json" disabled={running}
        onChange={event => { setGuide(event.target.files?.[0] ?? null); setError(""); }} />
      <div className="staging-lap-actions">
        <button type="button" disabled={!guide || running || roomTask !== null} onClick={() => void start()}>Start BRZ lap</button>
        <button type="button" disabled={!running} onClick={() => owner.current?.abort()}>Stop drive</button>
        <a href="/" aria-disabled={running} onClick={event => { if (running) event.preventDefault(); }}>Return to Garage</a>
      </div>
      {error && <p role="alert">{error}</p>}
      <p role="status">{progress?.status ?? (running ? "Connecting" : "Ready")}{progress?.phase ? " · " + progress.phase : ""}</p>
      {progress && <>
        <dl>
          <div><dt>Distance driven</dt><dd>{(progress.distanceM / 1609.344).toFixed(2)} mi</dd></div>
          <div><dt>Speed</dt><dd>{progress.speedMph.toFixed(1)} mph</dd></div>
          <div><dt>Simulation time</dt><dd>{duration(progress.elapsedSeconds)}</dd></div>
        </dl>
        <Measurements report={progress} />
      </>}
      {previous.map(report => <details key={report.startedAt}><summary>Saved {report.routeKind ?? "drive"} · {report.status} · {report.startedAt}</summary>
        <Measurements report={report} />
      </details>)}
    </section>
  </main>;
}
