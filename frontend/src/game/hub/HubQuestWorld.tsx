import { useEffect, useRef } from "react";
import type { DriverAppearance } from "../characters/driverAppearance";
import { useWorldStore } from "../../store/world/worldStore";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { canDrive } from "../../controls/inputRouting";
import { HubNpc } from "./HubNpc";
import { useHubStore } from "./hubStore";
import { canReachQuest, INEZ_ANCHOR, SHIPMENT_ANCHOR } from "./hubQuestModel";
import { projectHubQuestMission, useHubQuestStore } from "./hubQuestStore";
import { cancelHubConversation, requestHubQuest } from "./hubQuestClient";
import { useBoundHubQuest } from "./hubQuestBinding";
import type { WorldLayout } from "../../worldBuilder/document/layoutDocument";
import { useBoundUri } from "./uriPrologueBinding";

const inezAppearance: DriverAppearance = {
  body: "female", skin: "#b77e5f", hair: "#282222", hairStyle: "short", headwear: "none", headwearColor: "#315b55", top: "#386c61", bottom: "#28323a",
};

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
  const meetUri = useBoundUri()?.stage === "meet";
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
    projectHubQuestMission(meetUri ? null : quest);
    return () => projectHubQuestMission(null);
  }, [quest, meetUri]);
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
    <HubNpc id="inez" name="Inez" role="Parts & repairs" position={quest.npc.position} yaw={quest.npc.yaw} appearance={inezAppearance} />
    {quest.shipment.available && <group name="quay-shipment" position={quest.shipment.position}>
      <mesh position={[0, .36, 0]} castShadow receiveShadow>
        <boxGeometry args={[.92, .72, .72]} /><meshLambertMaterial color="#9b7552" />
      </mesh>
      {[-.28, .28].map(x => <mesh key={x} position={[x, .36, 0]}><boxGeometry args={[.075, .735, .735]} /><meshLambertMaterial color="#d4b783" /></mesh>)}
      <mesh position={[0, .365, .365]}><planeGeometry args={[.28, .19]} /><meshBasicMaterial color="#f0e6cb" /></mesh>
    </group>}
    {!meetUri && quest.stage !== "complete" && <ObjectiveRing position={quest.stage === "collect" ? quest.shipment.position : quest.npc.position} />}
  </group>;
}
