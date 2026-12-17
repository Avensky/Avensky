import { useRef } from "react";
import { WorldButton } from "../components/WorldEditorChrome";
import { useEditorPreferences } from "../state/editorPreferences";
import { install, useStatus, useTunnelKit } from "./privateTunnel";

export function TunnelInstaller() {
  const input=useRef<HTMLInputElement>(null);
  const finish=useRef<HTMLInputElement>(null);
  const kit=useTunnelKit(true),{busy,error}=useStatus();
  const low=useEditorPreferences(s=>s.detail==="low");
  return <>
    <input hidden ref={input} aria-label="Tunnel system OBJ" type="file" accept=".obj" onChange={e=>{
      const file=e.target.files?.[0];
      e.target.value="";
      if(file) void install(file);
    }}/>
    <WorldButton disabled={busy} onPress={()=>kit?void install(null):input.current?.click()}>
      {busy?"Preparing tunnels…":kit?"Remove local tunnel kit":"Install Tunnel System"}
    </WorldButton>
    {error && <p role="alert">{error}</p>}
    <p className="ww-note" role="status">{kit?"Tunnel System installed on this device. Road tunnels use fitted arches and portals.":"Choose Tunnelsystem.obj for detailed road tunnels on this device."}</p>
    {kit && <>
      <div className="ww-route-presets" role="group" aria-label="Tunnel style">
        {(["A","B","C"] as const).map(style=><WorldButton key={style} disabled={busy} selected={style===kit.style}
          onPress={()=>void install(style)}>Style {style}</WorldButton>)}
      </div>
      <input hidden ref={finish} aria-label="Tunnel wall finish" type="file" accept=".webp,.png" onChange={e=>{
        const file=e.target.files?.[0];
        e.target.value="";
        if(file) void install(file);
      }}/>
      <WorldButton disabled={busy} onPress={()=>kit.finish?void install("clear"):finish.current?.click()}>
        {kit.finish?"Remove "+kit.finish.split("_")[0]:"Add brick or concrete finish"}
      </WorldButton>
    </>}
    {kit && low && <WorldButton onPress={()=>useEditorPreferences.getState().setDetail("auto")}>Enable detailed tunnels</WorldButton>}
  </>;
}
