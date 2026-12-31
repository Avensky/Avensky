// An export can reorder JSON keys. Object, group and membership arrays must
// still match exactly, as must every authored transform and terrain vertex.
export function sameLayout(a:unknown,b:unknown):boolean {
  if(a===b) return true;
  if(!a || !b || typeof a!=="object" || typeof b!=="object" || Array.isArray(a)!==Array.isArray(b)) return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length &&
    keys.every(key=>Object.hasOwn(b,key) && sameLayout(Reflect.get(a,key),Reflect.get(b,key)));
}
