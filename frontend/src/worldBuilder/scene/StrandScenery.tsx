import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Group, Vector3 } from 'three';
import { useRenderSettingsStore } from '../../store/presentation/renderSettingsStore';
import type { LayoutObject } from '../document/layoutDocument';
import { strandScene } from './strandGeometry';

export default function StrandScenery({objects,low,live}:{
  objects:LayoutObject[];low:boolean;live:boolean;
}) {
  const quality=useRenderSettingsStore(s=>s.cityQuality);
  const preference=useRenderSettingsStore(s=>s.cityViewDistance);
  const root=useRef<Group>(null);
  const eye=useMemo(()=>new Vector3(),[]);
  const drawing=useMemo(()=>strandScene(objects),[objects]);
  useEffect(()=>()=>drawing.dispose(),[drawing]);
  useFrame(({camera})=>{
    if(!root.current)return;
    root.current.worldToLocal(camera.getWorldPosition(eye));
    const range=live && preference!=='auto'?Math.min(camera.far,preference):camera.far;
    drawing.update(eye,range,low || (live && quality==='fast'));
  });
  return <group ref={root} name="silver-strand">
    <primitive object={drawing.root} dispose={null}/>
  </group>;
}
