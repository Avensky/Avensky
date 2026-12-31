import {create} from 'zustand';
export const patrolId='stage-nissan-gt-r-black-edition';
export const usePatrolPortrait=create<{image?:string;fleet:Record<string,string>;keys:Record<string,string>}>(()=>({fleet:{},keys:{}}));
