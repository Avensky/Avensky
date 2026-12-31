import { create } from "zustand";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";
import { activeLocalPing, commandPreview, localPing, type LocalPing, type LocalCommandPreview } from "../../../../packages/dialogue-catalog/tactical.mjs";
import { useNetworkStore } from "../../store/session/networkStore";
import { useWorldStore } from "../../store/world/worldStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { useGameStore } from "../../store/presentation/gameStore";
import { performanceOverlayHasFocus } from "../../performance/performanceOverlayStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useSocialStore } from "../../store/social/socialStore";

export function tacticalSession() {
  const ui=useUIStore.getState(), n=useNetworkStore.getState(),me=n.getMe(),match=n.snapshot?.match_state,map=useWorldStore.getState().map;
  const profile=useSocialStore.getState().view?.profile;
  if(ui.screen!=="sandbox"||ui.isModeLoading||!n.connected||!n.playerId||!me||me.health?.defeated||!map||
    (n.room_id!==null&&n.room_id!==me.room_id)||match?.phase==="ended")return null;
  return JSON.stringify([n.playerId,me.room_id,n.team,map.map_id,map.map_revision??null,
    profile?.active_character_id??profile?.id??null,match?.match_id??"free",match?.phase??"world"]);
}
export function tacticalInputAllowed() {
  const ui=useUIStore.getState(),n=useNetworkStore.getState();
  const age=performance.now()-(n.snapshot?.received_at_ms??-Infinity);
  return !!tacticalSession()&&age>=0&&age<1000&&!document.hidden&&!useTextKeyboardStore.getState().session&&
    !useGameStore.getState().editor&&!performanceOverlayHasFocus()&&(ui.overlay===null||ui.overlay==="tactical");
}
let sequence=0;
export type TacticalActionId="context"|"camera"|"comms"|"map"|"missions"|"controls";
export type TacticalEntry="actions"|"comms";
export const useTacticalStore=create<{session:string|null;entry:TacticalEntry;actionFocus:TacticalActionId|null;ping:LocalPing|null;preview:LocalCommandPreview|null;lastPing:number;lastCommand:number;sync:(session:string|null)=>void;expire:(now:number)=>void;clearPing:()=>void}>((set,get)=>({
  session:null,entry:"actions",actionFocus:"context",ping:null,preview:null,lastPing:-Infinity,lastCommand:-Infinity,
  sync:session=>{if(get().session!==session)set({session,entry:"actions",actionFocus:"context",ping:null,preview:null,lastPing:-Infinity,lastCommand:-Infinity});},
  expire:now=>{const s=get();if(s.ping&&!activeLocalPing(s.ping,s.session,now))set({ping:null});if(s.preview&&now>=s.preview.expiresAt)set({preview:null});},
  clearPing:()=>set({ping:null}),
}));
export function openTactical(entry:TacticalEntry="actions") {
  if(!tacticalInputAllowed()||useUIStore.getState().overlay!==null)return false;
  useTacticalStore.getState().sync(tacticalSession());
  useTacticalStore.setState({entry,actionFocus:"context"});
  useUIStore.getState().setOverlay("tactical");return true;
}
// Only invoked by the minimap after a valid tap inside its displayed area (or
// its accessible cursor). This is a personal marker, NOT a server-accepted ping.
export function placePersonalMapPing(point:{x:number;z:number},session:string) {
  if(!tacticalInputAllowed()||tacticalSession()!==session)return false;
  const now=performance.now();useTacticalStore.getState().sync(session);
  const s=useTacticalStore.getState();if(now-s.lastPing<600)return false;
  const ping=localPing(session,point,now,++sequence);if(!ping)return false;
  useTacticalStore.setState({ping,lastPing:now});return true;
}
export function previewTacticalCommand(intent:string) {
  const session=tacticalSession();if(!session||!tacticalInputAllowed()||useUIStore.getState().overlay!=="tactical")return false;
  const now=performance.now();useTacticalStore.getState().sync(session);
  const s=useTacticalStore.getState();if(now-s.lastCommand<1000)return false;
  const preview=commandPreview(catalog,intent,session,s.ping,now);if(!preview)return false;
  // Do not submit a fabricated server_validated event to the dialogue director.
  useTacticalStore.setState({preview:usePreferencesStore.getState().dialogueSubtitles?preview:null,lastCommand:now});
  return true;
}
