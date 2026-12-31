import { useEffect, useLayoutEffect, useState } from "react";
import { layoutAction, useLayoutStore } from "../state/layoutStore";
import { LAYOUT_LEVELS } from "../document/layoutLevels";
import type { V3 } from "../document/layoutDocument";
import { WorldButton } from "./WorldEditorChrome";
import { Icon } from "./EditorArtwork";

type TransformMode = "move" | "rotate" | "size";
const tools = { move: "translate", rotate: "rotate", size: "scale" } as const;

/** One transform at a time, shared by the placement ghost and real objects.
 * Every committed nudge uses the existing validated, undoable layout actions. */
export function WorldTransformControls({ placement = false }: { placement?: boolean }) {
  const s = useLayoutStore();
  const [mode, setMode] = useState<TransformMode>(() => placement ? "move" : s.tool === "rotate" ? "rotate" : s.tool === "scale" ? "size" : "move");
  const [settings, setSettings] = useState(false);
  const item = s.doc?.objects.find(object => object.id === s.selected);
  const itemId = item?.id;
  useLayoutEffect(() => {
    if (placement || !itemId) return;
    const current = useLayoutStore.getState();
    if (current.tool !== tools[mode] || current.navigation !== "orbit") useLayoutStore.setState({ tool: tools[mode], navigation: "orbit" });
  }, [placement, itemId, mode]);
  useEffect(() => {
    if (!settings) return;
    const closeSettings = (event: Event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      setSettings(false);
      document.getElementById("world-transform-snap")?.focus({ preventScroll: true });
    };
    window.addEventListener("avenlab:cancel-authoring", closeSettings);
    return () => window.removeEventListener("avenlab:cancel-authoring", closeSettings);
  }, [settings]);
  if (!placement && !item) return null;
  const locked = !placement && item?.locked;
  const group = mode === "size" ? "size" : "position";
  const values = placement ? s.cursor : item![group];
  const yaw = placement ? s.placementYaw : item!.yaw;
  const move = (axis: number, direction: number) => layoutAction(() => {
    const state = useLayoutStore.getState();
    if (placement) {
      const cursor = [...state.cursor] as V3;
      cursor[axis] += direction * state.snap;
      useLayoutStore.setState({ cursor });
    } else {
      const current = state.doc?.objects.find(object => object.id === state.selected);
      if (!current || current.locked) return;
      const next = [...current[group]] as V3;
      next[axis] += direction * state.snap;
      state.update({ [group]: next });
    }
  });
  const change = (next: TransformMode) => {
    setMode(next);
    if (!placement) useLayoutStore.setState({ tool: tools[next], navigation: "orbit" });
  };
  return <section className="ww-transform" aria-label={placement ? "Placement tools" : "Object transform tools"} data-mode={mode}>
    <div className="ww-transform-modes" role="group" aria-label="Transform mode">
      {(["move", "rotate", ...(placement ? [] : ["size"])] as TransformMode[]).map(value =>
        <WorldButton key={value} label={(placement ? "Placement " : "Object ") + value} selected={mode === value} onPress={() => change(value)}>
          <Icon name={tools[value]}/>{value[0].toUpperCase() + value.slice(1)}
        </WorldButton>)}
    </div>
    {mode !== "rotate" ? <fieldset className="ww-step-group"><legend>{mode === "size" ? "Dimensions" : "Position"} · metres</legend>
      {(["X", "Y", "Z"] as const).map((axis, index) => <div className="ww-step-row" key={axis}>
        <span title={axis === "Y" ? "Height" : undefined}>{axis}</span>
        <WorldButton label={"Decrease " + (placement ? "placement" : group) + " " + axis} disabled={locked || (mode === "size" && values[index] <= s.snap)} onPress={() => move(index, -1)}>−</WorldButton>
        <output aria-label={axis === "Y" && mode === "move" ? "Height in metres" : axis + " in metres"}>{Number(values[index].toFixed(2))}</output>
        <WorldButton label={"Increase " + (placement ? "placement" : group) + " " + axis} disabled={locked} onPress={() => move(index, 1)}>+</WorldButton>
      </div>)}
    </fieldset> : <fieldset className="ww-step-group"><legend>Heading · degrees</legend>
      <div className="ww-rotation-row">
        <WorldButton label={placement ? "Rotate placement left" : "Rotate object left"} disabled={locked} onPress={() => layoutAction(() => s.rotate(-1))}>↶</WorldButton>
        <output aria-label="Heading in degrees">{Number(yaw.toFixed(1))}°</output>
        <WorldButton label={placement ? "Rotate placement right" : "Rotate object right"} disabled={locked} onPress={() => layoutAction(() => s.rotate(1))}>↷</WorldButton>
      </div>
    </fieldset>}
    <WorldButton id="world-transform-snap" className="ww-snap-summary" label="Adjust placement snap" expanded={settings} controls="world-transform-settings" onPress={() => setSettings(!settings)}>
      Snap {s.snap} m · {s.angleSnap}° <span aria-hidden="true">{settings ? "−" : "+"}</span>
    </WorldButton>
    {settings && <div id="world-transform-settings" className="ww-transform-settings">
      <label className="ww-field">Move step<select aria-label="Move step" value={s.snap} onChange={event => useLayoutStore.setState({ snap: Number(event.target.value) })}>
        {[.25, .5, 1, 2, 5, 10].map(value => <option key={value} value={value}>{value} m</option>)}
      </select></label>
      <label className="ww-field">Turn step<select aria-label="Turn step" value={s.angleSnap} onChange={event => useLayoutStore.setState({ angleSnap: Number(event.target.value) })}>
        {[5, 15, 45, 90].map(value => <option key={value} value={value}>{value}°</option>)}
      </select></label>
      {placement && <>
        <label className="ww-field">Construction level<select aria-label="Placement construction level" value={s.placementLevel} onChange={event => s.setPlacementLevel(event.target.value as typeof s.placementLevel)}>
          {LAYOUT_LEVELS.map(level => <option key={level.id} value={level.id}>{level.label} · {level.elevation} m</option>)}
        </select></label>
        <WorldButton label="Snap to nearby objects" selected={s.magnet} onPress={() => useLayoutStore.setState({ magnet: !s.magnet })}>Object snap {s.magnet ? "On" : "Off"}</WorldButton>
      </>}
    </div>}
    {locked && <p className="ww-note">This object is locked. Open Details to unlock it.</p>}
  </section>;
}
