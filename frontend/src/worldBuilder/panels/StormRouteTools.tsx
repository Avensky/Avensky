import { useMemo, useState } from "react";
import rehearsal from "../../../../avenlab-server/src/assets/university-tornado-trial.json";
import { tornadoMapFraction } from "../../world/tornadoTrack";
import { WorldButton } from "../components/WorldEditorChrome";
import { footprint, updatePiece, type LayoutObject, type WorldLayout } from "../document/layoutDocument";
import { withLayoutMap, type MapDocument } from "../document/mapDocument";
import { isStormStrip, routeConflict, stripTrack, universityPreviewConflict } from "../document/tornadoRoute";
import { StormPath } from "../scene/StormPath";
import { layoutAction, useLayoutStore } from "../state/layoutStore";

export function StormRouteTile() {
  return <svg viewBox="0 0 180 96" aria-hidden="true" width="100%" height="100%">
    <path fill="#172d40" d="M0 0h180v96H0z"/>
    <path fill="#355465" d="M0 67 32 53 52 62 126 46 180 60V96H0Z"/>
    <path d="M25 80Q85 76 150 67m-12-5 12 5-10 8" fill="none" stroke="#67f9db" strokeWidth="3"/>
    <path d="M40 23q10-12 39-7T139 18M47 30q35 9 78-2M60 39q24 6 53-1M73 48q12 4 31-1M82 56q6 3 14-1M84 64l6-1"
      stroke="#dbe9ef" strokeWidth="5" strokeLinecap="round" fill="none"/>
  </svg>;
}

function RoutePlan({ doc, strip, reverse, blocked, seconds }: {
  doc: WorldLayout; strip: LayoutObject; reverse: boolean; blocked: boolean; seconds?: number;
}) {
  const [x, , z] = strip.position;
  const path = stripTrack(strip, reverse);
  const span = path.length + (seconds === undefined ? 76 : 12);
  const u = seconds === undefined ? null : tornadoMapFraction(path, seconds);
  const nearby = useMemo(() => doc.objects.filter(o => o !== strip &&
    Math.hypot(o.position[0] - x, o.position[2] - z) <= span + Math.hypot(o.size[0], o.size[2]) / 2 &&
    o.position[1] + o.size[1] > strip.position[1] + .001), [doc, strip, span, x, z]);
  const shape = (o: LayoutObject) => <polygon key={o.id}
    points={footprint(o).map(p => p.join(",")).join(" ")} fill={o.color} stroke="#0a1622"
    strokeWidth=".7" vectorEffect="non-scaling-stroke"/>;
  return <svg role="img" aria-label="Overhead storm path with wind radius and nearby terrain" width="100%"
    viewBox={[x - span * .8, z - span / 2, span * 1.6, span].join(" ")} style={{ background: "#162936", maxHeight: "24vh" }}>
    {nearby.map(shape)}
    {shape(strip)}
    {(doc.spawns ?? []).map(p => <circle key={p.id} cx={p.position[0]} cy={p.position[2]} r={3} fill="#ffc066"/>)}
    <StormPath strip={strip} reverse={reverse} blocked={blocked}/>
    {seconds !== undefined && !blocked && <g transform={`translate(${x} ${z}) rotate(${-strip.yaw})`}>
      <path d="M0 8V15.8H39M0 15.8H-39" stroke="#172327" strokeWidth="4" fill="none"/>
      <path d="M0 8V15.8H39M0 15.8H-39" stroke="#ffcd67" strokeWidth="1.6" fill="none"/>
      <path d="M-36 12 -40 15.8 -36 19.6 M36 12 40 15.8 36 19.6" stroke="#85ffda" strokeWidth="2.8" fill="none"/>
      {u !== null && <circle cx={(reverse ? 1 - u : u) * path.length - path.length / 2} r="3.4"
        fill="#ff9148" stroke="#40200d" strokeWidth=".9"/>}
    </g>}
  </svg>;
}

