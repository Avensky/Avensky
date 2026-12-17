import { useCallback, useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import { useCommittedResource } from "../characters/useCommittedResource";
import type { DriverAppearance } from "../characters/driverAppearance";
import { HubAvatar, type HubGesture } from "./HubAvatars";
import type { QuestPosition } from "./hubQuestModel";
import { hubNpcCharacter } from "./hubCharacterLook";
import { HubUriCharacter } from "./HubUriCharacter";

/** Authored hero identity and nameplate; pose and availability remain owned by
 * the confirmed quest/Uri actor rather than the local player's saved hero.
 */
export function HubNpc({ id, name, role, position, yaw, appearance, gesture }: {
  id: "uri" | "inez"; name: string; role: string; position: QuestPosition; yaw: number; appearance: DriverAppearance; gesture?: HubGesture;
}) {
  const look = useMemo(() => hubNpcCharacter(id, appearance), [id, appearance]);
  const create = useCallback(() => {
    const canvas = document.createElement("canvas"); canvas.width = 384; canvas.height = 128;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#142624"; context.fillRect(0, 0, 384, 128);
    context.fillStyle = "#e3ba70"; context.fillRect(0, 0, 7, 128);
    context.fillStyle = "#f4f8f7"; context.textAlign = "center"; context.font = "bold 40px sans-serif"; context.fillText(name.toUpperCase(), 192, 57);
    context.fillStyle = "#a9cec2"; context.font = "22px sans-serif"; context.fillText(role.toUpperCase(), 192, 96);
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
    return { texture, dispose() { texture.dispose(); } };
  }, [name, role]);
  const resources = useCommittedResource(create);
  if (!resources) return null;
  const avatar = <HubAvatar id={id} look={look} gesture={gesture}
    pose={{ id, feet: position, yaw: yaw * Math.PI / 180, speed: 0, grounded: true }} />;
  return <>
    {id === "uri" ? <HubUriCharacter position={position} yaw={yaw} gesture={gesture} fallback={avatar} /> : avatar}
    <sprite position={[position[0], position[1] + 2.12, position[2]]} scale={[1.6, .53, 1]} raycast={() => {}}>
      <spriteMaterial map={resources.texture} transparent depthWrite={false} />
    </sprite>
  </>;
}
