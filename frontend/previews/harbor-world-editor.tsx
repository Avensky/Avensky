/** Real authoring UI and scene; device drafts use the isolated preview namespace. */
import { createRoot } from "react-dom/client";
import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { Keyboard } from "../src/controls/Keyboard";
import { GameController } from "../src/controls/GameController";
import { ThemeController } from "../src/theme/ThemeController";
import { useUIStore } from "../src/store/menus/uiStore";
import { usePreferencesStore } from "../src/store/preferences";
import { WorldBuilderPanel } from "../src/worldBuilder/panels/WorldBuilderPanel";
import WorldBuilderScene from "../src/worldBuilder/scene/WorldBuilderScene";
import { configurePreviewStorage, useBuilderStore } from "../src/worldBuilder/state/builderStore";
import { configureLayoutPreview, useLayoutStore } from "../src/worldBuilder/state/layoutStore";
import { configureBuilderMapSources } from "../src/worldBuilder/state/builderActions";
import { useWorldProjectStore } from "../src/worldBuilder/state/worldProjectStore";
import { useWorldEditorNavigation } from "../src/worldBuilder/state/worldEditorNavigation";
import { harborLoopMap } from "../src/worldBuilder/generation/harborLoop";
import "../src/index.css";
import "../src/components/menus/menus.css";

configurePreviewStorage(); configureLayoutPreview();
configureBuilderMapSources([harborLoopMap()]);
useUIStore.setState({ screen: "world_builder", overlay: null, isModeLoading: false });
const style = document.createElement("style");
style.textContent = "html,body,#root{width:100%;height:100%;margin:0;overflow:hidden}#root{position:relative}.preview-canvas{position:absolute;inset:0}";
document.head.append(style);
createRoot(document.getElementById("root")!).render(<>
  <link rel="stylesheet" href="/images/garage-entry.css"/>
  <ThemeController/><Keyboard/><GameController/>
  <div className="preview-canvas"><Canvas frameloop="demand" dpr={[1, 1.5]} gl={{antialias:true}} camera={{position:[100,100,100],fov:42}}>
    <Suspense fallback={null}><WorldBuilderScene/></Suspense>
  </Canvas></div>
  <WorldBuilderPanel/>
</>);
Object.assign(window, { harborEditorQA: { builder: useBuilderStore, layout: useLayoutStore, projects: useWorldProjectStore, navigation: useWorldEditorNavigation, preferences: usePreferencesStore } });
