import { useEffect, useMemo, useRef } from "react";
import { Vector3, type BufferGeometry } from "three";
import { WorldButton } from "../components/WorldEditorChrome";
import type { Piece } from "../document/layoutDocument";
import { useEditorPreferences } from "../state/editorPreferences";
import { livePieceLimit } from "../generation/landscapePlacement";
import { useLayoutStore } from "../state/layoutStore";
import { rebuildRails } from "./rebuildRails";
import { changeFenceKit, useFenceKit, useFenceStatus } from "./privateKit";

function RebuildRails() {
  const doc=useLayoutStore(s=>s.doc);
  const {plan,note}=useMemo(()=>{
    if (!doc) return {plan:null,note:"Open a world to check its rails."};
    try {
      const next=rebuildRails(doc);
      if (!next.runs && !next.removed) return {plan:null,note:"No eligible legacy rails in this world."};
      const actions=[
        next.runs && `Fit ${next.panels} breakable panels across ${next.runs} runs`,
        next.removed && `Remove ${next.removed} overlapping bridge runs`,
      ].filter(Boolean);
      const warning=next.doc.objects.length>livePieceLimit ?
        ` This draft will have ${next.doc.objects.length} pieces, above the live limit of ${livePieceLimit}.` : "";
      return {plan:next,note:actions.join(". ")+". Applies to the whole world in one undo step."+warning};
    } catch (error) {
      return {plan:null,note:error instanceof Error ? error.message : "Cannot fit rails in this layout."};
    }
  },[doc]);
  return <>
    <WorldButton disabled={!plan} onPress={()=>{
      const state=useLayoutStore.getState();
      if (plan && state.doc===doc) state.commit(plan.doc,"Rails rebuilt. Undo restores the previous barriers.");
    }}>Rebuild Rails</WorldButton>
    <p className="ww-note" role="status">{note}</p>
  </>;
}

export function FenceInstaller() {
  const input=useRef<HTMLInputElement>(null);
  const kit=useFenceKit(), {busy,error}=useFenceStatus();
  const low=useEditorPreferences(s=>s.detail==="low");
  return <>
    <RebuildRails/>
    <input hidden ref={input} type="file" accept=".zip" aria-label="Road fence archive" onChange={e=>{
      const file=e.target.files?.[0];
      e.target.value="";
      if (file) void changeFenceKit(file);
    }}/>
    <WorldButton className="ww-primary" disabled={busy} onPress={()=>kit ? void changeFenceKit(null) : input.current?.click()}>
      {busy ? "Preparing rails…" : kit ? "Remove local kit" : "Install Road Fence Kit"}
    </WorldButton>
    {error && <p role="alert">{error}</p>}
    <p className="ww-note" role="status">{kit ? "Nine styles installed in this browser. Existing road rails use the kit automatically."
      : "Choose road-fence-kit.zip once per browser. Without it, maps draw simple barriers."}</p>
    {kit && low && <WorldButton onPress={()=>useEditorPreferences.getState().setDetail("auto")}>Enable detailed rails</WorldButton>}
  </>;
}

// Paint each installed mesh once without creating nine additional WebGL contexts.
export function FencePortrait({piece,geometry}:{piece:Piece;geometry:BufferGeometry}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const ctx=canvas.current?.getContext("2d");
    if (!ctx) return;
    const width=piece.size[0]>1 ? 103 : 364;
    const center=piece.size[0]>1 ? .44 : .68;
    const triangles=[], light=new Vector3(.2,.84,.5).normalize();
    const p=geometry.getAttribute("position");
    for(let i=0;i<p.count;i+=3) {
      const points=[i,i+1,i+2].map(j=>new Vector3(p.getX(j)*piece.size[0],(p.getY(j)-center)*piece.size[1],p.getZ(j)*piece.size[2])
        .applyAxisAngle(new Vector3(0,1,0),-.55).applyAxisAngle(new Vector3(1,0,0),.38));
      const [a,b,c]=points;
      const normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      if (normal.z>0) triangles.push({points,depth:a.z+b.z+c.z,k:Math.round(128+115*normal.dot(light))});
    }
    ctx.clearRect(0,0,432,300);
    for(const {points,k} of triangles.sort((a,b)=>a.depth-b.depth)) {
      ctx.fillStyle=ctx.strokeStyle="rgb("+k+","+(k+5)+","+(k+9)+")";
      ctx.beginPath();
      for(const point of points) ctx.lineTo(216+width*point.x,145-width*point.y);
      ctx.closePath();ctx.fill();ctx.stroke();
    }
  },[geometry,piece]);
  return <canvas ref={canvas} width={432} height={300} aria-hidden="true"/>;
}
