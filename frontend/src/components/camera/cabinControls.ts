import {create} from 'zustand';
export const mirrorSides=['left','center','right'] as const;
export type MirrorSide=typeof mirrorSides[number];
export const useCabinControls=create<{
  driver?:string; steering:boolean; sides:readonly MirrorSide[];
}>(()=>({steering:false,sides:[]}));
