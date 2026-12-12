// Static support on a pavement mesh reconstructed from contiguous cross-sections.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {terrainIndices,terrainPatch} from "../src/worldBuilder/document/terrainGrid.ts";
import {sculptOverlap} from "../src/worldBuilder/generation/mountain/pavementReview.ts";
import {reviewSculptTracks} from "../src/worldBuilder/generation/mountain/vehicleReview.ts";

const probes=[
  {id:"low-car",wheelbaseM:2.6,trackWidthM:1.6,clearanceM:.10},
  {id:"truck",wheelbaseM:6,trackWidthM:2,clearanceM:.30},
];
const vector=(v,n)=>Array.isArray(v) && v.length===n && v.every(Number.isFinite);
const named=v=>typeof v==="string" && v.trim().length>0;

// Check the projected faces after normalization using the collider's diagonal.
// Reversing an entire strip is valid. Reversing within one folds the pavement.
function validateFootprint(grid,stripIndex) {
  const indices=terrainIndices(grid);
  let winding=0;
  for (let i=0;i<indices.length;i+=3) {
    const [a,b,c]=indices.slice(i,i+3).map(index=>grid.points[index]);
    const area=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
    const sign=Math.sign(area);
    if (sign===0 || (winding!==0 && sign!==winding)) {
      const cell=Math.floor(i/6);
      const row=Math.floor(cell/(grid.columns-1)), column=cell%(grid.columns-1);
      throw Error(`Pavement strip ${stripIndex} row ${row} column ${column} face ${(i/3)%2} has a ${sign===0?"collapsed":"folded"} footprint`);
    }
    winding=sign;
  }
}

export function hillsideSupport(input,review) {
  const {segment,basis,source,datum,frame,surface,centerXZ,strips}=input;
  if (![segment,source,datum,frame].every(named) || !["survey","synthetic"].includes(basis) ||
      surface!=="pavement" || input.units!=="projected-game-metres")
    throw Error("Identify segment, evidence basis, pavement source, datum and projected game frame");
  if (!Array.isArray(centerXZ) || centerXZ.length<2 || !centerXZ.every(p=>vector(p,2)))
    throw Error("Supply the plan alignment in the pavement frame");
  if (!Number.isFinite(input.maxRowSpacingM) || input.maxRowSpacingM<=0)
    throw Error("Supply the maximum supported survey row spacing in projected metres");
  const {maxColumnSpacingM}=input;
  if ((basis==="survey" || maxColumnSpacingM!==undefined) &&
      (!Number.isFinite(maxColumnSpacingM) || maxColumnSpacingM<=0))
    throw Error("Supply the maximum supported survey column spacing in projected metres");
  const {observationEpoch,reuseReference}=input;
  if (basis==="survey" && !(named(observationEpoch) && named(reuseReference)))
    throw Error("Supply the pavement observation epoch and reuse reference for the survey");
  if (!Array.isArray(strips) || !strips.length) throw Error("Missing contiguous pavement survey strips");
  const tiles=[];
  for (const [index,rows] of strips.entries()) {
    const columns=rows?.[0]?.length;
    if (!Array.isArray(rows) || rows.length<2 || !Number.isInteger(columns) || columns<2 ||
        rows.length*columns>16384 || !rows.every(row=>Array.isArray(row) && row.length===columns &&
          row.every(p=>vector(p,3)))) throw Error("Incomplete pavement strip; split at missing coverage");
    for (let i=1;i<rows.length;i++) for (const [j,[x,,z]] of rows[i].entries()) {
      const [px,,pz]=rows[i-1][j];
      const spacing=Math.hypot(x-px,z-pz);
      if (spacing===0 || spacing>input.maxRowSpacingM)
        throw Error("Survey row spacing outside coverage; split at missing coverage");
    }
    // Every adjacent pair becomes a mesh edge. A missing column must not
    // fabricate wheel support across the unobserved width of the roadway.
    if (maxColumnSpacingM!==undefined) {
      for (const [rowIndex,row] of rows.entries()) {
        for (let j=1;j<columns;j++) {
          const [x,,z]=row[j], [previousX,,previousZ]=row[j-1];
          const spacing=Math.hypot(x-previousX,z-previousZ);
          if (spacing===0 || spacing>maxColumnSpacingM)
            throw Error(`Pavement strip ${index} row ${rowIndex} columns ${j-1}-${j} span ${spacing} m; expected (0, ${maxColumnSpacingM}] m`);
        }
      }
    }
    const proposed=terrainPatch("support-"+index,segment,rows,"#888888");
    validateFootprint(proposed.terrain,index);
    const overlap=sculptOverlap([proposed],{checkNeighborSpans:true});
    if (overlap && overlap.firstRow===overlap.secondRow)
      throw Error(`Pavement strip ${index} has overlapping faces within span ${overlap.firstRow}`);
    if (overlap) throw Error(`Pavement strip ${index} spans ${overlap.firstRow} and ${overlap.secondRow} overlap in plan`);
    for (let pavementColumn=0;pavementColumn<columns-1;pavementColumn++) tiles.push({proposed,pavementColumn});
  }
  // The profile supplies only the horizontal plan. The collision reader
  // obtains each signed wheel track's height from the actual mesh triangles.
  const profile={path:centerXZ.map(([x,z])=>[x,0,z]),banks:centerXZ.map(()=>0)};
  const result=reviewSculptTracks(profile,tiles,probes,.16,review,{transverseStations:true});
  return {segment,basis,source,datum,frame,
    ...(basis==="survey" && {observationEpoch,reuseReference}),
    units:input.units,maxRowSpacingM:input.maxRowSpacingM,maxColumnSpacingM:maxColumnSpacingM ?? null,probes,maxGrade:.16,...result};
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [file,network,clearance]=process.argv.slice(2);
  if (!file || !network || !clearance) throw Error("Supply pavement JSON, regionalRoadNetwork.ts and roadClearance.ts");
  const load=file=>import(pathToFileURL(resolve(file)).href);
  const [{pathProfile},{crestIntrusion}]=await Promise.all([load(network),load(clearance)]);
  const bytes=readFileSync(file);
  const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
  const result=hillsideSupport(JSON.parse(bytes),{pathProfile,crestIntrusion});
  console.log(JSON.stringify({inputSha256:digest(bytes),solverSha256:[network,clearance].map(f=>digest(readFileSync(f))),...result},null,2));
  if (!result.passes) process.exitCode=1;
}
