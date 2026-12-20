// Read-only source review of saved authored collider payloads and the held
// composition. Do not mistake a saved branch payload for verified staging.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildSweetwaterOwnership} from '../frontend/src/worldBuilder/generation/sweetwaterOwnership.mjs';
import {buildSweetwaterSurfaceIndex} from '../frontend/src/worldBuilder/generation/sweetwaterGuideSurface.mjs';
import {sweetwaterGroundOwners,physicalRibbonRows,auditRoadJoint,auditVerticalRoad,auditRampPiers,fitVerticalTransition,verticalScreen} from '../frontend/src/worldBuilder/generation/sweetwaterVerticalSupport.mjs';
import {terrainPatch} from '../frontend/src/worldBuilder/document/terrainGrid.ts';
const fullIntervals=process.argv.includes('--full-intervals');
const arg=name=>{const i=process.argv.indexOf(name);return i===-1?undefined:process.argv[i+1];};
const load=path=>{const buffer=readFileSync(path);return {value:JSON.parse(buffer),sha256:createHash('sha256').update(buffer).digest('hex')};};
const root=new URL('../',import.meta.url);
const held={layout:load(new URL('avenlab-server/src/assets/blocks/binational_practice_colliders.json',root)),
 catalog:load(new URL('frontend/src/worldBuilder/roads/southBayRoadSections.json',root))};
const input=(name)=>{
 const a=arg('--'+name+'-layout'),b=arg('--'+name+'-catalog'),revision=arg('--'+name+'-revision');
 if(!a&&!b&&!revision)return null;
 if(!a||!b||!revision)throw Error('Specify complete '+name+' baseline including revision');
 return {layout:load(a),catalog:load(b),revision};
};
const total=(arr,key)=>arr.reduce((s,r)=>s+r[key],0);
function summary(reports){
 const length=total(reports,'total'),contactLength=total(reports,'contactLength');
 const measured={};for(const r of reports)for(const [k,v] of Object.entries(r.measuredLengths))measured[k]=(measured[k]??0)+v;
 return {pieces:reports.length,length,contactLength,contactShare:length?contactLength/length:null,measured,goal:.8,structurallyVerified:false};
}
const ramp=/^ramp-i5-sr54-1(?:-after-e-merge)?$/;
function baseline(input,name){
 const layout=input.layout.value.authored_layout??input.layout.value,sections=input.catalog.value.sections;
 if(layout.map_id!=='binational_practice')throw Error('Wrong world: '+layout.map_id);
 const groundObjects=sweetwaterGroundOwners(layout),ground=buildSweetwaterSurfaceIndex(groundObjects),byId=new Map(layout.objects.map(o=>[o.id,o]));
 const ids=Object.entries(sections).filter(([,s])=>ramp.test(s.roadId)),objects=ids.map(([id])=>byId.get(id));
 if(objects.some(o=>!o))throw Error('Missing ramp catalog object');
 const target=objects.map(o=>auditVerticalRoad(o,ground,{includeIntervals:true})),jointPairs=[];
 for(const [a,s] of ids)for(const [b,t] of ids)if(a!==b&&s.roadId===t.roadId&&Math.abs(s.endStation-t.startStation)<1e-6)
   jointPairs.push({from:a,to:b,...auditRoadJoint(byId.get(a),byId.get(b))});
 // The two logical pieces after the E merge have different widths; verify
 // their overlapping physical cross-section separately, not as an equal-width joint.
 const end=ids.find(([,s])=>s.roadId==='ramp-i5-sr54-1'&&s.last),after=ids.find(([,s])=>s.roadId==='ramp-i5-sr54-1-after-e-merge'&&s.first);
 if(end&&after)jointPairs.push({from:end[0],to:after[0],merge:true,...auditRoadJoint(byId.get(end[0]),byId.get(after[0]))});
 const interstate=Object.entries(sections).filter(([,s])=>s.kind==='freeway'&&/^i(?:5|805)-/.test(s.roadId)).map(([id,s])=>{
   const o=byId.get(id);if(!o)throw Error('Missing interstate catalog object '+id);
   return {...auditVerticalRoad(o,ground,{includeIntervals:fullIntervals}),roadId:s.roadId};
 });
 const exactBreak=target.flatMap(r=>r.profiles.center.changes.map(c=>({object:r.id,...c}))).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))[0];
 const breakObject=objects.find(o=>o.id===exactBreak.object),rows=physicalRibbonRows(breakObject),station=rows[exactBreak.row].station;
 const start=station-20,endStation=station+20;
 let trial;
 if(start>0&&endStation<rows.at(-1).station){
   const fit=fitVerticalTransition(rows,start,endStation);
   const trialObject=terrainPatch(breakObject.id+'-held-vertical-trial','Held vertical curve trial',fit.rows.map(r=>[r.left,r.right]),breakObject.color,'terrain-grid','firm');
   trialObject.terrain.traffic=breakObject.terrain.traffic;
   // Retain the exact planar chords/widths after the editor quantization.
   // Compare the serialized trial's actual ground gaps, not just its formula.
   const report=auditVerticalRoad(trialObject,ground,{includeIntervals:true});
   const windowRows=fit.rows.filter(r=>r.station>=start-1e-7&&r.station<=endStation+1e-7);
   const windowProfile=Object.fromEntries(Object.entries(report.profiles).map(([k,v])=>{const ix=fit.rows.findIndex(r=>r.station>=start-1e-7),last=ix+windowRows.length-1;
     const changes=v.changes.filter(c=>c.row>=ix&&c.row<=last);
     return [k,{maxStep:Math.max(0,...changes.map(c=>Math.abs(c.delta))),maxRate:Math.max(0,...changes.map(c=>Math.abs(c.rate))),flagged:changes.filter(c=>c.flag).length}];
   }));
   trial={...fit,rows:undefined,profiles:undefined,windowProfile,report};
 }
 return {name,revision:input.revision??null,mapId:layout.map_id,title:layout.title,objectCount:layout.objects.length,
   layoutSha256:input.layout.sha256,catalogSha256:input.catalog.sha256,groundOwners:groundObjects.length,
   ramp:target,rampSummary:summary(target),exactBreak,joints:jointPairs,piers:auditRampPiers(layout,objects,groundObjects),trial,
   interstate:{scope:'South Bay catalog I-5/I-805 freeway pieces only; not all world interstates, excludes ramps',all:summary(interstate),
     i5:summary(interstate.filter(r=>r.roadId.startsWith('i5-'))),i805:summary(interstate.filter(r=>r.roadId.startsWith('i805-'))),pieces:interstate}};
}
const candidate=buildSweetwaterOwnership(),saved=held.layout.value.authored_layout,
 legacyGround=sweetwaterGroundOwners(saved),ground=buildSweetwaterSurfaceIndex(legacyGround);
