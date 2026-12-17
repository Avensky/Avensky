import { validateBuild, type PointBuild } from "../../../../packages/dialogue-catalog/progression.mjs";
const key = (owner:string,slot:string) => "avensky-dialogue-build-v1:" + JSON.stringify([owner,slot]);
// Cosmetic device-only profile. Do not use these values for physics, health,
// match permissions or any competitive information. Level comes from the saved
// character slot; do not persist a second XP/level authority.
export function readPointBuild(owner:string,slot:string,level:number):PointBuild|null {
  try {
    const raw=localStorage.getItem(key(owner,slot));
    if(!raw) return null;
    const record=JSON.parse(raw);
    return record?.version===1 ? validateBuild(record.build,level) : null;
  } catch {return null;}
}
export function savePointBuild(owner:string,slot:string,level:number,build:PointBuild):boolean {
  const clean=validateBuild(build,level);
  if(!owner||!slot||!clean) return false;
  try {localStorage.setItem(key(owner,slot),JSON.stringify({version:1,build:clean}));return true;}
  catch {return false;}
}
