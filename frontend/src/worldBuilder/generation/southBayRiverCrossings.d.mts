import type {southBaySource} from './southBayCorridors.ts';
import type {V3,WorldLayout} from '../document/layoutDocument.ts';

export function raiseSweetwaterRoadSource<T extends typeof southBaySource>(source:T):T;
export function applySouthBayRiverCrossings(layout:WorldLayout):WorldLayout;
export function riverLift(x:number,z:number):number;
export const riverRailReservation:V3[];
