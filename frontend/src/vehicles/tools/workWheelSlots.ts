import type { Mesh, MeshStandardMaterial } from "three";

// Rim and tire share an atlas with body panels. Check the wheel name,
// material and both buffer counts before applying either surface.
export const workWheelName = /^Wheel[FB][LR]/i;
type Match = { material: string; vertices: number; indices: number; count: number };
export const atlasSlots: Record<string, Match[]> = {
  "stage-city-bus": [{material:"CityBus01",vertices:218,indices:666,count:2},{material:"CityBus01",vertices:215,indices:702,count:2}],
  "stage-garbage-truck": [{material:"GarbageTruck01",vertices:194,indices:546,count:4},{material:"GarbageTruck01",vertices:218,indices:624,count:2}],
  "stage-heavy-truck-01": [{material:"BigTruck0102",vertices:169,indices:528,count:6},{material:"BigTruck0101",vertices:186,indices:624,count:2},{material:"BigTruck0101",vertices:210,indices:600,count:2}],
  "stage-heavy-truck-02": [{material:"BigTruck02",vertices:203,indices:606,count:2},{material:"BigTruck02",vertices:242,indices:750,count:2}],
  "stage-heavy-truck-03": [{material:"BigTruck03",vertices:213,indices:666,count:4},{material:"BigTruck03",vertices:228,indices:714,count:2}],
  "stage-medium-truck": [{material:"MediumTruck01",vertices:190,indices:594,count:2},{material:"MediumTruck01",vertices:215,indices:702,count:2}],
  "stage-van": [{material:"Van01",vertices:159,indices:504,count:4}],
};

export function matchesWheel(mesh: Mesh, rule: Match) {
  return (mesh.material as MeshStandardMaterial).name === rule.material &&
    mesh.geometry.attributes.position?.count === rule.vertices && mesh.geometry.index?.count === rule.indices;
}
