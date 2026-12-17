import { useMemo, useState } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { footprint, updatePiece, type LayoutObject, type WorldLayout } from "../document/layoutDocument";
import { withLayoutMap, type MapDocument } from "../document/mapDocument";
import { isStormStrip, routeConflict, stripTrack } from "../document/tornadoRoute";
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

function RoutePlan({ doc, strip, reverse, blocked }: {
  doc: WorldLayout; strip: LayoutObject; reverse: boolean; blocked: boolean;
}) {
  const [x, , z] = strip.position;
  const span = stripTrack(strip, reverse).length + 76;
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
  </svg>;
}

export function StormRouteTools({ doc, source, selected, edit, add }: {
  doc: WorldLayout; source: MapDocument; selected: string | null;
  edit: (id: string) => void; add: () => void;
}) {
  const commit = useLayoutStore(s => s.commit);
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
