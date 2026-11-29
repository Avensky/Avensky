import { useEffect,useLayoutEffect,useRef,useState,type CSSProperties } from "react";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";
import { WHEELS,commandsForWheel,activeLocalPing,type Wheel } from "../../../../packages/dialogue-catalog/tactical.mjs";
import { MenuIcon,type MenuIconName } from "../../components/menus/MenuIcon";
import { useUIStore } from "../../store/menus/uiStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useMotionView } from "../../store/session/networkViews";
import { useWorldStore } from "../../store/world/worldStore";
import type { MenuAction } from "../../controls/inputRouting";
import { Minimap } from "../Minimap/Minimap";
import { openTactical,previewTacticalCommand,tacticalInputAllowed,tacticalSession,useTacticalStore } from "./tacticalStore";
import "./tactical.css";

const labels:Record<Wheel,string>={movement:"Movement",objective:"Objective",support:"Support",awareness:"Awareness",social:"Social",vehicle:"Vehicle"};
const icons:Record<Wheel,MenuIconName>={movement:"explore",objective:"missions",support:"support",awareness:"visualizers",social:"social",vehicle:"vehicles"};

export function TacticalLauncher(){
 return <button type="button" className="tactical-launcher chamfered-frame" onClick={openTactical} aria-label="Open tactical communication" title="Tactical communication · Shift+C"><MenuIcon name="social"/><span>Comms</span></button>;
}
export function TacticalLifecycle(){
 const preview=useTacticalStore(s=>s.preview),ping=useTacticalStore(s=>s.ping);
 const captions=usePreferencesStore(s=>s.dialogueSubtitles);
 const overlay=useUIStore(s=>s.overlay);
 useEffect(()=>{
  function sync(){const key=tacticalSession();useTacticalStore.getState().sync(key);if(useUIStore.getState().overlay==="tactical"&&(!key||!tacticalInputAllowed()))useUIStore.getState().closeOverlay();}
  const n=useMotionView.subscribe(sync),u=useUIStore.subscribe(sync),w=useWorldStore.subscribe(sync);
  const hidden=(event:Event)=>{if((document.hidden||event.type==="blur")&&useUIStore.getState().overlay==="tactical")useUIStore.getState().closeOverlay();};
  document.addEventListener("visibilitychange",hidden);window.addEventListener("blur",hidden);sync();
  return()=>{n();u();w();document.removeEventListener("visibilitychange",hidden);window.removeEventListener("blur",hidden);useTacticalStore.getState().sync(null);};
 },[]);
 useEffect(()=>{
  if(!ping&&!preview)return;
  const deadline=Math.min(ping?.expiresAt??Infinity,preview?.expiresAt??Infinity);
  const t=window.setTimeout(()=>useTacticalStore.getState().expire(performance.now()),Math.max(0,deadline-performance.now())+10);
  return()=>window.clearTimeout(t);
 },[ping,preview]);
 return captions&&preview&&overlay===null?<div className="tactical-preview-caption menu-panel-frame" role="status"><small>LOCAL COMMAND PREVIEW · NOT SENT</small><strong>{preview.subtitle}</strong></div>:null;
}