const directIds=new Set(['swr-i5-north-east-feeder','swr-e-street-east-feeder','swr-nb-southern-six-lane-weave','ramp-i5-sr54-1-after-e-merge-kept-0','ramp-i5-sr54-1-after-e-merge-kept-1','ramp-i5-sr54-1-after-e-merge-kept-2','ramp-i5-sr54-1-after-e-merge-common-entry']);
const reports=candidate.roads.map(r=>({...auditVerticalRoad(r.object,ground,{spans:r.spans,sourceStations:r.packed.map(v=>v[5]),includeIntervals:fullIntervals||directIds.has(r.id)}),roadId:r.roadId}));
const byCandidateId=new Map(candidate.roads.map(r=>[r.id,r]));
const joint=(a,b)=>({from:a,to:b,...auditRoadJoint(byCandidateId.get(a).object,byCandidateId.get(b).object)});
const candidateJoints=[
 joint('swr-nb-southern-six-lane-weave','swr-i5-north-east-feeder'),
 joint('swr-i5-north-east-feeder','ramp-i5-sr54-1-after-e-merge-kept-0'),
 joint('swr-e-street-east-feeder','ramp-i5-sr54-1-after-e-merge-kept-0'),
 joint('ramp-i5-sr54-1-after-e-merge-kept-0','ramp-i5-sr54-1-after-e-merge-kept-1'),
 joint('ramp-i5-sr54-1-after-e-merge-kept-1','ramp-i5-sr54-1-after-e-merge-kept-2'),
 joint('ramp-i5-sr54-1-after-e-merge-kept-2','ramp-i5-sr54-1-after-e-merge-common-entry')
];
const main=input('main'),shared=input('shared');
const receipt={activation:false,structurallyVerified:false,runtimeVerified:false,fullIntervals,screen:verticalScreen,
 baseline:baseline({...held,revision:arg('--held-revision')??null},'held saved payload, not replacement'),
 ...(main&&{main:baseline(main,'verified main file snapshot')}),...(shared&&{shared:baseline(shared,'#638 saved draft snapshot')}),
 candidate:{description:'Held replacement pavement against legacy held terrain only; no installed fill/pier/guardrail ownership changes',mapId:saved.map_id,
  summary:summary(reports),pieces:reports,joints:candidateJoints,missing:['actual synchronized terrain and foundation/bridge assembly','LOD transition contact','native driving','actual overhead, driver-height and below/side views']},
};
const output=arg('--out');
if(output)writeFileSync(output,JSON.stringify(receipt,null,2)+'\n');
else console.log(JSON.stringify(receipt,null,2));
