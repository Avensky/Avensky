import type { LayoutObject, V3 } from "../../document/layoutDocument.ts";
import { distance } from "../linkCurves.ts";
import { terrainPointReview } from "./pavementReview.ts";

/** Build one index over the selected proposal's normalized collision tiles.
 * Heights come exclusively from the mesh. The ideal track supplies plan coordinates. */
export function collisionTrackReader(tiles: readonly {proposed: LayoutObject; pavementColumn: number}[]) {
  // Slice the physical grid in its existing local frame. This preserves
  // its triangle diagonal and excludes adjacent shoulder cells.
  const pavement = tiles.map(({proposed,pavementColumn}) => {
    const grid = proposed.terrain;
    if (!grid || !Number.isInteger(pavementColumn) || pavementColumn < 0 || pavementColumn >= grid.columns-1)
      throw Error("Invalid sculpt pavement column");
    const points = grid.points.filter((_,i) => i%grid.columns===pavementColumn || i%grid.columns===pavementColumn+1);
    return {...proposed, terrain:{...grid,columns:2,points}};
  });
  const surface = terrainPointReview(pavement);
  function originalFace({sourceIndex,triangle}:{sourceIndex:number; triangle:number}) {
    const {proposed,pavementColumn}=tiles[sourceIndex];
    const row=Math.floor(triangle/2);
    const faceIndex=2*(row*(proposed.terrain!.columns-1)+pavementColumn)+triangle%2;
    return {tileIndex:sourceIndex,tileId:proposed.id,row,pavementColumn,faceIndex};
  }
  function coverageIssue(span: ReturnType<typeof surface.reviewSpan>, segment: number, segmentStartM: number) {
    if (span.conflictAt) return {issue:"conflicting-surfaces",segment,witness:span.conflictAt} as const;
    if (span.unknownM>1e-9) return {issue:"coverage-gap",segment,segmentStartM,gaps:span.gaps} as const;
  }
  const sectionCoverageIssue=(a:V3,b:V3)=>coverageIssue(surface.reviewSpan(a,b),0,0);
  const read = (track: readonly V3[]) => {
    const path: V3[] = [];
    let segmentStartM=0;
    for (let i = 1; i < track.length; i++) {
      const a = track[i - 1], b = track[i];
      const span = surface.reviewSpan(a, b);
      const issue=coverageIssue(span,i-1,segmentStartM);
      if (issue) return issue;
      const length = distance(a,b);
      const stations = [0, ...span.stations!, 1].sort((u,v)=>u-v);
      let previous = -Infinity;
      for (const t of stations) {
        if ((t-previous)*length <= 1e-9 || (t!==1 && (1-t)*length <= 1e-9)) continue;
        previous = t;
        if (i>1 && t===0) continue;
        const x = a[0]+t*(b[0]-a[0]), z = a[2]+t*(b[2]-a[2]);
        const {upper,conflictAt} = surface(x,z);
        if (conflictAt) return { issue: "conflicting-surfaces", segment:i-1, witness:conflictAt } as const;
        if (!upper) return { issue: "missing-surface", segment:i-1, x,z } as const;
        const p: V3 = [x,upper.y,z];
        // #542 requires millimetre-long axle solver intervals. Preserve a
        // shorter distinct crease as unresolved evidence instead of smoothing it.
        if (path.length) {
          const lengthM=distance(path[path.length-1],p);
          if (lengthM<.001) {
            const toM=segmentStartM+t*length;
            const midpoint=t-lengthM/(2*length);
            const faces=surface.supportAtFraction(a,b,midpoint).map(originalFace);
            return {issue:"short-interval",segment:i-1,fromM:toM-lengthM,toM,lengthM,x,z,faces} as const;
          }
        }
        path.push(p);
      }
      segmentStartM+=length;
    }
    return {path} as const;
  };
  const supportHeight=(x:number,z:number)=>{
    const {upper,conflictAt}=surface(x,z);
    return conflictAt ? undefined : upper?.y;
  };
  const wheelSupport=(x:number,z:number)=>{
    const {upper,upperSourceIndex,conflictAt}=surface(x,z);
    if (upper && !conflictAt)
      return {y:upper.y,face:originalFace({sourceIndex:upperSourceIndex,triangle:upper.triangle})};
  };
  return Object.assign(read,{supportHeight,wheelSupport,axleMeshStations:surface.axleMeshStations,sectionCoverageIssue,
    axleClearanceExtrema:surface.axleClearanceExtrema,nearbyVertices:surface.nearbyVertices});
}
