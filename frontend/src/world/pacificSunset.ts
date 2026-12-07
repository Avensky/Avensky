// The regional map runs one western golden hour per shared weather cycle.
export function pacificSunset(mapId:string|undefined, seconds:number) {
  if(mapId!=="mini_san_diego") return 0;
  return (.5+.5*Math.cos(2*Math.PI*seconds/1200))**2;
}
