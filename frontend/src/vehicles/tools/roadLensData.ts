import { fitCharger70Rear } from "./charger70Rear.ts";
import { fitSkylineLamps } from "./skylineLamps.ts";
import { BufferAttribute, BufferGeometry } from "three";
import profiles from "./roadLensGeometry.json" with { type: "json" };

// The staging renderer uses the same optics as the game without booting the
// camera, garage station or live vehicle alignment stores.
export type RoadLensProfile = {floor:number; mounts:number[][]; xyz:string; role:string; indices:string; uv?:string; mask?:string};
// Center the two projected beams on the outboard passing lights. Leave the
// cached JSON alone (the original mounts sat between the two lamps per side).
export const lensProfiles:Record<string,RoadLensProfile> = {
  ...profiles,
  charger70: { ...profiles.charger70, mounts: [[.692,-.080,2.422],[-.692,-.080,2.422]] },
};
export const SERVICE_BRAKE_LAMP = 1 << 12;
export const AE_HINGE = [-.027568057, .729372382, 1.805554390] as const;
export const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));

// Compatibility for the existing bake. Never modify the cached profiles.
// New bakes have both front indicators and only the four red R34 rings.
function repairBakedPairs(profile: RoadLensProfile, mm: Int16Array, role: Uint8Array, index: Uint16Array) {
  if (profile === lensProfiles.charger70 && role.length === 704 && index.length === 3303) {
    // The inboard pair shares the original reflector atlas but is high-only.
    for (let i = 0; i < role.length; i++) {
      if (role[i] === 1 && Math.abs(mm[i*3]) < 600) role[i] = 12;
    }
    return fitCharger70Rear(mm, role, index);
  }
  if (profile === lensProfiles.skyline34) {
    // Exclude the low reflector and the cover over the independent center stop.
    index = index.filter((_, offset) => {
      const i = index[offset - offset % 3]; // Always keep or drop a whole triangle.
      return role[i] !== 4 || (mm[3*i+1] > 0 && Math.abs(mm[3*i]) > 350);
    });
    if (!profile.uv && role.length === 722 && index.length === 3063) return fitSkylineLamps(mm, role, index);
  } else if (profile === lensProfiles.timecar && !role.some((r, i) => r === 7 && mm[3*i+2] > 0)) {
    const mirror = new Map<number, number>(), xyz: number[] = [], faces: number[] = [];
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i];
      if (role[a] !== 6 || mm[3*a+2] < 2000) continue;
      for (let j = 2; j >= 0; j--) {
        const v = index[i+j];
        if (!mirror.has(v)) {
          mirror.set(v, role.length + mirror.size);
          xyz.push(-mm[3*v], mm[3*v+1], mm[3*v+2]);
        }
        faces.push(mirror.get(v)!);
      }
    }
    mm = new Int16Array([...mm, ...xyz]);
    role = new Uint8Array([...role, ...new Uint8Array(mirror.size).fill(7)]);
    index = new Uint16Array([...index, ...faces]);
  }
  return { mm, role, index };
}

export function lensGeometry(profile:RoadLensProfile) {
  const geometry=new BufferGeometry();
  const { mm, role, index } = repairBakedPairs(profile, new Int16Array(bytes(profile.xyz).buffer),
    bytes(profile.role), new Uint16Array(bytes(profile.indices).buffer));
  geometry.setAttribute('position',new BufferAttribute(Float32Array.from(mm,n=>n/1000),3));
  if(profile.uv) geometry.setAttribute('uv',new BufferAttribute(new Uint16Array(bytes(profile.uv).buffer),2,true));
  geometry.setAttribute('lensRole',new BufferAttribute(role,1));
  geometry.setIndex(new BufferAttribute(index,1));
  return geometry;
}
