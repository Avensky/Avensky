import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {simplify} from './compact-region.mjs';
import {compactPath,regionalProfile} from '../../frontend/src/worldBuilder/generation/strandBudget.mjs';
import {layoutShapeCount,parseLayoutText,layoutShapeLimit} from '../../frontend/src/worldBuilder/document/layoutDocument.ts';
const [world,region,review,out]=process.argv.slice(2);
const raw=fs.readFileSync(world),hash=createHash('sha256').update(raw).digest('hex');
const base=JSON.parse(raw).authored_layout,data=JSON.parse(fs.readFileSync(region)),report=JSON.parse(fs.readFileSync(review));
if(hash!==data.sha256[3]||hash!==report.sourceSHA256||hash!=='116bf267d0bf656308b7417a7aa057b91b2489e95db6fa8d9a75478fed5c600f')
 throw Error('Rebase the crossing review before modifying a different snapshot');
const path=compactPath(regionalProfile(data));
const curb=report.proposedCurb;
const old=base.objects.filter(o=>/^bay-strand-[0-4]$/.test(o.id));
if(old.length!==5||old.some(o=>o.locked)||!base.objects.some(o=>o.id===curb.id&&!o.locked))throw Error('Unexpected or locked Strand objects');
const kept=base.objects.filter(o=>!old.includes(o));
const adjusted=kept.map(o=>o.id===curb.id?curb:simplify(o,.035));
// The checkerboard is one paint piece with 40 non-solid boxes.
const cells=path.objects.filter(o=>o.name==='Tunnel edge').slice(1);
if(cells.length!==40)throw Error('Missing checkers');
const origin=cells[0].position;
const [a,b]=cells[0].terrain.points.map(p=>p.map((v,i)=>v*cells[0].size[i]));
const yaw=Math.atan2(a[2]-b[2],b[0]-a[0]),co=Math.cos(yaw),sn=Math.sin(yaw);
const parts=cells.map(o=>{
 const [x,,z]=o.position.map((v,i)=>v-origin[i]);
 return {shape:'box',position:[(co*x-sn*z)/10,0,(sn*x+co*z)/10],size:[.0405,.008,.04],solid:false};
});
const paint={id:'strand-budget-finish',name:'Quarter-mile finish',piece:'lane-paint',position:origin,
 size:[10,1,10],yaw:yaw*180/Math.PI,color:'#eff2e8',solid:false,parts,locked:false};
const route=[...path.objects.filter(o=>o.name!=='Horton · landing'&&!cells.includes(o)),paint];
const groups=[['silver-strand','Silver Strand'],['bay-link','Bay Link'],['horton-landing','Downtown · Horton landing']].map(([id,name])=>({id,name,kind:'district',parentId:null,objectIds:[]}));
for(const o of route)groups[/^(Silver Strand|Bicycle|Path buffer|Imperial Beach)/.test(o.name)?0:1].objectIds.push(o.id);
groups[2].objectIds.push(curb.id,data.link.feeder);
const combined={...base,groups,objects:[...adjusted,...route]};
const parsed=parseLayoutText(JSON.stringify(combined),base.map_id);
console.log({before:layoutShapeCount(base.objects),route:layoutShapeCount(path.objects),after:layoutShapeCount(parsed.objects),limit:layoutShapeLimit(parsed),objects:parsed.objects.length});
fs.writeFileSync(out,JSON.stringify(parsed),{flag:'wx'});
