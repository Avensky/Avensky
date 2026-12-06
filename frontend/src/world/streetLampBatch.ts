import { createContext, useContext, useLayoutEffect, useMemo, type RefObject } from "react";
import type { InstancedMesh } from "three";
import type { FixtureFace } from "../worldBuilder/scene/fixtureLighting";

export type LampBatch = { mesh: InstancedMesh; faces: FixtureFace[]; hidden?: ReadonlySet<string> };
export const StreetLamps = createContext<{ batches: Set<LampBatch>; power: RefObject<number> } | null>(null);

export function useStreetLampBatch(mesh: RefObject<InstancedMesh | null>, faces: FixtureFace[], hidden?: ReadonlySet<string>) {
  const field = useContext(StreetLamps);
  const outside = useMemo(() => faces.filter(face => face.outdoor), [faces]);
  useLayoutEffect(() => {
    if (!field || !mesh.current || !outside.length) return;
    const batch = { mesh: mesh.current, faces: outside, hidden };
    field.batches.add(batch);
    return () => { field.batches.delete(batch); };
  }, [field, mesh, outside, hidden]);
  return field;
}
