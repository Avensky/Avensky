// Optional independent physical serialization of the LP crossfall outcome.
// Do not connect this mesh to held ownership or the installed terrain.
import {readFileSync,writeFileSync} from 'node:fs';
import {terrainPatch,validateTerrain} from '../frontend/src/worldBuilder/document/terrainGrid.ts';
import {buildSweetwaterOwnership} from '../frontend/src/worldBuilder/generation/sweetwaterOwnership.mjs';
import {buildSweetwaterSurfaceIndex} from '../frontend/src/worldBuilder/generation/sweetwaterGuideSurface.mjs';
import {physicalRibbonRows,auditVerticalRoad,auditRoadJoint,verticalScreen} from '../frontend/src/worldBuilder/generation/sweetwaterVerticalSupport.mjs';
const input=JSON.parse(readFileSync(process.argv[2],'utf8')),trial=input.independentCrossfallTrial;
if(input.activation||trial.activation)throw Error('Must be an independent trial');
const candidate=buildSweetwaterOwnership(),by=new Map(candidate.roads.map(r=>[r.id,r]));
const original=by.get(input.road),rows=trial.physicalRows,originalRows=physicalRibbonRows(original.object);
const object=terrainPatch(input.road,input.road,rows,'#515961','terrain-grid','firm');object.terrain.traffic='one-way';
object.terrain.points=rows.flat().map(p=>p.map((v,i)=>(v-object.position[i])/object.size[i]));
validateTerrain(object.terrain);
const physical=physicalRibbonRows(object),pairs=physical.map((r,i)=>[r,originalRows[i]]);
const maxXZ=Math.max(...pairs.flatMap(([a,b])=>['left','right'].map(k=>Math.hypot(a[k][0]-b[k][0],a[k][2]-b[k][2]))));
const maxWidthChange=Math.max(...pairs.map(([a,b])=>Math.abs(a.width-b.width)));
const endpointDelta=Math.max(...[pairs[0],pairs.at(-1)].flatMap(([a,b])=>['left','right'].map(k=>Math.abs(a[k][1]-b[k][1]))));
if(physical.length!==originalRows.length||maxXZ>1e-8||maxWidthChange>1e-8||endpointDelta>1e-8)throw Error('Physical trial moved port or shoulder plan');
const p=auditVerticalRoad(object,buildSweetwaterSurfaceIndex([])),tracks=Object.fromEntries(Object.entries(p.trackExtrema).map(([k,v])=>[k,{grade:v.absFaceGrade,step:v.maxFaceStep,rate:v.maxFaceRate}]));
const joints=[auditRoadJoint(by.get('swr-nb-southern-six-lane-weave').object,object),
 auditRoadJoint(object,by.get('ramp-i5-sr54-1-after-e-merge-kept-0').object)];
if(Object.values(tracks).some(t=>t.grade>verticalScreen.maxGrade||t.step>verticalScreen.maxStep||t.rate>verticalScreen.maxRate)||joints.some(j=>j.flagged))throw Error('Independent trial physical rate or joint failed');
const report={activation:false,structurallyVerified:false,runtimeVerified:false,id:input.road,triangles:validateTerrain(object.terrain),
 rows:physical.length,maxXZ,maxWidthChange,endpointDelta,tracks,joints,
 missing:['bank-aware authoritative source and all level-row consumers','lateral wheel tracks and packed/raw overlap clearance','synchronized guardrails, foundation, terrain, signs and native replay']};
const out=process.argv[3];if(out)writeFileSync(out,JSON.stringify(report,null,2)+'\n');else console.log(JSON.stringify(report,null,2));
