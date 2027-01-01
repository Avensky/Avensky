import {create} from 'zustand';
export const patrolId='stage-nissan-gt-r-black-edition';
type Portraits = {
  image?: string;
  fleet: Record<string,string>;
  keys: Record<string,string>;
  family: Record<string,{revision:string;src:string}>;
};
export const usePatrolPortrait=create<Portraits>(()=>({fleet:{},keys:{},family:{}}));
