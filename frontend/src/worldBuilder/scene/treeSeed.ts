// Adjacent street trees can have exactly the same yaw. Stagger their
// animation and species by permanent ID, independent of selection order.
export function treeSeed(id:string) {
  let seed=2166136261;
  for(let i=0;i<id.length;i++) seed=Math.imul(seed^id.charCodeAt(i),16777619);
  return seed>>>0;
}
