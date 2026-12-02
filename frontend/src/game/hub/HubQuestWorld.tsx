import { useCallback, useEffect, useRef } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import { useCommittedResource } from "../characters/useCommittedResource";
import type { DriverAppearance } from "../characters/driverAppearance";
import { createWalkingDriverGeometries } from "../../vehicles/drivers/driverGeometry";
import { useWorldStore } from "../../store/world/worldStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { canDrive } from "../../controls/inputRouting";
import { HubAvatar } from "./HubAvatars";
import { useHubStore } from "./hubStore";
import { canReachQuest, INEZ_ANCHOR, SHIPMENT_ANCHOR } from "./hubQuestModel";
import { projectHubQuestMission, useHubQuestStore } from "./hubQuestStore";
import { cancelHubConversation, requestHubQuest } from "./hubQuestClient";
import { useBoundHubQuest } from "./hubQuestBinding";
import type { WorldLayout } from "../../worldBuilder/document/layoutDocument";

const inezAppearance: DriverAppearance = {
  body: "female", skin: "#b77e5f", hair: "#282222", hairStyle: "short", headwear: "none", headwearColor: "#315b55", top: "#386c61", bottom: "#28323a",
};

function InezActor({ position, yaw }: { position: [number, number, number]; yaw: number }) {
  const create = useCallback(() => {
    const geometry = createWalkingDriverGeometries();
    const canvas = document.createElement("canvas");
    canvas.width = 384; canvas.height = 128;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#142624"; context.fillRect(0, 0, 384, 128);
    context.fillStyle = "#e3ba70"; context.fillRect(0, 0, 7, 128);
    context.fillStyle = "#f4f8f7"; context.textAlign = "center"; context.font = "bold 40px sans-serif"; context.fillText("INEZ", 192, 57);
    context.fillStyle = "#a9cec2"; context.font = "22px sans-serif"; context.fillText("PARTS & REPAIRS", 192, 96);
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
    return { geometry, texture, dispose() { texture.dispose(); for (const item of Object.values(geometry)) item.dispose(); } };
  }, []);
  const resources = useCommittedResource(create);
  if (!resources) return null;
  return <>
    <HubAvatar id="inez" geometry={resources.geometry} appearance={inezAppearance} pose={{ id: "inez", feet: position, yaw: yaw * Math.PI / 180, speed: 0, grounded: true }} />
    <sprite position={[position[0], position[1] + 2.12, position[2]]} scale={[1.6, .53, 1]} raycast={() => {}}>
      <spriteMaterial map={resources.texture} transparent depthWrite={false} />
    </sprite>
  </>;
}

function ObjectiveRing({ position }: { position: [number, number, number] }) {
  return <group position={position} name="first-delivery-objective">
    <mesh position={[0, .045, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => {}}>
      <ringGeometry args={[.85, .94, 32]} /><meshBasicMaterial color="#ecc27a" transparent opacity={.85} depthWrite={false} />
    </mesh>
    <mesh position={[0, 2.65, 0]} raycast={() => {}}>
      <octahedronGeometry args={[.17]} /><meshBasicMaterial color="#ecc27a" />
    </mesh>
  </group>;
}

export function HubQuestWorld() {
  const quest = useBoundHubQuest();
  const pending = useHubQuestStore(s => s.pending);
  const room = useNetworkStore(s => s.room_id);
  const career = useSocialStore(s => s.view?.profile.active_character_id ?? s.view?.profile.id);
  const layout = useWorldStore(s => s.map?.map_id === "harbor_gate" ? s.map.authored_layout : undefined);
  const mapRevision = useWorldStore(s => s.map?.map_revision);
  const requested = useRef<{ room: number; career: string; layout: WorldLayout; revision?: string } | null>(null);
  useEffect(() => {
    if (room == null || !career || !layout || pending) return;
    const previous = requested.current;
    if (previous?.room === room && previous.career === career && previous.layout === layout && previous.revision === mapRevision) return;
    requested.current = { room, career, layout, revision: mapRevision };
    void requestHubQuest("quest_get");
  }, [room, career, layout, mapRevision, pending]);
  useEffect(() => {
    projectHubQuestMission(quest);
    return () => projectHubQuestMission(null);
  }, [quest]);
  useEffect(() => {
    if (!quest?.npc.owned) return;
    const timer = window.setInterval(() => {
      const state = useHubQuestStore.getState(), net = useNetworkStore.getState();
      const actor = useHubStore.getState().actors[net.playerId];
      if (state.view?.npc.owned && (!actor || !canDrive() || document.visibilityState === "hidden" || !canReachQuest(actor.feet, state.view.npc.position))) cancelHubConversation();
    }, 500);
    return () => window.clearInterval(timer);
  }, [quest?.npc.owned]);
  if (!quest || quest.world_id !== room || quest.career_id !== career || !layout) return null;
  // Installed authored objects identify this content. Positions are confirmed
  // by the server from those same editable anchors, keeping rendering and reach
  // checks together while a revised map snapshot is being installed.
  const npc = layout.objects.find(object => object.id === INEZ_ANCHOR);
  const shipment = layout.objects.find(object => object.id === SHIPMENT_ANCHOR);
  if (!npc || !shipment) return null;
  return <group name="harbor-first-delivery">
    <InezActor position={quest.npc.position} yaw={quest.npc.yaw} />
    {quest.shipment.available && <group name="quay-shipment" position={quest.shipment.position}>
      <mesh position={[0, .36, 0]} castShadow receiveShadow>
        <boxGeometry args={[.92, .72, .72]} /><meshLambertMaterial color="#9b7552" />
      </mesh>
      {[-.28, .28].map(x => <mesh key={x} position={[x, .36, 0]}><boxGeometry args={[.075, .735, .735]} /><meshLambertMaterial color="#d4b783" /></mesh>)}
      <mesh position={[0, .365, .365]}><planeGeometry args={[.28, .19]} /><meshBasicMaterial color="#f0e6cb" /></mesh>
    </group>}
    {quest.stage !== "complete" && <ObjectiveRing position={quest.stage === "collect" ? quest.shipment.position : quest.npc.position} />}
  </group>;
}
