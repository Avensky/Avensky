import { useCallback } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import { useCommittedResource } from "../characters/useCommittedResource";
import { createWalkingDriverGeometries } from "../../vehicles/drivers/driverGeometry";
import type { DriverAppearance } from "../characters/driverAppearance";
import { HubAvatar, type HubGesture } from "./HubAvatars";
import type { QuestPosition } from "./hubQuestModel";

/** The existing public gameplay rig, with a local authored identity and sign. */
export function HubNpc({ id, name, role, position, yaw, appearance, gesture }: {
  id: string; name: string; role: string; position: QuestPosition; yaw: number; appearance: DriverAppearance; gesture?: HubGesture;
}) {
  const create = useCallback(() => {
    const geometry = createWalkingDriverGeometries();
    const canvas = document.createElement("canvas"); canvas.width = 384; canvas.height = 128;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#142624"; context.fillRect(0, 0, 384, 128);
    context.fillStyle = "#e3ba70"; context.fillRect(0, 0, 7, 128);
    context.fillStyle = "#f4f8f7"; context.textAlign = "center"; context.font = "bold 40px sans-serif"; context.fillText(name.toUpperCase(), 192, 57);
    context.fillStyle = "#a9cec2"; context.font = "22px sans-serif"; context.fillText(role.toUpperCase(), 192, 96);
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
    return { geometry, texture, dispose() { texture.dispose(); for (const item of Object.values(geometry)) item.dispose(); } };
  }, [name, role]);
  const resources = useCommittedResource(create);
  if (!resources) return null;
  return <>
    <HubAvatar id={id} geometry={resources.geometry} appearance={appearance} gesture={gesture}
      pose={{ id, feet: position, yaw: yaw * Math.PI / 180, speed: 0, grounded: true }} />
    <sprite position={[position[0], position[1] + 2.12, position[2]]} scale={[1.6, .53, 1]} raycast={() => {}}>
      <spriteMaterial map={resources.texture} transparent depthWrite={false} />
    </sprite>
  </>;
}
