import {useLayoutEffect,useRef} from 'react';
import type {Object3D} from 'three';
import {usePreferencesStore} from '../../store/preferences/preferencesStore';
import {mountPatrolBar} from './patrolBar';

export function usePatrolBar(root:Object3D,model:string){
  const ref=useRef<ReturnType<typeof mountPatrolBar>>(undefined);
  useLayoutEffect(()=>{
    const bar=mountPatrolBar(root,model);
    ref.current=bar;
    return ()=>{bar?.dispose();ref.current=undefined;};
  },[root,model]);
  return ref;
}

export function steadyPatrolLights(){
  return usePreferencesStore.getState().reducedMotion ||
    Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}
