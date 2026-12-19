import type {southBaySource} from './southBayCorridors.ts';
import type {LayoutObject} from '../document/layoutDocument.ts';

export type JStreetProfile = {roadId:string; changedRows:number[]; maximumHeightChange:number};
export type JStreetLocalTie = {roadId:string; tailId:string; splitRow:number; station:number; level:number; changedRows:number[]};
export function applyJStreetCrossing<T extends typeof southBaySource>(source:T): T & {
  jStreetProfile:JStreetProfile[];
  jStreetLocalTie:JStreetLocalTie;
};
export function jStreetFoundations(source:typeof southBaySource, ground:{
  footprint(x:number,z:number,width:number,depth:number,yaw:number):{low:number}|undefined|null;
}):LayoutObject[];
