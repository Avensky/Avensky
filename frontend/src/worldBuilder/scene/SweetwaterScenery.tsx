import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Fog, Group, Vector3 } from 'three';
import { useRenderSettingsStore } from '../../store/presentation/renderSettingsStore';
import { sweetwaterHorizon } from '../generation/sweetwaterHorizon.mjs';
import { sweetwaterMosaic } from '../generation/sweetwaterMosaic.mjs';
import { sweetwaterRails } from '../generation/sweetwaterRails.mjs';
import { sweetwaterPort } from '../generation/sweetwaterPort.mjs';
import { sweetwaterShore } from '../generation/sweetwaterShore.mjs';
import { harborDistance, harborScene, sweetwaterSites } from './sweetwaterGeometry';
import type { LayoutObject } from '../document/layoutDocument';

// Both the editor and the live district supply the actual loaded ground.
// Retire a pier's dressing when the corresponding ground leaves the stream.
export default function SweetwaterScenery({objects,low,live}:{
  objects:LayoutObject[];low:boolean;live:boolean;
}) {
  const {yard,marina,tidal,liner,north,south,railNorth,railSouth}=useMemo(()=>sweetwaterSites(objects),[objects]);
  const quality=useRenderSettingsStore(s=>s.cityQuality);
  const preference=useRenderSettingsStore(s=>s.cityViewDistance);
  const fast=low || (live && quality==='fast');
  const touch=useMemo(()=>window.matchMedia?.('(pointer: coarse)')?.matches??false,[]);
  const [near,setNear]=useState(false);
  const root=useRef<Group>(null);
  const eye=useMemo(()=>new Vector3(),[]);
  const drawing=useMemo(()=>{
    if(!near || !(yard||marina||tidal||north||south||railNorth||railSouth))return;
    const port=sweetwaterPort().filter(p=>p.group==='marina'?marina:yard);
    if(tidal)port.push(...sweetwaterShore());
    if(north||south)port.push(...sweetwaterMosaic().filter(p=>p.group==='garden-north'?north:south));
    if(railNorth||railSouth)port.push(...sweetwaterRails().filter(p=>p.group==='tracks-north'?railNorth:railSouth));
    return harborScene(port,sweetwaterHorizon(),fast);
  },[near,yard,marina,tidal,fast,north,south,railNorth,railSouth]);
  useEffect(()=>()=>drawing?.dispose(),[drawing]);
  useFrame(({camera,scene})=>{
    if(!root.current)return;
    root.current.worldToLocal(camera.getWorldPosition(eye));
    const auto=!live || preference==='auto';
    const range=Math.min(camera.far,auto ? (live && touch?2000:4300) : preference);
    const resident=harborDistance(eye)<Math.min(1270,range+150)+(near?75:0);
    if(near!==resident)setNear(resident);
    if(!drawing)return;
    const fog=scene.fog instanceof Fog?scene.fog:undefined;
    const tint=fog?.color;
    const brightness=tint?Math.min(1,.04+.74*(tint.r+tint.g+tint.b)):1;
    drawing.update(eye,range,auto,liner,brightness,fog?.far??range);
  });
  return <group ref={root} name="sweetwater-scene">
    {drawing && <primitive object={drawing.root} dispose={null}/>}
  </group>;
}
