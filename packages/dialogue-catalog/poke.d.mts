export function isCharacterTap(input:{durationMs:number;maxTravelPx:number;endHit:boolean;cancelled:boolean}):boolean;
export function createPokeTracker(options?:{required?:number;windowMs?:number;cooldownMs?:number}):{record(sceneKey:string,now:number):boolean;reset():void};
