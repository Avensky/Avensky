import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { useNetworkStore } from "../../store/session/networkStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useNavigationStore } from "../../store/world/navigationStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { canDrive } from "../../controls/inputRouting";
import type { WorldLayout } from "../../worldBuilder/document/layoutDocument";
import type { DriverAppearance } from "../characters/driverAppearance";
import { HubNpc } from "./HubNpc";
import { useHubStore } from "./hubStore";
import { canReachQuest } from "./hubQuestModel";
import { useBoundUri } from "./uriPrologueBinding";
import { cancelUriConversation, requestUri } from "./uriPrologueClient";
import { keyTossPosition, URI_TITLE } from "./uriPrologueModel";
import { useUriStore } from "./uriPrologueStore";

const appearance: DriverAppearance = { body: "male", skin: "#bd8d72", hair: "#302522", hairStyle: "short", headwear: "none", headwearColor: "#193e39", top: "#31564e", bottom: "#27313c" };

function Keys() {
  const root = useRef<Group>(null);
  useFrame(() => {
    const toss = useUriStore.getState().toss;
    if (!root.current) return;
    const progress = toss ? (performance.now() - toss.startedAt - 250) / 1000 : -1;
    root.current.visible = Boolean(toss && progress >= 0 && progress <= 1);
    if (toss && root.current.visible) {
      root.current.position.fromArray(keyTossPosition(toss.event.from, toss.event.to, progress));
      root.current.rotation.set(progress * Math.PI * 3, progress * Math.PI * 2, .4);
    }
  });
  return <group ref={root} visible={false} name="uri-confirmed-key-toss">
    <mesh><torusGeometry args={[.055, .012, 5, 12]} /><meshStandardMaterial color="#dfd7bd" metalness={.8} roughness={.25} /></mesh>
    <mesh position={[0, -.09, 0]}><boxGeometry args={[.035, .12, .018]} /><meshStandardMaterial color="#dfd7bd" metalness={.8} roughness={.25} /></mesh>
    <mesh position={[.027, -.13, 0]}><boxGeometry args={[.06, .022, .018]} /><meshStandardMaterial color="#dfd7bd" metalness={.8} roughness={.25} /></mesh>
    <mesh position={[-.06, -.07, 0]}><boxGeometry args={[.065, .095, .018]} /><meshLambertMaterial color="#d6ad61" /></mesh>
  </group>;
}

export function HubUriWorld() {
  const view = useBoundUri(), pending = useUriStore(s => s.pending), toss = useUriStore(s => s.toss), line = useUriStore(s => s.line);
  const room = useNetworkStore(s => s.room_id), career = useSocialStore(s => s.view?.profile.active_character_id ?? s.view?.profile.id);
  const layout = useWorldStore(s => s.map?.map_id === "harbor_gate" ? s.map.authored_layout : undefined), revision = useWorldStore(s => s.map?.map_revision);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const requested = useRef<{ room: number; career: string; layout: WorldLayout; revision?: string } | null>(null);
  useEffect(() => {
    if (room == null || !career || !layout || pending) return;
    const old = requested.current;
    if (old?.room === room && old.career === career && old.layout === layout && old.revision === revision) return;
    requested.current = { room, career, layout, revision };
    void requestUri("uri_get");
  }, [room, career, layout, revision, pending]);
  useEffect(() => {
    if (view?.stage === "meet") useNavigationStore.getState().setMission({ title: URI_TITLE, objective: "Meet Uri at Avensky Tech for a delivery job.", target: { x: view.npc.position[0], z: view.npc.position[2] } });
    return () => { if (useNavigationStore.getState().mission?.title === URI_TITLE) useNavigationStore.getState().setMission(null); };
  }, [view]);
  useEffect(() => {
    if (!view?.npc.owned) return;
    const timer = window.setInterval(() => {
      const current = useUriStore.getState().view, actor = useHubStore.getState().actors[useNetworkStore.getState().playerId];
      if (current?.npc.owned && (!actor || !canDrive() || document.hidden || !canReachQuest(actor.feet, current.npc.position))) cancelUriConversation();
    }, 500);
    return () => window.clearInterval(timer);
  }, [view?.npc.owned]);
  useEffect(() => {
    if (!toss) return;
    const timer = window.setTimeout(() => useUriStore.setState(state => state.toss?.event.id === toss.event.id ? { toss: null } : {}), Math.max(0, toss.startedAt + 1900 - performance.now()));
    return () => window.clearTimeout(timer);
  }, [toss]);
  useEffect(() => {
    if (!line) return;
    const timer = window.setTimeout(() => useUriStore.setState(state => state.line?.id === line.id ? { line: null } : {}), Math.max(0, line.expiresAt - performance.now()));
    return () => window.clearTimeout(timer);
  }, [line]);
  if (!view) return null;
  return <group name="shared-uri-at-avensky-tech">
    <HubNpc id="uri" name="Uri" role="Avensky Tech" position={view.npc.position} yaw={view.npc.yaw} appearance={appearance}
      gesture={reduced ? undefined : toss ? { kind: "toss", startedAt: toss.startedAt } : view.npc.busy ? { kind: "talk", startedAt: 0 } : undefined} />
    {!reduced && toss && <Keys />}
    {view.stage === "meet" && <mesh position={[view.npc.position[0], view.npc.position[1] + 2.65, view.npc.position[2]]} raycast={() => {}}>
      <octahedronGeometry args={[.17]} /><meshBasicMaterial color="#ecc27a" />
    </mesh>}
  </group>;
}
