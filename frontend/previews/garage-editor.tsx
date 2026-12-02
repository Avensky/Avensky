/** Offline UI fixture. Saves stay in memory; no account or social requests. */
import { createRoot } from "react-dom/client";
import { useGLTF } from "@react-three/drei";
import { GameButton } from "../src/components/GameButton";
import { Keyboard } from "../src/controls/Keyboard";
import { GameController } from "../src/controls/GameController";
import { mountGarage } from "../src/game/preview/LiveGarage";
import { RosterGaragePreview } from "../src/game/preview/RosterGaragePreview";
import { DEFAULT_GARAGE_LAYOUT } from "../src/game/preview/garageServiceLayout";
import { useUIStore } from "../src/store/menus/uiStore";
import { usePersonalGarage } from "../src/store/social/personalGarage";
import { ThemeController } from "../src/theme/ThemeController";
import GarageEditor from "../src/worldBuilder/garage/GarageEditor";
import { openGarageRoom, useGarageEditor } from "../src/worldBuilder/garage/garageEditorState";
import "../src/index.css";
import "../src/components/menus/menus.css";

useGLTF.setDecoderPath("/draco/");
useUIStore.setState({ screen: "main", overlay: null, isModeLoading: false });
usePersonalGarage.setState({ owner: "offline-garage-preview", revision: 0, layout: DEFAULT_GARAGE_LAYOUT,
  savedLayout: DEFAULT_GARAGE_LAYOUT, status: "ready", error: "",
  save: async () => {
    const state = usePersonalGarage.getState();
    usePersonalGarage.setState({ savedLayout: state.layout, status: "ready", revision: state.revision + 1 });
  },
  reload: async () => usePersonalGarage.getState().revert(),
});
openGarageRoom();
mountGarage(document.querySelector<HTMLElement>("[data-live-garage]")!);
const style = document.createElement("style");
style.textContent = "html,body,#root{height:100%;margin:0;overflow:hidden;font-family:system-ui,sans-serif}#root{position:relative;background:transparent}.garage-entry-room{position:fixed;inset:0;opacity:1!important;pointer-events:none}.preview-reopen{position:absolute;bottom:20px;left:20px;padding:12px}";
document.head.append(style);
export function Preview() {
  const page = useGarageEditor(s => s.page);
  // Match the live backdrop's runtime stylesheet, including its late shared-header rules.
  return <><link rel="stylesheet" href="/images/garage-entry.css"/><ThemeController/><RosterGaragePreview mode="main"/><Keyboard/><GameController/>
    {page ? <GarageEditor/> : <GameButton className="preview-reopen" onPress={openGarageRoom}>Reopen Edit Garage</GameButton>}
  </>;
}
createRoot(document.getElementById("root")!).render(<Preview/>);
Object.assign(window, { garageEditorQA: { editor: useGarageEditor, layout: usePersonalGarage } });
