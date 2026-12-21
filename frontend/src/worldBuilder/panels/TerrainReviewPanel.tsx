import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { BufferAttribute, BufferGeometry } from "three";
import { WorldButton, WorldGeometryPicture } from "../components/WorldEditorChrome";
import frame from "../generation/binationalFrame.json";
import { readTerrainReview, terrainReviewMesh, terrainReviewBlockers, TERRAIN_REVIEW_LIMIT, type TerrainReview } from "../document/terrainReview";

function TerrainMesh({ review }: { review: TerrainReview }) {
  const geometry=useMemo(()=>{
    const mesh=terrainReviewMesh(review), g=new BufferGeometry();
    g.setAttribute("position",new BufferAttribute(mesh.positions,3));
    g.setIndex(new BufferAttribute(mesh.indices,1));g.computeVertexNormals();g.computeBoundingSphere();
    return g;
  },[review]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh geometry={geometry}>
    <meshStandardMaterial color="#b7a982" roughness={.92}/>
  </mesh>;
}
export default function TerrainReviewPanel({mapId,planOnly=false}: {mapId:string;planOnly?:boolean}){
  const file=useRef<HTMLInputElement>(null), epoch=useRef(0);
  const [review,setReview]=useState<TerrainReview>(), [status,setStatus]=useState("");
  const [overhead,setOverhead]=useState(false);
  useEffect(()=>()=>{epoch.current++},[]);
  async function load(selected:File|undefined){
    const gen=++epoch.current;setReview(undefined);setStatus("");
    if(!selected)return;
    try{
      if(selected.size>TERRAIN_REVIEW_LIMIT)throw Error("Choose a bounded review packet under 512 KiB.");
      const value=await readTerrainReview(await selected.text(),mapId);
      if(epoch.current===gen)setReview(value);
    }catch(e){if(epoch.current===gen)setStatus(e instanceof Error?e.message:"Terrain review could not be opened.");}
  }
  return <div className="ww-route">
    <p>Inspect the measured Silver Strand survey from this world editor. The file stays on this device and does not change your draft, saved world, or installed terrain.</p>
    <input ref={file} type="file" accept=".json,application/json" hidden
      onChange={e=>{const next=e.target.files?.[0];e.target.value="";void load(next)}}/>
    <WorldButton onPress={()=>file.current?.click()}>Open private 1:1 terrain packet</WorldButton>
    {status&&<p role="alert">{status}</p>}
    {review&&<>
      <div className="ww-route-summary"><strong>100 × 100 m measured area</strong><span>0.5 m survey samples · NAVD88 review</span></div>
      {!planOnly&&<WorldButton selected={overhead} onPress={()=>setOverhead(v=>!v)}>{overhead?"Switch to oblique":"View overhead"}</WorldButton>}
      <div style={{height: "clamp(240px,40vh,420px)",background:"#274558",borderRadius:8,overflow:"hidden"}}>
        {planOnly?<WorldGeometryPicture objects={[...review.objects]} label="Measured 100 metre terrain area"/>
          :<Canvas key={overhead?"overhead":"oblique"} frameloop="demand" camera={{position:overhead?[0,180,.01]:[110,73,110],fov:45,near:.1,far:1000}}>
            <ambientLight intensity={1.4}/><directionalLight position={[50,85,25]} intensity={2}/>
            <TerrainMesh review={review}/><OrbitControls makeDefault target={[0,0,0]} minDistance={8} maxDistance={260}/>
          </Canvas>}
      </div>
      <dl className="ww-route-checks"><div><dt>Measured elevation</dt><dd>{review.elevationRange[0].toFixed(2)}–{review.elevationRange[1].toFixed(2)} m NAVD88</dd></div>
      <div><dt>Survey origin</dt><dd>E {review.metadata.west.toFixed(2)}, N {review.metadata.north.toFixed(2)}</dd></div></dl>
      <p><strong>Gameplay test blocked</strong></p>
      <ul>{terrainReviewBlockers(frame,review).map(label=><li key={label}>{label}</li>)}</ul>
      <WorldButton onPress={()=>{epoch.current++;setReview(undefined);setStatus("")}}>Close survey</WorldButton>
    </>}
  </div>;
}
