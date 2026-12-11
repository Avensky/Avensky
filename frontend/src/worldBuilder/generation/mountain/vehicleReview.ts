import type { V3 } from "../../document/layoutDocument.ts";
import type { rankProfileCosts } from "./profileRanking.ts";
import { TrackGeometryError, wheelTracks } from "./tracks.ts";

type Probe = { id: string; wheelbaseM: number; trackWidthM: number; clearanceM: number };
type Review = {
  pathProfile: (path: readonly V3[]) => { maxGrade: number };
  crestIntrusion: (path: readonly V3[], wheelbaseM: number) =>
    { intrusionM: number; stationM: number } | null;
};

// The integration caller supplies the matching #542 revision's geometry
// checks. No copies of the GIS, graph or axle solver belong in A5.
export function reviewRankedTracks(result: ReturnType<typeof rankProfileCosts>,
    probes: readonly Probe[], maxGrade: number, review: Review) {
  if (!probes.length || new Set(probes.map(p=>p.id)).size!==probes.length ||
      probes.some(p=>!p.id.trim() || ![p.wheelbaseM,p.trackWidthM,p.clearanceM].every(v=>Number.isFinite(v) && v>0)))
    throw Error("Invalid vehicle probes");
  if (!Number.isFinite(maxGrade) || maxGrade<=0 || maxGrade>.16) throw Error("Invalid track grade limit");

  const profiles=result.ranked.map(({id,cost})=>{
    const vehicles=probes.map(probe=>{
      let tracks: ReturnType<typeof wheelTracks>;
      try {
        tracks=wheelTracks(cost.profile,probe.trackWidthM);
      } catch (e) {
        if (!(e instanceof TrackGeometryError)) throw e;
        return {id:probe.id,passes:false,geometry:e.message,tracks:[]};
      }
      const sides=tracks.map(({offsetM,path})=>{
        const grade=review.pathProfile(path).maxGrade;
        const crest=review.crestIntrusion(path,probe.wheelbaseM);
        if (!Number.isFinite(grade) || grade<0 || (crest!==null &&
            (![crest.intrusionM,crest.stationM].every(v=>Number.isFinite(v) && v>=0))))
          throw Error("Invalid track review evidence");
        const marginM=crest===null ? null : probe.clearanceM-crest.intrusionM;
        return {offsetM,grade,crest,marginM,passes:grade<=maxGrade+1e-9 && marginM!==null && marginM>0};
      });
      return {id:probe.id,passes:sides.every(t=>t.passes),tracks:sides};
    });
    return {id,passes:vehicles.every(v=>v.passes),vehicles};
  });
  return {selected:profiles.find(p=>p.passes)?.id ?? null,profiles,blocked:result.blocked};
}
