// Longitudinal analytical plot from the exact serialized-surface audit.
// This is intentionally NOT a game render or visual acceptance screenshot.
import {readFileSync,writeFileSync} from 'node:fs';
const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error('Usage: node scripts/draw-sweetwater-vertical-profile.mjs receipt.json profile.svg');
const d=JSON.parse(readFileSync(input));
const escape=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const panels=[];
for(const [key,label] of [['main','Main saved payload'],['shared','#638 saved draft']]){
 const b=d[key];if(!b)continue;
 const r=b.ramp.find(r=>r.id===b.exactBreak.object),trial=b.trial?.report;
 panels.push({label,sub:`${b.revision?.slice(0,8)} · ${r.id} · row ${b.exactBreak.row} (zero-based)`,r,trial,origin:b.exactBreak.station,from:-40,to:40});
}
if(!panels.length){
 const b=d.baseline,r=b.ramp.find(r=>r.id===b.exactBreak.object);
 panels.push({label:'Held saved baseline (not replacement)',sub:`${r.id} · row ${b.exactBreak.row} (zero-based)`,r,trial:b.trial?.report,origin:b.exactBreak.station,from:-40,to:40});
}
const feeder=d.candidate.pieces.find(r=>r.id==='swr-i5-north-east-feeder');
panels.push({label:'Held NB → EB feeder (replacement plan, different XZ)',sub:'Arc-length vertical relief · terrain is still the old held payload',r:feeder,origin:0,from:0,to:feeder.total});
const W=1060,H=110+panels.length*310,parts=[`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#fff"/><style>text{font-family:system-ui,sans-serif;fill:#172535}.axis{stroke:#a1afbd;stroke-width:1}.grid{stroke:#dde4e9;stroke-dasharray:3 3}.deck{stroke:#185d9b;stroke-width:2.5;fill:none}.trial{stroke:#9c4a89;stroke-width:2;fill:none;stroke-dasharray:6 3}.ground{stroke:#856a42;stroke-width:2;fill:none}.grade{stroke:#185d9b;stroke-width:2.3;fill:none}.left{stroke:#438c9a;stroke-width:1.2;fill:none}.right{stroke:#ad7450;stroke-width:1.2;fill:none}</style>
<text x="30" y="35" font-size="23" font-weight="600">Sweetwater NB → EB · physical longitudinal profiles</text><text x="30" y="59" font-size="14">Analytical saved/candidate meshes only — not rendered game, native replay or structural acceptance</text>
<text x="30" y="83" font-size="13" fill="#185d9b">Blue: centre deck/grade</text><text x="250" y="83" font-size="13" fill="#856a42">Brown: legacy terrain (centre)</text><text x="510" y="83" font-size="13" fill="#9c4a89">Purple dashed: independent vertical trial</text><text x="820" y="83" font-size="13">Thin: both shoulder grades</text>`];
const add=s=>parts.push(s),path=(pts,cls)=>{if(pts.length>1)add(`<polyline class="${cls}" points="${pts.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join(' ')}"/>`);};
for(const [i,p] of panels.entries()){
 const top=105+i*310,x0=86,x1=1015,w=x1-x0,profileY=top+43,profileH=107,gradeY=top+177,gradeH=91;
 const x=s=>x0+(s-p.origin-p.from)/(p.to-p.from)*w;
 const yValues=[];
 for(const r of [p.r,p.trial].filter(Boolean))for(const q of r.rows)if(q.station-p.origin>=p.from-10&&q.station-p.origin<=p.to+10)yValues.push(q.center[1]);
 for(const v of p.r.intervals)if(v.station[1]-p.origin>=p.from&&v.station[0]-p.origin<=p.to)for(const y of v.tracks[1].ground??[])yValues.push(y);
 const min=Math.floor(Math.min(...yValues)-1),max=Math.ceil(Math.max(...yValues)+1),y=v=>profileY+profileH-(v-min)/(max-min)*profileH;
 const gradeMin=-.08,gradeMax=.10,gy=g=>gradeY+gradeH-(g-gradeMin)/(gradeMax-gradeMin)*gradeH;
 add(`<text x="30" y="${top+19}" font-size="17" font-weight="600">${escape(p.label)}</text><text x="30" y="${top+36}" font-size="11">${escape(p.sub)}</text>`);
 add(`<defs><clipPath id="profile${i}"><rect x="${x0}" y="${profileY}" width="${w}" height="${profileH}"/></clipPath><clipPath id="grade${i}"><rect x="${x0}" y="${gradeY}" width="${w}" height="${gradeH}"/></clipPath></defs>`);
 for(let j=0;j<=4;j++){const value=min+(max-min)*j/4;add(`<line class="grid" x1="${x0}" x2="${x1}" y1="${y(value)}" y2="${y(value)}"/><text x="${x0-8}" y="${y(value)+4}" font-size="11" text-anchor="end">${value.toFixed(1)} m</text>`);}
 for(const g of [-.08,0,.08])add(`<line class="grid" x1="${x0}" x2="${x1}" y1="${gy(g)}" y2="${gy(g)}"/><text x="${x0-8}" y="${gy(g)+4}" font-size="11" text-anchor="end">${Math.round(g*100)}%</text>`);
 for(let j=0;j<=4;j++){const v=p.from+(p.to-p.from)*j/4,px=x(v+p.origin);add(`<line class="grid" x1="${px}" x2="${px}" y1="${profileY}" y2="${gradeY+gradeH}"/><text x="${px}" y="${gradeY+gradeH+17}" text-anchor="middle" font-size="11">${Math.round(v)} m</text>`);}
 if(p.origin){const px=x(p.origin);add(`<line x1="${px}" x2="${px}" y1="${profileY}" y2="${gradeY+gradeH}" stroke="#b55243" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${px+5}" y="${gradeY-6}" font-size="11">original grade break</text>`);}
 add(`<g clip-path="url(#profile${i})">`);
 path(p.r.rows.map(q=>[x(q.station),y(q.center[1])]),'deck');
 if(p.trial)path(p.trial.rows.map(q=>[x(q.station),y(q.center[1])]),'trial');
 for(const r of p.r.intervals){const g=r.tracks[1].ground;if(g)path([[x(r.station[0]),y(g[0])],[x(r.station[1]),y(g[1])]],'ground');}
 add('</g>');
 add(`<g clip-path="url(#grade${i})">`);
 for(const [track,cls] of [['left','left'],['right','right'],['center','grade']]){
   const v=p.r.profiles[track].segments;
   // Track's horizontal station differs from centre; map using physical row indices.
   path(v.flatMap(q=>q.grade===null?[]:[[x(p.r.rows[q.from].station),gy(q.grade)],[x(p.r.rows[q.to].station),gy(q.grade)]]),cls);
 }
 if(p.trial)path(p.trial.profiles.center.segments.flatMap(q=>q.grade===null?[]:[[x(p.trial.rows[q.from].station),gy(q.grade)],[x(p.trial.rows[q.to].station),gy(q.grade)]]),'trial');
 add('</g>');
}
add('</svg>');writeFileSync(output,parts.join('\n')+'\n');
