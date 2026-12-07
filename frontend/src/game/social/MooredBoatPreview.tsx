import { Html } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useState } from "react";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { WorldButton } from "../../worldBuilder/components/WorldEditorChrome";
import { ModelPreviewStage } from "../../worldBuilder/panels/ModelPreviewStage";
import { stagingSceneryFor } from "../../worldBuilder/props/stagingScenery";
import { SceneryVisual } from "../../worldBuilder/props/StagingSceneryMeshes";
import type { MooredPreview } from "./stagingFleet";

export default function MooredBoatPreview({ boat }: { boat: MooredPreview }) {
  const { id, url } = boat;
  const model = stagingSceneryFor(id);
  const [turn, setTurn] = useState(0);
  const unavailable = <p role="status">Boat preview unavailable.</p>;
  if (!model) return unavailable;
  return <>
    <div className="staging-moored-preview" aria-label={model.label + " 3D preview"} role="group">
      <AssetBoundary resetKey={url} fallback={unavailable}>
        <Canvas frameloop="demand" dpr={[1, 1.5]} fallback={unavailable}>
          <ModelPreviewStage key={model.id} center={[0, model.size[1] / 2, 0]} span={Math.max(...model.size)} />
          <Suspense fallback={<Html center><span role="status">Loading…</span></Html>}>
            <group rotation-y={turn * Math.PI / 4} scale={model.size}>
              <SceneryVisual definition={model} url={url} live={false} />
            </group>
          </Suspense>
        </Canvas>
      </AssetBoundary>
    </div>
    <WorldButton onPress={() => setTurn(current => (current + 1) % 8)}>Rotate boat</WorldButton>
  </>;
}
