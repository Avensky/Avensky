import { degrees, makePieceObject, pieceById } from "../document/layoutDocument.ts";

/** Authored, registered assemblies. Dimensions are metres; no placement stretches the art. */
export const marinaDockAssemblies = [
  {asset:"lsp-marina-deck", length:6, width:3},
  {asset:"lsp-marina-finger", length:3.6, width:1.4},
  {asset:"lsp-marina-guest-quay", length:93, width:3},
  {asset:"lsp-marina-member-spine", length:86, width:3},
  {asset:"lsp-marina-finger-14-25", length:14.25, width:1.4},
  {asset:"lsp-marina-finger-11-4", length:11.4, width:1.4},
  {asset:"lsp-marina-regional-spine-48", length:48, width:2.1},
  {asset:"lsp-marina-regional-spine-46", length:46, width:2.1},
  {asset:"lsp-marina-regional-finger-7", length:7, width:1.3},
] as const;

/** Centre a native open boarding deck at its walking elevation, with the float below it. */
export function landingStageMarinaDock(id:string, name:string, x:number, z:number,
    width:number, depth:number, deckY:number, yaw=0) {
  const across = width >= depth;
  const length = across ? width : depth, beam = across ? depth : width;
  const assembly = marinaDockAssemblies.find(a=>Math.abs(a.length-length)<.00001 && Math.abs(a.width-beam)<.00001);
  if (!assembly) throw Error("No authored open marina dock for "+width+" × "+depth+" m");
  const piece = pieceById("prefab-"+assembly.asset);
  if (!piece) throw Error("Missing registered Landing Stage marina assembly "+assembly.asset);
  return makePieceObject(piece,id,name,[x,deckY,z],degrees(yaw+(across ? 0 : 90)));
}
