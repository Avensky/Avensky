import { StagingLoadError } from "./StagingLoadError";
import { lazy, Suspense, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client'
import { endPlayerSession } from './net/endPlayerSession'
import './index.css';
import App from './App.tsx'
import { useGLTF } from '@react-three/drei'
import { stagingAssetsEnabled } from './assets/runtimeAssets'
import { AssetBoundary } from './components/debugger/AssetBoundary'
// Serve mesh decoding with the app, including when a CDN is unreachable.
useGLTF.setDecoderPath('/draco/')

const VehicleReview = lazy(()=>import("./game/preview/VehicleReview"));
const FleetCheck = lazy(()=>import("./game/preview/FleetCheckPage"));
const StagingLapCheck = lazy(() => import("./game/qa/StagingLapCheck"));
let game: Root | undefined;
function mountGame() {
  if (game) return;
  game = createRoot(document.getElementById('root')!);
  if (stagingAssetsEnabled && location.origin === "https://staging.avensky.com" && new URLSearchParams(location.search).has("ib-loop-check")) {
    game.render(<AssetBoundary fallback={<StagingLoadError />}><Suspense fallback={null}><StagingLapCheck /></Suspense></AssetBoundary>);
    return;
  }
  const model=stagingAssetsEnabled && new URLSearchParams(location.search).get("vehicle-review");
  if (model) {
    game.render(<AssetBoundary fallback={<StagingLoadError />}><Suspense fallback={null}><VehicleReview model={model}/></Suspense></AssetBoundary>);
    return;
  }
  if (stagingAssetsEnabled && new URLSearchParams(location.search).has("fleet-check")) {
    game.render(<Suspense fallback={null}><FleetCheck /></Suspense>);
    return;
  }
  game.render(
    <StrictMode>
      {stagingAssetsEnabled
        ? <AssetBoundary fallback={<StagingLoadError />}><App /></AssetBoundary>
        : <App />}
    </StrictMode>,
  );
}

window.addEventListener("avensky:leave-game", () => {
  const root = document.getElementById("root");
  game?.unmount();
  game = undefined;
  root?.remove();
  endPlayerSession();
});
window.addEventListener("avensky:resume-game", event => {
  // Module imports run once per document. Resume this build on later sign-ins.
  event.preventDefault();
  mountGame();
});
mountGame();
