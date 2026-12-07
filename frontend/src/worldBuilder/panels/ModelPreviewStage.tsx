import { OrbitControls, PerspectiveCamera } from "@react-three/drei";
import type { V3 } from "../document/layoutDocument";
import { useEditorPalette } from "../state/editorPreferences";

export function ModelPreviewStage({ center, span }: { center: V3; span: number }) {
  const palette = useEditorPalette();
  return (
    <>
      <color attach="background" args={[palette.background]} />
      <hemisphereLight args={["#e7f1ff", "#142539", 2.8]} />
      <directionalLight position={[span, span * 2, span]} intensity={3} />
      <PerspectiveCamera
        makeDefault
        position={[
          center[0] + span * 0.95,
          center[1] + span * 0.85,
          center[2] + span * 1.2,
        ]}
        fov={42}
        near={0.02}
        far={span * 20}
      />
      <OrbitControls
        makeDefault
        target={center}
        minDistance={span * 0.15}
        maxDistance={span * 4}
      />
      <gridHelper
        args={[span * 2, 20, palette.axis, palette.grid]}
        position={[0, -0.025, 0]}
      />
    </>
  );
}
