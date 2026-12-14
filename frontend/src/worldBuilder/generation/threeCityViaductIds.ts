const PREFIX = "inner-viaduct-";

export function viaductRoadForPiece(id:string): string|undefined {
  const match = /^(inner-viaduct-(?:ring-[0-7]|chord|east-approach|west-approach|gardens-approach))(?:-([0-2]))?$/.exec(id);
  if (!match) return;
  const split = match[1] === PREFIX+"chord" ? 3 : match[1] === PREFIX+"east-approach" ? 2 : 1;
  if (split===1 ? match[2]!==undefined : match[2]===undefined || Number(match[2])>=split) return;
  return match[1];
}
