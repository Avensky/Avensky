import { useEffect, useRef, useState } from "react";
import { setWardrobeGarment } from "../characters/wardrobeGarments";
import type { CharacterChoice } from "../characters/characterCatalog";
import { drawPair, isPairScene, pairActions, previewReply, previewTransition,
  type PairScene, type PreviewInput, type PreviewPhase, type Reply } from "./pairMotion";
import type { SocialCommand } from "./types";

type Mark = "Keep" | "Revise" | "Cut";
type Draft = { scenes: PairScene[]; swim: CharacterChoice };

function readDraft(data: Record<string, unknown>): Draft | null {
  const scenes: unknown = data.scenes;
  const cast = data.cast as { A?: { rig: string; age: number; bra: string; briefs: string }; B?: { age: number; rig: string } } | undefined;
  const a = cast?.A, b = cast?.B;
  if (data.version !== 1 || !Array.isArray(scenes) || !scenes.length ||
      !scenes.every(isPairScene) || new Set(scenes.map(s => s.id)).size !== scenes.length ||
      !a || !b || !Number.isInteger(a.age) || !Number.isInteger(b.age) || a.age < 18 || b.age < 18 ||
      a.rig !== "mara-vega" || b.rig !== "jules-okafor" ||
      a.bra !== "vesper-swim-10-top" || a.briefs !== "vesper-swim-10-bottom") return null;
  // Prepare a disposable fitting here. Never write through the wardrobe or player store.
  const look: CharacterChoice = { id: a.rig, outfit: "dockwear", removedClothing: ["top", "corset", "skirt"], bra: true };
  const top = setWardrobeGarment(look, "bra", a.bra);
  const swim = setWardrobeGarment(top, "briefs", a.briefs);
  return { scenes, swim };
}

function Take({ scene, swim }: { scene: PairScene; swim: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const action = pairActions[scene.motion];
  const [phase, setPhase] = useState<PreviewPhase>("ready");
  const [banter, setBanter] = useState(false);
  const [branch, setBranch] = useState<Reply>("waiting");
  const reply = action ? previewReply(phase) : branch;
  const [playing, setPlaying] = useState(false);
  const time = useRef(0);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let last = performance.now();
    const paint = (now: number) => {
      if (playing) time.current += Math.max(0, Math.min(0.08, (now - last) / 1000));
      last = now;
      drawPair(ctx, scene.motion, reply, time.current, swim);
      if (playing) frame = requestAnimationFrame(paint);
    };
    paint(last);
    return () => cancelAnimationFrame(frame);
  }, [scene, reply, playing, swim]);
  function choose(next: Reply) {
    time.current = 0;
    setBranch(next);
    setPlaying(next !== "waiting");
  }
  function simulate(input: PreviewInput) {
    const next = previewTransition(phase, input);
    setPhase(next);
    if (next === "ready") setBanter(false);
    time.current = 0;
    setPlaying(next === "accepted");
  }
  return <>
    <canvas ref={canvas} width={960} height={540} style={{ width: "100%", maxHeight: "34vh", objectFit: "contain" }}
      aria-label={scene.title + " · full-body motion study"} />
    {action ? <div aria-live="polite">
      <p>{action} · {scene.moodA} / {scene.moodB}</p>
      {phase === "ready" && <button type="button" onClick={() => simulate("invite")}>Vesper · Offer {action}</button>}
      {phase === "offered" && <>
        <p>Vesper → Rook · {action}</p>
        <button type="button" onClick={() => simulate("accept")}>Rook · Accept</button>
        <button type="button" onClick={() => simulate("decline")}>Decline</button>
      </>}
      {phase === "declined" && <p>Invitation closed quietly.</p>}
      {phase === "accepted" && <>
        <p>{scene.beatA} {scene.beatB}</p>
        <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Resume"}</button>
        <button type="button" aria-pressed={banter} onClick={() => setBanter(!banter)}>
          {banter ? "Hide banter" : "Show optional banter"}
        </button>
        {banter && <><p>Vesper — {scene.a}</p><p>Rook — {scene.b}</p><p>Vesper — {scene.after}</p></>}
      </>}
      {phase !== "ready" && <button type="button" onClick={() => simulate("stop")}>
        {phase === "offered" ? "Withdraw" : phase === "declined" ? "Reset" : "Stop and reset"}
      </button>}
    </div> : <>
      <p>Vesper · {scene.moodA} — {scene.a}</p>
      <small>{scene.beatA}</small>
      {reply === "waiting" ? <>
        <p>Choose Rook’s reply</p>
        <button type="button" style={{ whiteSpace: "normal", height: "auto" }} onClick={() => choose("yes")}>{scene.b}</button>
        <button type="button" style={{ whiteSpace: "normal", height: "auto" }} onClick={() => choose("no")}>{scene.no}</button>
      </> : <div aria-live="polite">
        <p>Rook · {reply === "yes" ? scene.moodB : "reserved"} — {reply === "yes" ? scene.b : scene.no}</p>
        {reply === "yes" && <small>{scene.beatB}</small>}
        <p>Vesper — {reply === "yes" ? scene.after : scene.respect}</p>
        <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Resume"}</button>
        <button type="button" onClick={() => choose("waiting")}>Stop and reset</button>
      </div>}
    </>}
  </>;
}

export function PairReview({ command, busy }: { command: SocialCommand; busy: boolean }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [id, setId] = useState("");
  const [swim, setSwim] = useState(false);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [invalid, setInvalid] = useState(false);
  const scene = draft?.scenes.find(s => s.id === id);
  async function open() {
    const data = await command("pair_scenes_get", {}, "Review loaded");
    if (!data) return;
    const result = readDraft(data);
    setInvalid(!result);
    if (result) {
      setDraft(result);
      setId(result.scenes[0].id);
      setSwim(false);
    }
  }
  if (!draft || !scene) return <section className="social-card">
    <h2>Game Master · Paired scenes</h2>
    <button type="button" disabled={busy} onClick={() => void open()}>Review adult cast</button>
    {invalid && <p role="alert">This scene draft is incompatible.</p>}
  </section>;
  const fitted = draft.swim.garments?.bra && draft.swim.garments?.briefs;
  return <section className="social-card">
    <h2>Paired scenes · Admin preview</h2>
    <label>Scene<select value={id} onChange={e => setId(e.target.value)}>
      {draft.scenes.map(s => <option key={s.id} value={s.id}>{s.category} · {s.tag} · {s.title} {marks[s.id]}</option>)}
    </select></label>
    <p>{scene.place} · Drawn rehearsal with two adult stand-ins</p>
    {fitted && <button type="button" aria-pressed={swim} onClick={() => setSwim(!swim)}>
      {swim ? "Return to daywear" : "Try Side tie 10 and swim shorts"}
    </button>}
    <Take key={scene.id} scene={scene} swim={swim && !!fitted} />
    <p>Session notes · {Object.keys(marks).length} of {draft.scenes.length} reviewed</p>
    {(["Keep","Revise","Cut"] as const).map(mark =>
      <button type="button" key={mark} aria-pressed={marks[id] === mark}
        onClick={() => setMarks({ ...marks, [id]: mark })}>{mark}</button>)}
    <a download="Avensky-pair-review.json" href={"data:application/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify({version: 1, marks}, null, 2))}>Export notes</a>
    <button type="button" onClick={() => setDraft(null)}>Close review</button>
  </section>;
}
