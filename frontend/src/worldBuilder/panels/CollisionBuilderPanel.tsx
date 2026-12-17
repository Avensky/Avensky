import { ScreenNotice } from "../../components/menus/ScreenNotice";
import { MenuHeaderBack } from "../../components/menus/MenuFrame";
import { CharacterHeaderProfile } from "../../game/characters/CharacterHeaderProfile";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ControllerAction, ControlGlyph } from "../../components/controller";
import type { MenuAction } from "../../controls/inputRouting";
import { isTypingTarget } from "../../controls/inputRouting";
import { useUIStore } from "../../store/menus/uiStore";
import { useWorldStore } from "../../store/world/worldStore";
import {
  editableBoxes,
  MAX_JSON_BYTES,
  parseMapText,
  type Triple,
} from "../document/mapDocument";
import { ColliderPlan } from "../scene/ColliderPlan";
import {
  closeWorldBuilder,
  compareLiveTemplate,
  exportBuilderMap,
} from "../state/builderActions";
import { useBuilderStore } from "../state/builderStore";
import { editorPaletteCSS, useEditorPalette, useEditorPreferences } from "../state/editorPreferences";
import "../worldBuilder.css";
import { EditorWorldControls } from "./EditorWorldControls";

function NumberField({
  label,
  value,
  step,
  onCommit,
}: {
  label: string;
  value: number;
  step: number;
  onCommit: (v: number) => boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current && document.activeElement !== ref.current)
      ref.current.value = String(Number(value.toFixed(6)));
  }, [value]);
  return (
    <label>
      {label}
      <input
        ref={ref}
        type="number"
        aria-label={label}
        defaultValue={Number(value.toFixed(6))}
        step={step}
        onBlur={(e) => {
          const v = Number(e.currentTarget.value);
          if (
            e.currentTarget.value !== "" &&
            Number.isFinite(v) &&
            v !== value
          ) {
            if (!onCommit(v))
              e.currentTarget.value = String(Number(value.toFixed(6)));
          } else e.currentTarget.value = String(Number(value.toFixed(6)));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.value = String(value);
            e.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}
export function CollisionBuilderPanel({
  planOnly = false,
}: {
  planOnly?: boolean;
}) {
  const preferences = useEditorPreferences();
  const palette = useEditorPalette();
  const state = useBuilderStore(),
    root = useRef<HTMLElement>(null),
    file = useRef<HTMLInputElement>(null),
    importSequence = useRef(0);
  const pendingIO = useRef(false), mounted = useRef(false), [ioBusy, setIoBusy] = useState(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const runAsync = useCallback(async (work: () => Promise<unknown>) => {
    if (pendingIO.current) return;
    pendingIO.current = true; setIoBusy(true);
    try { await work(); }
    catch (error) { if (mounted.current) useBuilderStore.setState({ status: error instanceof Error ? error.message : "Could not save this draft." }); }
    finally { pendingIO.current = false; if (mounted.current) setIoBusy(false); }
  }, []);
  const boxes = useMemo(
      () => (state.doc ? editableBoxes(state.doc) : []),
      [state.doc],
    ),
    box = boxes.find((b) => b.id === state.selected);
  const run = useCallback((fn: () => void) => {
    try {
      fn();
      return true;
    } catch (error) {
      useBuilderStore.setState({
        status: error instanceof Error ? error.message : "Edit rejected",
      });
      return false;
    }
  }, []);
  const navigate = useCallback((action: MenuAction) => {
    if (pendingIO.current) return;
    if (action === "back") {
      void runAsync(closeWorldBuilder);
      return;
    }
    if (action === "previous_tab" || action === "next_tab") {
      useBuilderStore.getState().cycle(action === "previous_tab" ? -1 : 1);
      return;
    }
    const buttons = [
        ...(root.current?.querySelectorAll<HTMLButtonElement>(
          "button:not(:disabled)",
        ) ?? []),
      ],
      current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (action === "activate") {
      (buttons[current] ?? buttons[0])?.click();
      return;
    }
    const delta = action === "up" || action === "left" ? -1 : 1;
    buttons[(current + delta + buttons.length) % buttons.length]?.focus();
  }, [runAsync]);
  useEffect(() => {
    const sequence = importSequence;
    const panel = (event: Event) =>
      navigate((event as CustomEvent<MenuAction>).detail);
    const shortcuts = (event: KeyboardEvent) => {
      if (
        (useUIStore.getState().overlay !== "world_builder" &&
          useUIStore.getState().screen !== "world_builder") ||
        isTypingTarget(event.target) ||
        event.repeat
      )
        return;
      if (
        (event.ctrlKey || event.metaKey) &&
        ["KeyZ", "KeyY"].includes(event.code)
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (event.code === "KeyY" || event.shiftKey)
          useBuilderStore.getState().redo();
        else useBuilderStore.getState().undo();
      } else if (event.code === "Delete") {
        event.preventDefault();
        event.stopPropagation();
        useBuilderStore.getState().remove();
      }
    };
    window.addEventListener("avenlab:panel-action", panel);
    window.addEventListener("keydown", shortcuts, true);
    return () => {
      sequence.current++;
      window.removeEventListener("avenlab:panel-action", panel);
      window.removeEventListener("keydown", shortcuts, true);
    };
  }, [navigate]);
  const importFile = async (selected: File) => {
    const token = ++importSequence.current;
    try {
      if (selected.size > MAX_JSON_BYTES) throw Error(`Map JSON exceeds ${MAX_JSON_BYTES / (1024 * 1024)} MiB`);
      const map = useWorldStore.getState().map,
        target = useBuilderStore.getState().doc?.map_id,
        doc = parseMapText(await selected.text(), target ?? map?.map_id);
      if (
        token !== importSequence.current ||
        (useUIStore.getState().overlay !== "world_builder" &&
          useUIStore.getState().screen !== "world_builder") ||
        useBuilderStore.getState().doc?.map_id !== target ||
        Boolean(useBuilderStore.getState().loadingMap)
      )
        return;
      const current = useBuilderStore.getState();
      if (current.doc) current.commit(doc);
      else current.load(doc, "Imported map JSON");
      useBuilderStore.setState({
        source: `Imported JSON · ${map?.map_id === doc.map_id ? compareLiveTemplate(doc, map) : "World editor source"}`,
        bounds: useBuilderStore.getState().bounds,
        status:
          "Imported draft · Undo is available. Server collisions are unchanged.",
      });
    } catch (error) {
      if (token === importSequence.current)
        useBuilderStore.setState({
          status:
            error instanceof Error ? error.message : "Could not import map",
        });
    }
  };
  const change = (group: "center" | "size", axis: number, value: number) =>
    run(() => {
      if (!box) return;
      const center = [...box.center] as Triple,
        half = [...box.half] as Triple;
      if (group === "center") center[axis] = value;
      else half[axis] = value / 2;
      state.edit(center, half);
    });
  return (
    <section
      ref={root}
      className={`world-builder ${state.view === "plan" ? "wb-plan-mode" : ""}`}
      data-inspector={preferences.inspector}
      style={editorPaletteCSS(palette)}
      aria-label="World builder"
      onKeyDown={(e) => {
        if (isTypingTarget(e.target)) return;
        if (e.key === "Enter" || e.key === " ") {
          e.stopPropagation();
          return;
        }
        const action = (
          {
            ArrowUp: "up",
            ArrowDown: "down",
            ArrowLeft: "left",
            ArrowRight: "right",
            Escape: "back",
          } as Record<string, MenuAction>
        )[e.key];
        if (action) {
          e.preventDefault();
          e.stopPropagation();
          navigate(action);
        }
      }}
    >
      <header className="wb-header">
        <MenuHeaderBack onClick={() => { void runAsync(closeWorldBuilder); }} label="Close collision builder" />
        <strong>
          WORLD BUILDER <small>COLLISION TEMPLATE</small>
        </strong>
        <EditorWorldControls compact />
        <button
          onClick={() => useBuilderStore.setState({ workspace: "layout" })}
        >
          LAYOUT EDITOR
        </button>
        <button
          aria-controls="collision-inspector"
          aria-expanded={preferences.inspector !== "hidden"}
          onClick={() =>
            preferences.setInspector(
              preferences.inspector === "hidden" ? "open" : "hidden",
            )
          }
        >
          Inspector
        </button>
        <ControllerAction button="B" onClick={() => { void runAsync(closeWorldBuilder); }}>
           EXIT
        </ControllerAction>
        <CharacterHeaderProfile compact />
      </header>
      <div className="wb-toolbar">
        <button
          disabled={planOnly || !state.doc}
          title={
            planOnly
              ? "3D reference is available inside the running game"
              : undefined
          }
          onClick={() =>
            useBuilderStore.setState({
              view: state.view === "plan" ? "3d" : "plan",
            })
          }
        >
          VIEW: {state.view.toUpperCase()}
        </button>
        <button
          disabled={!state.doc}
          onClick={() =>
            useBuilderStore.setState({
              tool: state.tool === "select" ? "move" : "select",
            })
          }
        >
          TOOL: {state.tool.toUpperCase()}
        </button>
        <button
          onClick={() =>
            useBuilderStore.setState({
              snap: state.snap === 0.25 ? 0.5 : state.snap === 0.5 ? 1 : 0.25,
            })
          }
        >
          SNAP {state.snap} M
        </button>
        <button disabled={!state.doc} onClick={state.fit}>
          FIT
        </button>
        {state.view === "3d" && (
          <>
            <button
              onClick={() =>
                useBuilderStore.setState({
                  preset: state.preset === "iso" ? "top" : "iso",
                })
              }
            >
              {state.preset.toUpperCase()}
            </button>
            <button
              aria-label="Zoom out"
              onClick={() =>
                useBuilderStore.setState({
                  zoom: Math.min(4, state.zoom / 0.8),
                })
              }
            >
              −
            </button>
            <button
              aria-label="Zoom in"
              onClick={() =>
                useBuilderStore.setState({
                  zoom: Math.max(0.25, state.zoom * 0.8),
                })
              }
            >
              +
            </button>
          </>
        )}
        <button disabled={!state.past.length} onClick={state.undo}>
          UNDO
        </button>
        <button disabled={!state.future.length} onClick={state.redo}>
          REDO
        </button>
        <button disabled={!state.doc || ioBusy} onClick={() => { void runAsync(state.save); }}>
          SAVE
        </button>
        <button disabled={!state.doc || ioBusy} onClick={() => { void runAsync(state.restore); }}>
          LOAD
        </button>
        <button onClick={() => file.current?.click()}>IMPORT</button>
        <button disabled={!state.doc} onClick={() => run(exportBuilderMap)}>
          EXPORT JSON
        </button>
        <input
          ref={file}
          hidden
          type="file"
          accept="application/json,.json"
          aria-label="Import server map JSON"
          onChange={(e) => {
            const selected = e.target.files?.[0];
            e.target.value = "";
            if (selected) void importFile(selected);
          }}
        />
      </div>
      <main className="wb-workspace">
        <div className="wb-viewport">
          {state.view === "plan" && <ColliderPlan />}
          <span className="wb-view-note">
            {state.view === "plan"
              ? "X / Z PLAN · " +
                (state.tool === "move" ? "DRAG A BOX" : "SELECT A FOOTPRINT")
              : "3D REFERENCE · DRAG TO ORBIT · SCROLL / PINCH TO ZOOM"}
          </span>
        </div>
        {preferences.inspector !== "hidden" && (
          <aside id="collision-inspector" className="wb-inspector">
            <div className="wb-selection-nav">
              <button
                aria-label="Previous collider"
                disabled={!boxes.length}
                onClick={() => state.cycle(-1)}
              >
                LB ‹
              </button>
              <strong>
                {boxes.length
                  ? `${boxes.findIndex((b) => b.id === state.selected) + 1} / ${boxes.length}`
                  : "NO BOXES"}
              </strong>
              <button
                aria-label="Next collider"
                disabled={!boxes.length}
                onClick={() => state.cycle(1)}
              >
                › RB
              </button>
            </div>
            {box ? (
              <>
                <strong className="wb-object-name">{box.id}</strong>
                <small>{box.collection.toUpperCase()} · AXIS-ALIGNED BOX</small>
                <h2>POSITION · METRES · Y UP</h2>
                <div className="wb-fields">
                  {["X", "Y", "Z"].map((axis, i) => (
                    <div key={axis}>
                      <NumberField
                        label={`Position ${axis}`}
                        value={box.center[i]}
                        step={state.snap}
                        onCommit={(v) => change("center", i, v)}
                      />
                      <div>
                        <button
                          aria-label={`Decrease position ${axis}`}
                          onClick={() =>
                            change("center", i, box.center[i] - state.snap)
                          }
                        >
                          −
                        </button>
                        <button
                          aria-label={`Increase position ${axis}`}
                          onClick={() =>
                            change("center", i, box.center[i] + state.snap)
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <h2>FULL SIZE · WIDTH / HEIGHT / DEPTH</h2>
                <div className="wb-fields">
                  {["width", "height", "depth"].map((axis, i) => (
                    <div key={axis}>
                      <NumberField
                        label={`Box ${axis}`}
                        value={box.half[i] * 2}
                        step={state.snap}
                        onCommit={(v) => change("size", i, v)}
                      />
                      <div>
                        <button
                          aria-label={`Decrease ${axis}`}
                          onClick={() =>
                            change(
                              "size",
                              i,
                              Math.max(0.02, box.half[i] * 2 - state.snap),
                            )
                          }
                        >
                          −
                        </button>
                        <button
                          aria-label={`Increase ${axis}`}
                          onClick={() =>
                            change("size", i, box.half[i] * 2 + state.snap)
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <small>
                  BOTTOM {(box.center[1] - box.half[1]).toFixed(3)} · TOP{" "}
                  {(box.center[1] + box.half[1]).toFixed(3)}
                </small>
                <button onClick={state.remove}>DELETE SELECTED</button>
              </>
            ) : (
              <small>Select a footprint <ControlGlyph controller={["LB", "RB"]} keyboard="Q / E" /></small>
            )}
            <div className="wb-add">
              <button
                disabled={!state.doc}
                onClick={() => run(() => state.add("building"))}
              >
                + BUILDING BOX
              </button>
              <button
                disabled={!state.doc}
                onClick={() => run(() => state.add("road"))}
              >
                + ROAD BOX
              </button>
            </div>
            <p>
              One template repeats across the map. A single box is a coarse
              shape; use several boxes to leave alleys or openings.
            </p>
            <p>
              3D loads only this template’s existing GLBs on demand. Models are
              not split or resized automatically.
            </p>
          </aside>
        )}
      </main>
      <footer>
        <span>{state.source}</span>
        <ScreenNotice message={state.status} />
      </footer>
    </section>
  );
}
