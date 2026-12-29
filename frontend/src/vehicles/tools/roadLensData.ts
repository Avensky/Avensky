import { BufferAttribute, BufferGeometry } from "three";
import profiles from "./roadLensGeometry.json" with { type: "json" };

// The staging renderer uses the same optics as the game without booting the
// camera, garage station or live vehicle alignment stores.
export type RoadLensProfile = {floor:number; mounts:number[][]; xyz:string; role:string; indices:string; uv?:string; mask?:string};
export const lensProfiles:Record<string,RoadLensProfile> = profiles;
export const SERVICE_BRAKE_LAMP = 1 << 12;
export const AE_HINGE = [-.027568057, .729372382, 1.805554390] as const;
export const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export function lensGeometry(profile:RoadLensProfile) {
  const geometry=new BufferGeometry();
  const mm=new Int16Array(bytes(profile.xyz).buffer);
  geometry.setAttribute('position',new BufferAttribute(Float32Array.from(mm,n=>n/1000),3));
  if(profile.uv) geometry.setAttribute('uv',new BufferAttribute(new Uint16Array(bytes(profile.uv).buffer),2,true));
  geometry.setAttribute('lensRole',new BufferAttribute(bytes(profile.role),1));
  geometry.setIndex(new BufferAttribute(new Uint16Array(bytes(profile.indices).buffer),1));
  return geometry;
}
