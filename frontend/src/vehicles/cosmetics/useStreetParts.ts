import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { create } from "zustand";
import { garageCopyKey, subscribeGarageCopies } from "../../net/garageCopyContext.ts";
import { useSocialStore } from "../../store/social/socialStore.ts";
import { hasPickupEditor } from "./pickupEquipment.ts";
import { factoryStreet, parseStreetLook, type StreetLook, type StreetParts } from "./streetParts.ts";

type Account = ReturnType<typeof useSocialStore.getState>;
type Entry = { installed?: StreetLook; draft?: StreetLook; session?:boolean };
const useLooks = create<Record<string,Entry>>(() => ({}));
const persisted = new Map<string,StreetLook | undefined>();
let reviewer:string | undefined;
function rememberReview({view,profileOwner}:Account) {
  if (view) reviewer = view.full_garage || view.permissions?.game_master ? view.profile.id : undefined;
  else if (profileOwner !== reviewer) reviewer = undefined;
}

// The same selected-copy context as the other garage settings survives a reconnect.
// Only a live title authorizes Apply. The full-fleet tester gets a separate memory slot.
function scope(id:string, state:Account) {
  if (!hasPickupEditor(id)) return "";
  if (typeof window !== "undefined" && window.location.search.includes("vehicle-review") &&
      new URLSearchParams(window.location.search).has("vehicle-review")) return "preview."+id;
  const {view,profileOwner} = state;
  const owner = view?.profile.id ?? profileOwner;
  if (!owner) return "";
  const key = garageCopyKey(id,"avensky.street.1."+JSON.stringify([owner,id]));
  const staff = "session."+key;
  if (view ? view.full_garage || view.permissions?.game_master : reviewer === owner) return staff;
  if (view && (!state.registeredProfile || !view.profile.active_character_id ||
      !view.profile.progression?.garage_vehicles?.includes(id))) return "";
  return key;
}

function load(key:string,id:string) {
  if (!key || key.startsWith("preview.") || key.startsWith("session.")) return;
  if (!persisted.has(key)) {
    try { persisted.set(key,parseStreetLook(localStorage.getItem(key),id)); }
    catch { return; }
  }
  return persisted.get(key);
}

function install(key:string,installed:StreetLook) {
  let session = key.startsWith("session.");
  // One write commits the paint, tint and fittings together. An explicit
  // factory reset must shadow the previous standalone paint preference.
  if (!session) {
    try { localStorage.setItem(key,JSON.stringify(installed)); }
    catch { session=true; }
  }
  useLooks.setState({[key]:{installed,session}});
}

// Other confirmed conversions on this copy can edit the shared finish.
// Their chassis never inherits the street hardware or engine sound.
export function editStreetFinish(id:string,patch:Partial<Pick<StreetLook,"paint"|"tone">>) {
  const account=useSocialStore.getState();
  const key=scope(id,account);
  if (!account.view || !key || key.startsWith("preview.")) return false;
  const installed=useLooks.getState()[key]?.installed ?? load(key,id);
  if (!installed) return false;
  install(key,{...installed,...patch});
  return true;
}

export function readStreetParts(id:string):StreetParts {
  const key = scope(id,useSocialStore.getState());
  return (useLooks.getState()[key]?.installed ?? load(key,id) ?? factoryStreet).parts;
}

function subscribeContext(changed:()=>void) {
  // Only mounted editors and vehicles need a subscription. Audio samples
  // the current driver synchronously and never mounts a garage listener.
  rememberReview(useSocialStore.getState());
  const career = useSocialStore.subscribe(state=>{ rememberReview(state); changed(); });
  const copies = subscribeGarageCopies(changed);
  return ()=>{ career(); copies(); };
}

function useStreetKey(id:string) {
  return useSyncExternalStore(subscribeContext,()=>scope(id,useSocialStore.getState()));
}

export function useStreetLook(id:string,preview:boolean) {
  const key = useStreetKey(id);
  const choice = useLooks(s=>(preview ? s[key]?.draft : undefined) ?? s[key]?.installed);
  return choice ?? load(key,id);
}
export function useStreetParts(id:string,preview:boolean):StreetParts {
  return useStreetLook(id,preview)?.parts ?? factoryStreet.parts;
}
export function useStreetPending(id:string) {
  const key = useStreetKey(id);
  return useLooks(s=>!!s[key]?.draft);
}

export function useStreetEditor(id:string) {
  const key = useStreetKey(id);
  const current = useLooks(s=>s[key]);
  const connected = useSocialStore(s=>!!s.view);
  const controls = useMemo(()=>{
    function discard() {
      if (key && useLooks.getState()[key]?.draft)
        useLooks.setState(s=>({[key]:{...s[key],draft:undefined}}));
    }
    function preview(draft:StreetLook) {
      if (key && key === scope(id,useSocialStore.getState()))
        useLooks.setState(s=>({[key]:{...s[key],draft}}));
    }
    function apply() {
      const state = useSocialStore.getState();
      const installed = useLooks.getState()[key]?.draft;
      if (!installed || !state.view || !key || key.startsWith("preview.") || key !== scope(id,state)) return;
      install(key,installed);
    }
    return {discard,preview,apply};
  },[id,key]);
  useLayoutEffect(()=>controls.discard,[controls]);
  if (!key) return;
  return {...controls, pending:!!current?.draft, canApply:connected && !key.startsWith("preview."),
    session:!!current?.session || key.startsWith("session.")};
}
