import { useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import WorldBuilderScene from "../src/worldBuilder/scene/WorldBuilderScene";

type Inspection = { scene?: ReturnType<typeof useThree>["scene"]; camera?: ReturnType<typeof useThree>["camera"] };

export function InspectedWorld({ inspection }: { inspection: Inspection }) {
  const scene = useThree(state => state.scene), camera = useThree(state => state.camera);
  useLayoutEffect(() => { Object.assign(inspection, { scene, camera }); }, [inspection, scene, camera]);
  return <WorldBuilderScene/>;
}
