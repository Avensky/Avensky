import trace from "./palmGridTrace.json" with {type:"json"};

// Match shared source nodes, not approximate crossings in a rendered map.
// A short street never acquires an invented continuation to the next arterial.
export const crossStreets = [
  ["9th","street9"],["Emory","Emory St"],["10th","10th St"],["11th","street11"],
  ["Florida","Florida St"],["12th","12th St"],["Florence","florencePartial"],
  ["13th","street13"],["Georgia","Georgia St"],["16th","street16"],
  ["Thermal","thermal"],["18th","street18"],["Saturn","saturn"],
] as const;
export const southAxis=[...trace.coronadoWest,...trace.imperialBeachWest.slice(1)];
export function sharedPoint(a:number[][],b:number[][]) {
  const shared=a.filter(([x,z])=>b.some(p=>p[0]===x && p[1]===z));
  if(shared.length>1) throw Error("Ambiguous street crossing");
  return shared[0];
}

export function gridCrossings() {
  return crossStreets.map(([name,key])=>{
    const guide=trace[key];
    const palm=sharedPoint(guide,trace.palmEast), donax=sharedPoint(guide,trace.donaxEast);
    if(!palm || !donax) throw Error("Disconnected "+name);
    return {name,guide,palm,donax,south:sharedPoint(guide,southAxis)};
  });
}