export function TacticalWheel(){
 const [section,setSection]=useState<Wheel|"map"|null>(null);
 const [notice,setNotice]=useState("");
 const ping=useTacticalStore(s=>s.ping),session=useTacticalStore(s=>s.session);
 const root=useRef<HTMLElement>(null),prior=useRef<string|null>(null);
 const hasPing=activeLocalPing(ping,session,performance.now());
 const close=()=>useUIStore.getState().closeOverlay();
 function back(){if(section){setSection(null);setNotice("");}else close();}
 function open(next:Wheel|"map"){prior.current=next;setSection(next);setNotice("");}
 function choose(intent:string){
  if(previewTacticalCommand(intent)){close();return;}
  setNotice("Command unavailable. Check your active map ping or wait briefly.");
 }
 useLayoutEffect(()=>{
  const selector=!section&&prior.current?'[data-tactical-id="'+prior.current+'"]':section==="map"?"[data-map-cursor]":"[data-tactical-id]:not(:disabled)";
  const first=root.current?.querySelector<HTMLElement>(selector)??root.current?.querySelector<HTMLElement>("button:not(:disabled)");
  first?.focus({preventScroll:true});
 },[section]);
 useEffect(()=>{
  function onAction(event:Event){
   const action=(event as CustomEvent<MenuAction>).detail;
   if(action==="back"){back();return;}
   if(section==="map"){
    if(action==="activate"&&document.activeElement instanceof HTMLElement&&document.activeElement.closest("[data-tactical-map]"))document.activeElement.click();
    else if(["left","right","up","down"].includes(action)){
     root.current?.querySelector<HTMLElement>("[data-map-cursor]")?.focus({preventScroll:true});
     window.dispatchEvent(new CustomEvent("avensky:map-cursor",{detail:action}));
    }else if(action==="previous_tab"||action==="next_tab")root.current?.querySelector<HTMLElement>('[data-tactical-zoom="'+(action==="next_tab"?"in":"out")+'"]')?.click();
    return;
   }
   const items=Array.from(root.current?.querySelectorAll<HTMLElement>("[data-tactical-id]:not(:disabled)")??[]);
   if(!items.length)return;
   const current=items.indexOf(document.activeElement as HTMLElement);
   if(action==="activate"){(items[current]??items[0]).click();return;}
   if(["left","right","up","down","previous_tab","next_tab"].includes(action)){
    const step=action==="left"||action==="up"||action==="previous_tab"?-1:1;
    items[(current<0?0:(current+step+items.length)%items.length)]?.focus({preventScroll:true});
   }
  }
  window.addEventListener("avensky:tactical-action",onAction);
  return()=>window.removeEventListener("avensky:tactical-action",onAction);
 },[section]);
 const entries=section&&section!=="map"?commandsForWheel(catalog,section):[];
 return <section ref={root} className="tactical-overlay" role="dialog" aria-modal="true" aria-label={section==="map"?"Tactical minimap":section?labels[section]+" wheel":"Tactical communication"}>
  <header className="tactical-heading"><button className="chamfered-frame" type="button" onClick={back}><MenuIcon name="back"/>{section?"Comms":"Close"}</button><strong>{section==="map"?"MAP":section?labels[section]:"TACTICAL COMMUNICATION"}</strong><small>LOCAL PREVIEW</small></header>
  {section==="map"?<div className="tactical-map-panel" data-tactical-map><Minimap forceExpanded tacticalMap/><p>Move cursor with D-pad / arrows, confirm on the map. Tap inside the map to mark a location. LB/RB or Q/E zooms.</p></div>:
   <div className="tactical-wheel" data-wheel-root={!section||undefined}>
    {!section?WHEELS.map((wheel,i)=><button type="button" key={wheel} className="tactical-segment chamfered-frame" data-tactical-id={wheel}
      style={{"--slot":i} as CSSProperties} onClick={()=>open(wheel)}><MenuIcon name={icons[wheel]}/><span>{labels[wheel]}</span></button>):
      entries.map((c,i)=><button type="button" key={c.intent} className="tactical-segment chamfered-frame" data-tactical-id={c.intent}
      style={{"--slot":i} as CSSProperties} disabled={c.requiresActivePing&&!hasPing} title={c.requiresActivePing&&!hasPing?"Place a personal ping on the minimap first":undefined} onClick={()=>choose(c.intent)}><MenuIcon name={icons[section]}/><span>{c.label}</span></button>)}
    <button type="button" className="tactical-center chamfered-frame" data-tactical-id={section?"back":"map"} onClick={()=>section?back():open("map")}><MenuIcon name={section?"back":"open_world"}/><span>{section?"Back":"Minimap"}</span></button>
   </div>}
  <footer><span>{hasPing?"Personal ping active":"No active personal ping"}</span><span>{notice||"Commands are previewed locally, not transmitted."}</span></footer>
 </section>;
}
