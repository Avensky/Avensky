import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { inspectStagingWorld, runStagingLap, type LapReport, type StagingRoomStatus } from "./stagingLap.mjs";
import { saveLap } from "../../reviews/archive";
import "./stagingLap.css";

import type { PalmFrame } from "./PalmDriveView";
const Camera = lazy(async () => ({default:(await import("./PalmDriveView")).PalmDriveView}));
type CameraMode = "chase" | "east" | "overview";
const journalKey = "avensky.staging.brzLap.v1";

function savedReports(): LapReport[] {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(journalKey) ?? "[]");
    if (Array.isArray(saved)) return saved.filter(report => report && typeof report.startedAt === "string").slice(0, 4);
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

function Measurements({ report }: { report: LapReport }) {
  const { bridge, palm, turn, pointLoma, exit5a } = report.checkpoints;
  return <section className="staging-lap-report">
    <h2>{exit5a ? "Exit 5A · " + exit5a.lane + " right" : report.routeKind === "palm" ? "Palm crest measurements" : "Loop measurements"}</h2>
    {report.error && <p role="alert">{report.error}</p>}
    {report.issues.map(issue => <p key={issue}>{issue}</p>)}
    {exit5a ? <>
      <progress aria-label="Exit 5A travel" value={exit5a.travelM} max={exit5a.lengthM || 1} />
      <p>{(exit5a.travelM/1609.344).toFixed(2)} of {(exit5a.lengthM/1609.344).toFixed(2)} mi · {exit5a.bendFrames} turn samples · {exit5a.westboundFrames} westbound samples</p>
      {exit5a.frames > 0 && <p>Peak {exit5a.peakMph.toFixed(1)} mph · Minimum tire contact {exit5a.minGrounded}/4 · Largest lane error {exit5a.maxLaneErrorM.toFixed(2)} m</p>}
    </> : pointLoma ? <>
      <p>Timed lap {(report.lapDistanceM/1609.344).toFixed(2)} mi · {pointLoma.lapSeconds ? pointLoma.lapSeconds.toFixed(2)+" s" : report.status === "driving" ? "In progress" : "Untimed"}</p>
      {pointLoma.frames > 0 && <p>Peak {pointLoma.peakMph.toFixed(1)} mph · Minimum tire contact {pointLoma.minGrounded}/4</p>}
      <p>{Object.entries(pointLoma.underpasses).map(([name,n])=>name+" · "+n+" samples").join(" / ")}</p>
    </> : null}
    {(exit5a || pointLoma) ? (
      <table><caption>Suspension travel and load</caption>
        <thead><tr><th>Wheel</th><th>Travel</th><th>Load</th></tr></thead>
        <tbody>{Object.entries((exit5a ?? pointLoma)!.wheels).map(([name,w])=>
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

export default function StagingLapCheck() {
  const [failedSave, setFailedSave] = useState(false);
  const [guide, setGuide] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [room, setRoom] = useState<StagingRoomStatus | null>(null);
  const [roomTask, setRoomTask] = useState<"checking" | "selecting" | "pavement" | null>(null);
  const [roomError, setRoomError] = useState("");
  const [progress, setProgress] = useState<LapReport | null>(null);
  const [history, setHistory] = useState<LapReport[]>(savedReports);
  const [receipt, setReceipt] = useState<Record<string,unknown>|null>(null);
  const [mode, setMode] = useState<CameraMode>("east");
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

  const inspectView = useCallback(async (view: CameraMode, alreadyOpen = false) => {
    setMode(view);
    if (alreadyOpen || owner.current || view === "chase") return;
    const task=new AbortController();
    owner.current=task;
    setRoomTask("checking");
    setError("");
    try {
      await inspectStagingWorld({signal:task.signal,onView:setReceipt});
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to open the installed crossing.");
    } finally {
      setRoomTask(null);
      owner.current=null;
    }
  }, []);
  useEffect(() => {
    if (location.origin !== "https://staging.avensky.com") return;
    const id = window.setTimeout(() => {
      if (location.hash==="#palm-east") void inspectView("east");
      if (location.hash==="#palm-overview") void inspectView("overview");
    },0);
    return ()=>window.clearTimeout(id);
  }, [inspectView]); // Open a read-only view on arrival, never start a drive from a link.

  function record(value: LapReport) {
    const next = [value, ...reports.current.filter(other => other.startedAt !== value.startedAt)].slice(0, 4);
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

  async function start(exitLane?: "inside" | "outside") {
    if (owner.current || (!exitLane && !guide)) return;
    if (!exitLane && guide && (!guide.size || guide.size > 16000000)) {
      setError("Choose a reviewed BRZ guide.");
      return;
    }
    const task = new AbortController();
    owner.current = task;
    setError("");
    setProgress(null);
    setRunning(true);
    frame.current=null;
    trace.current=[];
    setSample(0);
    setSamples(0);
    if(exitLane) setMode("chase"); else setReceipt(null);
    try {
      const route = exitLane ? {exitLane} : {routeBytes: await guide!.arrayBuffer()};
      if (task.signal.aborted) return;
      const result = await runStagingLap({ ...route, signal: task.signal,
        onReceipt: setReceipt,
        onFrame: pose=>{
          frame.current=pose;
          // Keep only the local car's pose in memory for the current run.
          // Never copy a session, roster or raw server packets to the journal.
          const last=trace.current.at(-1);
          if ((!last || Math.hypot(last.position[0]-pose.position[0],last.position[2]-pose.position[2]) >= .45) && trace.current.length<2200) {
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

  const previous = history.filter(report => report.startedAt !== progress?.startedAt);
  return <main className="staging-lap">
    <section>
      <h1>San Diego–Baja BRZ drive</h1>
      {!running && <a href="/reviews?laps">Review saved BRZ runs</a>}
      {failedSave && <p role="alert">Browser archive unavailable. Download this report before closing the tab.</p>}
      {location.origin === "https://staging.avensky.com" && <section aria-label="Palm Avenue cameras" className="palm-cameras">
        <div className="staging-lap-actions">
          <button type="button" aria-pressed={!!receipt && mode==="east"} disabled={!receipt && !!roomTask} onClick={()=>void inspectView("east",!!receipt)}>Palm looking east</button>
          <button type="button" aria-pressed={!!receipt && mode==="overview"} disabled={!receipt && !!roomTask} onClick={()=>void inspectView("overview",!!receipt)}>Interchange overview</button>
          {receipt && (running || samples>0) && <button type="button" aria-pressed={mode==="chase"} onClick={()=>setMode("chase")}>BRZ chase</button>}
          {receipt && !running && <button type="button" onClick={()=>setReceipt(null)}>Close view</button>}
        </div>
        {receipt && <Suspense fallback={<p role="status">Loading road camera…</p>}>
          <Camera receipt={receipt} mode={mode} frame={frame}/>
        </Suspense>}
        {receipt && mode==="chase" && !running && samples>1 && <label className="palm-scrub">
          Review this drive · {progress?.checkpoints.exit5a?.lane} right
          <input type="range" min={0} max={samples-1} value={sample} onChange={e=>{
            const index=Number(e.currentTarget.value);
            frame.current=trace.current[index]; setSample(index);
          }}/>
        </label>}
      </section>}
      <p>Exit 5A starts in Free Drive without a file. For a full lap, use a local guide that matches the installed room.</p>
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