// A local overlay only. Never insert objects, choose an active route or
// commit a change while the road owner is inspecting this candidate.
function UniversityPlan({ doc, source }: { doc: WorldLayout; source: MapDocument }) {
  const [seconds, scrub] = useState(1014);
  const [reverse, flip] = useState(false);
  const [strip] = rehearsal as LayoutObject[];
  const preview = useMemo(() => ({ ...doc, objects: [...doc.objects, ...rehearsal as LayoutObject[]] }), [doc]);
  const conflict = useMemo(() => {
    if (doc.objects.some(o => rehearsal.some(p => p.id === o.id))) return "Trial pieces already exist in this draft.";
    try {
      return routeConflict(preview, withLayoutMap(source, preview), { objectId: strip.id, reverse })
        ?? universityPreviewConflict(preview, strip);
    } catch (e) {
      return e instanceof Error ? e.message : "Check the map before testing.";
    }
  }, [doc, source, preview, strip, reverse]);
  return <>
    <RoutePlan doc={preview} strip={strip} reverse={reverse} blocked={!!conflict} seconds={seconds}/>
    <label>World clock · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      <input type="range" min={982} max={1042} step={1} value={seconds}
        onChange={e => scrub(Number(e.target.value))} style={{ width: "100%" }}/>
    </label>
    <WorldButton onPress={() => flip(v => !v)}>Reverse preview</WorldButton>
    <p className="ww-note">{conflict || "70 m path · 3.4 m lift core · 10 m wind radius. Cross at the middle and follow the amber line to either exit."}</p>
    <p className="ww-note">Preview only. Road review and server checks are required before activation.</p>
  </>;
}

export function StormRouteTools({ doc, source, selected, edit, add }: {
  doc: WorldLayout; source: MapDocument; selected: string | null;
  edit: (id: string) => void; add: () => void;
}) {
  const commit = useLayoutStore(s => s.commit);
  const [preview, showPreview] = useState(false);
  const strips = useMemo(() => doc.objects.filter(isStormStrip), [doc]);
  const [choice, choose] = useState<string | null>(null);
  const active = doc.tornadoRoute;
  const strip = strips.find(o => o.id === choice) ?? strips.find(o => o.id === selected)
    ?? strips.find(o => o.id === active?.objectId) ?? strips[0];
  const current = !!strip && active?.objectId === strip.id;
  const reverse = current && !!active?.reverse;
  const conflict = useMemo(() => {
    if (!strip) return "Place a sand or mud strip at least 60 × 20 m.";
    try {
      return routeConflict(doc, withLayoutMap(source, doc), { objectId: strip.id, reverse });
    } catch (e) {
      return e instanceof Error ? e.message : "Check the map before testing.";
    }
  }, [source, doc, strip, reverse]);
  const index = strips.indexOf(strip);
  const update = (backwards: boolean) => layoutAction(() => {
    if (!strip || conflict) return;
    commit({ ...doc, tornadoRoute: { objectId: strip.id, reverse: backwards } }, "Storm route saved to this draft.");
  });
  return <>
    {doc.map_id === "binational_practice" && !active && <details onToggle={e => showPreview(e.currentTarget.open)}>
      <summary>Preview University Avenue trial</summary>
      {preview && <UniversityPlan doc={doc} source={source}/>}
    </details>}
    {strip && <>
      <div className="ww-action-row">
        <WorldButton label="Previous strip" disabled={strips.length < 2}
          onPress={() => choose(strips[(index + strips.length - 1) % strips.length].id)}>‹ Prev</WorldButton>
        <WorldButton label="Edit strip" onPress={() => edit(strip.id)}>Edit {index + 1}/{strips.length}</WorldButton>
        <WorldButton label="Next strip" disabled={strips.length < 2}
          onPress={() => choose(strips[(index + 1) % strips.length].id)}>Next ›</WorldButton>
      </div>
      <h3>{strip.name} {current && "· Active"}</h3>
      <RoutePlan doc={doc} strip={strip} reverse={reverse} blocked={!!conflict}/>
    </>}
    <p role="status" className="ww-note">{conflict || (stripTrack(strip, reverse).length.toFixed(0) +
      " m path · 10 m wind radius · 12 s warning")}</p>
    {strip && !conflict && <div className="ww-action-row">
      <WorldButton onPress={() => update(!reverse && current)}>{current ? "Reverse path" : active ? "Replace path" : "Enable tornado"}</WorldButton>
    </div>}
    {strip && !strip.locked && (Math.min(strip.size[0], strip.size[2]) < 20 || Math.max(strip.size[0], strip.size[2]) < 60) &&
      <WorldButton onPress={() => layoutAction(() => {
        const [w, h, d] = strip.size;
        commit(updatePiece(doc, strip.id, { size: [Math.max(w, w >= d ? 60 : 20), h, Math.max(d, w >= d ? 20 : 60)] }),
          "Strip enlarged. Check the surroundings before enabling the tornado.");
      })}>Enlarge to fit</WorldButton>}
    <div className="ww-action-row">
      <WorldButton onPress={add}>Add strip</WorldButton>
      {active && <WorldButton onPress={() => layoutAction(() => commit({ ...doc, tornadoRoute: undefined },
        "Storm route removed."))}>Disable tornado</WorldButton>}
    </div>
    <p className="ww-note">One path per world. Move or rotate the strip to change its path. Watch from 16:22 on the 20-minute world clock.</p>
  </>;
}
