import { useCallback, useEffect, useRef, useState } from "react";
import { build, forget, historyEntries, save, type Item, type Picture, type Decision } from "./archive";
import { disposeStudy, renderStudy, studyInfo } from "./roadStudy";
import "./reviews.css";

const sites = {
  exit5a: ["Exit 5A · Outside", "I-5 South to Palm West", "Follow the curb lane into Imperial Beach. The left pocket ends at the light. Use World Editor → My world for the driveable draft."],
  exit5aInner: ["Exit 5A · Inside", "Second right onto Palm", "Stay to the right of the left-turn pocket. Follow the inside turn into the lane beside the curb lane. The signal is static."],
  palm: ["Palm Avenue", "I-5 North flyover", "Two lanes climb to the deck. Check the crest, both shoulders and the open space below. The lower crossing is illustrative."],
  i5: ["Interstate 5", "Divided mainline", "Check four through lanes in each direction, the center separation and continuous edge lines."],
  strand: ["Silver Strand", "Coastal highway", "Check two lanes in each direction and room outside the edge lines on both sides."],
  coronado: ["Coronado Bridge", "Shared deck", "Check three lanes toward the mainland and two toward the island. Test the southbound exit separately in Free Drive."],
};
const cameras = { driver: "Driver", aerial: "Aerial", profile: "Side profile" };
type Site = keyof typeof sites;
type Camera = keyof typeof cameras;
type Actions = { write: (item: Item) => Promise<void>; remove: (id: string) => void };
const runs = "https://github.com/Avensky/Avensky/actions/workflows/road-reviews.yml";
const short = (id: string) => id.slice(0, 8);
const when = (item: Item) => new Date(item.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function download(data: Blob, name: string) {
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.download = name;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function exportData(item: Item) {
  download(new Blob([JSON.stringify({ ...item, jpeg: undefined }, null, 2)], { type: "application/json" }),
    "Avensky-" + item.kind + "-" + short(item.build) + "-" + item.at + ".json");
}

function ImageView({ frame }: { frame: Picture }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(frame.jpeg);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [frame.jpeg]);
  return <img ref={ref} data-testid={frame.kind === "live" ? "live-frame" : "saved-frame"}
    alt={frame.kind === "live" ? "Saved Free Drive frame" : frame.site + " " + frame.camera + " study"} />;
}

function DecisionPanel({ frame, write, remove }: Actions & { frame: Picture }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(frame.note ?? "");
  async function decide(decision?: Decision) {
    setBusy(true);
    try { await write({ ...frame, decision, note: note.trim() }); }
    finally { setBusy(false); }
  }
  return <section className="rv-verdict">
    <p className="rv-kicker">Local feedback</p>
    <h2 data-testid="decision">{frame.decision ?? "Awaiting review"}</h2>
    <textarea aria-label="Review note" rows={3} maxLength={1200} value={note} onChange={e => setNote(e.target.value)}
      placeholder="What should change here?" />
    <div className="rv-row">
      <button data-testid="approve" className="rv-solid" disabled={busy} onClick={() => void decide("Approved")}>Approve {frame.kind === "study" ? "view" : "frame"}</button>
      <button data-testid="changes" disabled={busy} onClick={() => void decide("Changes requested")}>Request changes</button>
      {note.trim() !== (frame.note ?? "") && <button disabled={busy} onClick={() => void decide(frame.decision)}>Save note</button>}
    </div>
    <p className="rv-muted">Saved in this browser. Feedback applies only to this image and stays separate from deployment.</p>
    <div className="rv-row rv-small">
      <button onClick={() => download(frame.jpeg, "Avensky-" + frame.kind + "-" + short(frame.build) + "-" + frame.at + ".jpg")}>Save JPG</button>
      <button onClick={() => exportData(frame)}>Details JSON</button>
      {frame.kind === "live" && <button onClick={() => remove(frame.id)}>Delete</button>}
    </div>
  </section>;
}

function SiteReview({ site, camera, items, write, remove, ready }: Actions & {
  site: Site; camera: Camera; items: Item[]; ready: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [position, setPosition] = useState(36);
  const [baseline, setBaseline] = useState("");
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<ReturnType<typeof studyInfo>>();
  const [snapshot, setSnapshot] = useState<Picture>();
  const id = ["study", build, site, camera, position].join("/");
  const stored = items.find((f): f is Picture => f.kind === "study" && f.id === id);
  const active = stored ?? (snapshot?.id === id ? snapshot : undefined);
  const previous = items.filter((f): f is Picture => f.kind === "study" && f.site === site &&
    f.camera === camera && f.position === position && f.build !== build);
  const compare = previous.find(p => p.id === baseline);
  useEffect(() => {
    const node = canvas.current!;
    return () => disposeStudy(node);
  }, []);
  useEffect(() => {
    const node = canvas.current!;
    let stopped = false;
    const tick = requestAnimationFrame(async () => {
      try {
        const study=site.startsWith("exit5a")?await import("./exit5aStudy"):{renderStudy,studyInfo};
        if(stopped)return;
        study.renderStudy(node, site, camera, position / 100);
        setDetail(study.studyInfo(site));
        setError("");
        if (!stored && ready) node.toBlob(jpeg => {
          if (stopped) return;
          if (!jpeg) return setError("Could not capture this study.");
          const frame: Picture = { id, jpeg, site, camera, position, build, kind: "study", at: Date.now() };
          setSnapshot(frame);
          if (position === 36) void write(frame);
        }, "image/jpeg", .92);
      } catch {
        setError("The builder could not draw this section. Check the automated run for this build.");
      }
    });
    return () => { stopped = true; cancelAnimationFrame(tick); };
  }, [camera, id, position, ready, site, stored, write]);

  return <>
    <div className="rv-grid">
      <div>
        <div className={"rv-images" + (compare ? " rv-pair" : "")}>
          <figure>
            <canvas data-testid="study-canvas" aria-label={sites[site][0] + " " + cameras[camera]} width="1280" height="720" ref={canvas} />
            <figcaption>Builder · {short(build)}</figcaption>
          </figure>
          {compare && <figure><ImageView frame={compare} /><figcaption>{short(compare.build)} · {compare.decision ?? "Saved"}</figcaption></figure>}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="rv-scrub">
          <label htmlFor="rv-position">Position {position}%</label>
          <input id="rv-position" type="range" min="0" max="100" value={position} onChange={e => setPosition(+e.target.value)} />
          <button onClick={() => setPosition(36)}>Reset view</button>
        </div>
        {site.startsWith("exit5a") && <div className="rv-row" role="group" aria-label="Exit landmarks">
          {Object.entries({"Split":7,"Climb":24,"Signal":36,"Turn":56,"Palm West":88}).map(([label,value])=>
            <button key={label} aria-pressed={position===value} onClick={()=>setPosition(value)}>{label}</button>)}
        </div>}
        <div className="rv-facts">{detail && <>
          <span><b>{detail.laneCount}</b> travel lanes</span>
          <span><b>{Math.round(detail.length)} m</b> section</span>
          <span><b>{detail.gradeMin.toFixed(1)} to {detail.gradeMax.toFixed(1)}%</b> grade</span>
        </>}</div>
        <p className="rv-muted">Each default view saves automatically on this device. To keep another position, add a note or decision.</p>
        {previous.length ? <label>Compare the same view
          <select value={compare?.id ?? ""} onChange={e => setBaseline(e.target.value)}>
            <option value="">Current only</option>
            {previous.map(f => <option key={f.id} value={f.id}>{short(f.build)} · {when(f)} · {f.decision ?? "Saved"}</option>)}
          </select>
        </label> : <p className="rv-muted">Comparison becomes available when another build has this same camera and position.</p>}
      </div>
      <aside>
        <p className="rv-kicker">Generated section</p>
        <h2>{sites[site][1]}</h2>
        <p>{sites[site][2]}</p>
        {active && !error && <DecisionPanel key={active.id} frame={active} write={write} remove={remove} />}
      </aside>
    </div>
  </>;
}

const pages = { studies: "Road builder", live: "Free Drive", laps: "BRZ runs", history: "Saved views" };
type Page = keyof typeof pages;
function initialPage(): Page {
  const query = new URLSearchParams(location.search);
  return (Object.keys(pages) as Page[]).find(p => query.has(p)) ?? "studies";
}

function Journal({ items, page, write, remove }: Actions & {items: Item[]; page: Page}) {
  const [chosen, setChosen] = useState("");
  const [second, setSecond] = useState("");
  const rows = items.filter(item => item.kind === (page === "live" ? "live" : page === "laps" ? "lap" : "study"));
  const current = rows.find(entry => entry.id === chosen) ?? rows[0];
  if (!current) return <section className="rv-empty">
    {page === "live" ? <>
      <h2>Capture the road you actually drive</h2>
      <p>Open the garage, enter the world and choose Save frame. Return here to compare the rendered road with another drive.</p>
      <a className="rv-solid" href="/?review-drive">Open garage</a>
    </> : page === "laps" ? <>
      <h2>No BRZ runs saved here yet</h2>
      <p>Start a guided drive with the matching private route. Checkpoints save here while the lap tab stays open.</p>
      <a className="rv-solid" href="/?ib-loop-check">Open BRZ checks</a>
    </> : <><h2>No saved studies yet</h2><p>Open a road and camera to start a comparison history.</p></>}
  </section>;
  const other = rows.find((r): r is Picture => r.kind !== "lap" && r.id === second && r.id !== current.id);
  function label(item: Item) {
    const context = item.kind === "lap" ? (item.report.routeKind ?? "Drive") + " · " + item.report.status :
      (item.kind === "study" ? sites[item.site as Site]?.[0] + " · " + item.camera + " " + item.position + "%" : "World " + item.world)
      + " · " + (item.decision ?? "Saved");
    return context + " · " + short(item.build) + " · " + when(item);
  }
  return <>
    <div className="rv-pickers">
      <label>Saved on this device
        <select value={current.id} onChange={e => { setChosen(e.target.value); setSecond(""); }}>
          {rows.map(f => <option key={f.id} value={f.id}>{label(f)}</option>)}
        </select>
      </label>
      {current.kind !== "lap" && rows.length > 1 && <label>Compare with
        <select value={other?.id ?? ""} onChange={e => setSecond(e.target.value)}>
          <option value="">One image</option>
          {rows.filter(f => f.id !== current.id).map(f => <option key={f.id} value={f.id}>{label(f)}</option>)}
        </select>
      </label>}
    </div>
    {current.kind === "lap" ? <section className="rv-panel">
      <p className="rv-kicker">{current.report.status === "driving" ? "Checkpoint saved · finish unverified" : current.report.status}</p>
      <h2>{current.report.phase}</h2>
      <p>{(current.report.distanceM/1609.344).toFixed(2)} miles · {current.report.elapsedSeconds.toFixed(1)} s · {Math.round(current.report.speedMph)} mph at last sample</p>
      {current.report.identity && <p>World {current.report.identity.worldId} · Manifest {short(current.report.identity.manifest)} · Collision {short(current.report.identity.collision)}</p>}
      {current.report.error && <p role="alert">{current.report.error}</p>}
      {current.report.issues.map((message, i) => <p key={i}>{message}</p>)}
      <div className="rv-row">
        <button onClick={() => exportData(current)}>Download report</button>
        <button onClick={() => remove(current.id)}>Delete report</button>
      </div>
      <details><summary>Suspension, contact and braking samples</summary>
        <pre>{JSON.stringify(current.report.checkpoints, null, 2)}</pre>
      </details>
    </section> : <div className="rv-grid">
      <div className={"rv-images" + (other ? " rv-pair" : "")}>
        {[current, ...(other ? [other] : [])].map(f => <figure key={f.id}>
          <ImageView frame={f} />
          <figcaption>{short(f.build)} · {when(f)}</figcaption>
          {f.kind === "live" && <p>{Math.round(f.mph)} mph · {f.grounded === undefined ? "Contact unavailable" : f.grounded + "/4 tires grounded"} · Map {short(f.revision)}<br />
            Position {[f.x, f.y, f.z].map(n => n.toFixed(1)).join(", ")} m
            {f.manifest && <> · Manifest {short(f.manifest)}</>}</p>}
        </figure>)}
      </div>
      <aside>
        <p className="rv-kicker">{current.kind === "live" ? "Free Drive capture" : "Builder study"}</p>
        <h2>{current.kind === "live" ? "World " + current.world : sites[current.site as Site]?.[0]}</h2>
        <DecisionPanel key={current.id} frame={current} write={write} remove={remove} />
        {current.kind === "study" && <button onClick={() => remove(current.id)}>Delete saved view</button>}
      </aside>
    </div>}
  </>;
}

export default function Reviews() {
  const [page, setPage] = useState<Page>(initialPage);
  const [site, setSite] = useState<Site>(()=>new URLSearchParams(location.search).has("exit5a")?"exit5a":"palm");
  const [camera, setCamera] = useState<Camera>(()=>new URLSearchParams(location.search).has("exit5a")?"aerial":"driver");
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [update, setUpdate] = useState("");
  useEffect(() => {
    let active = true;
    void historyEntries().then(entries => {
      if (active) { setItems(entries); setStatus("ready"); }
    }, () => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (location.origin !== "https://staging.avensky.com") return;
    const abort = new AbortController();
    async function checkBuild() {
      if (document.hidden) return;
      try {
        const response = await fetch("/review-build.json", { cache: "no-store", redirect: "error", signal: abort.signal });
        if (!response.ok) return;
        const { commit } = await response.json();
        if (typeof commit === "string" && /^[a-f0-9]{40}$/.test(commit)) setUpdate(commit === build ? "" : commit);
      } catch { /* Keep the current review visible during reconnect. */ }
    }
    void checkBuild();
    const timer = window.setInterval(checkBuild, 30000);
    document.addEventListener("visibilitychange", checkBuild);
    return () => { abort.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", checkBuild); };
  }, []);
  const write = useCallback(async (item: Item) => {
    try {
      await save(item);
      setItems(all => [item, ...all.filter(f => f.id !== item.id)]);
    } catch { setStatus("error"); }
  }, []);
  function remove(id: string) {
    if (!window.confirm("Remove this item and its feedback from this browser?")) return;
    void forget(id).then(() => setItems(all => all.filter(item => item.id !== id)), () => setStatus("error"));
  }
  function show(next: Page) {
    history.replaceState(null, "", location.pathname + "?" + next);
    setPage(next);
  }
  return <main className="rv">
    <header>
      <div className="rv-brand"><span aria-hidden="true">A</span> AVENSKY <small>STAGING</small></div>
      <div className="rv-row">
        <a href={runs} target="_blank" rel="noreferrer">Automated captures ↗</a>
        <a href="/?ib-loop-check">BRZ checks</a><a className="rv-solid" href="/?review-drive">Drive on staging →</a>
      </div>
    </header>
    {update && <p className="rv-banner" role="status">Build {short(update)} is available. Save your notes first. <button onClick={() => location.reload()}>Load update</button></p>}
    {status === "error" && <p role="alert">Local history could not be read or saved. Check your staging login and browser storage. Download images before leaving.</p>}
    <div className="rv-intro">
      <h1>Road reviews</h1>
      <a title={build} href={"https://github.com/Avensky/Avensky/commit/" + build} rel="noreferrer" target="_blank">Client {short(build)} ↗</a>
    </div>
    <nav aria-label="Review source">
      {(Object.keys(pages) as Page[]).map(p => <button key={p} aria-pressed={page === p} onClick={() => show(p)}>{pages[p]}</button>)}
    </nav>
    {page === "studies" ? <>
      <p className="rv-description">These sample roads use the game’s lane builder with estimated grades. Open Free Drive for images of the installed world.</p>
      <div className="rv-tools">
        <div className="rv-row" role="group" aria-label="Road">
          {(Object.keys(sites) as Site[]).map(s => <button key={s} aria-pressed={site === s} data-testid={"site-" + s} onClick={() => setSite(s)}>{sites[s][0]}</button>)}
        </div>
        <div className="rv-row rv-small" role="group" aria-label="Camera">
          {(Object.keys(cameras) as Camera[]).map(c => <button key={c} aria-pressed={camera === c} data-testid={"camera-" + c} onClick={() => setCamera(c)}>{cameras[c]}</button>)}
        </div>
      </div>
      <SiteReview key={site + camera} site={site} camera={camera} write={write} remove={remove} items={items} ready={status !== "loading"} />
    </> : <>
      <p className="rv-description">{page === "live" ? "Choose Drive on staging and enter the world. Save frame captures the game canvas and vehicle readings here." :
        page === "laps" ? "BRZ checks require the matching local route guide. Keep the drive tab open. A saved checkpoint can survive a disconnect, but the run ends." :
          "Generated views and feedback across client builds. These images do not verify the installed world."}</p>
      {status === "loading" ? <p>Opening local archive…</p> : <Journal key={page} page={page} items={items} write={write} remove={remove} />}
    </>}
    <footer>
      <span>Local history stays in this browser. Clearing site data removes it.</span>
      <div className="rv-row"><a href="/previews/freeway-atlas.html">Freeway atlas</a><a href="/?fleet-check">Vehicle inspector</a><a href="/">Garage</a></div>
    </footer>
  </main>;
}
