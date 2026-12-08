import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from "react";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { useBuilderStore } from "../state/builderStore";
import { useLayoutStore } from "../state/layoutStore";
import { useWorldProjectStore } from "../state/worldProjectStore";

const Projects = lazy(() => import("./WorldProjectsPanel").then(module => ({ default: module.WorldProjectsPanel })));
const Editor = lazy(() => import("./WorldBuilderPanel").then(module => ({ default: module.WorldBuilderPanel })));
const FullCanvas = lazy(() => import("../../FullCanvas").then(module => ({ default: module.FullCanvas })));
const Scene = lazy(() => import("../scene/WorldBuilderScene"));

function DraftEditor() {
  const [planOnly, setPlanOnly] = useState(() => typeof window.WebGL2RenderingContext === "undefined");
  const sceneHost = useRef<HTMLDivElement>(null);
  const showPlan = useCallback(() => setPlanOnly(true), []);
  useLayoutEffect(() => {
    if (planOnly) {
      const status = "3D preview unavailable. You can keep editing this draft in Plan.";
      useLayoutStore.setState({ view: "plan", status });
      useBuilderStore.setState({ view: "plan", status });
      return;
    }
    const host = sceneHost.current;
    // WebGL initialization and context loss can happen outside React's render cycle.
    host?.addEventListener("webglcontextcreationerror", showPlan, true);
    host?.addEventListener("webglcontextlost", showPlan, true);
    return () => {
      host?.removeEventListener("webglcontextcreationerror", showPlan, true);
      host?.removeEventListener("webglcontextlost", showPlan, true);
    };
  }, [planOnly, showPlan]);
  return <>
    {!planOnly && <div ref={sceneHost}>
      <AssetBoundary fallback={null} onError={showPlan}>
        <Suspense fallback={null}>
          <FullCanvas><Suspense fallback={null}><Scene /></Suspense></FullCanvas>
        </Suspense>
      </AssetBoundary>
    </div>}
    <Editor planOnly={planOnly} modelReference={!planOnly} />
  </>;
}

export function StandaloneWorldBuilder() {
  const view = useWorldProjectStore(state => state.view);
  return <Suspense fallback={<div role="status" className="menu-loading">Opening world editor…</div>}>
    {view === "projects" ? <Projects /> : <DraftEditor />}
  </Suspense>;
}
