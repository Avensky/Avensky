// Report longitudinal grades on the saved NB-to-EB collider ribbon.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

const path = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
const prefix = 'south-bay-ramp-i5-sr54-1-';
export const revisions = {
  main: '7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd',
  pr638: '9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac',
};
function tracks(object) {
  const {columns,points} = object.terrain;
  assert.equal(columns,2);
  assert.equal(points.length % 2,0);
  const angle = object.yaw * Math.PI / 180;
  const rows = [];
  for (let i = 0; i < points.length; i += 2) {
    const edges = points.slice(i,i+2).map(point => {
      const [x,y,z] = point.map((v,k) => v*object.size[k]);
      return [object.position[0]+x*Math.cos(angle)+z*Math.sin(angle),
        object.position[1]+y,object.position[2]-x*Math.sin(angle)+z*Math.cos(angle)];
    });
    rows.push([edges[0],edges[0].map((x,k) => (x+edges[1][k])/2),edges[1]]);
  }
  return rows;
}
const plan = (a,b) => Math.hypot(b[0]-a[0],b[2]-a[2]);
export function profile(revision, fitRow) {
  const ref = revision+':'+path;
  const blob = execFileSync('git',['rev-parse',ref],{encoding:'utf8'}).trim();
  const layout = JSON.parse(execFileSync('git',['show',ref],{maxBuffer:64e6})).authored_layout;
  // The after-E-merge branch is a separate road in the directed graph.
  const pieces = layout.objects.filter(o => o.id.startsWith(prefix) &&
    /^\d+-\d+$/.test(o.id.slice(prefix.length))).sort((a,b) =>
    Number(a.id.slice(prefix.length).split('-')[0])-Number(b.id.slice(prefix.length).split('-')[0]));
  return {revision,blob,world:'binational_practice',...measurePieces(pieces,fitRow)};
}
export function measurePieces(pieces,fitRow) {
  assert.ok(pieces.length);
  let previousRow, previousGrade;
  const intervals = [], joints = [];
  for (const piece of pieces) {
    const rows = tracks(piece);
    if (fitRow && piece.id === fitRow.piece) fitSag(rows,fitRow.row);
    if (previousRow) joints.push({piece:piece.id,planGapM:rows[0].map((p,k)=>plan(previousRow[k],p)),
      heightGapM:rows[0].map((p,k)=>p[1]-previousRow[k][1])});
    for (let row=0;row<rows.length-1;row++) {
      const start=rows[row], end=rows[row+1];
      const runM=start.map((p,k)=>plan(p,end[k]));
      assert.ok(runM.every(d=>d>0));
      const gradePct=start.map((p,k)=>100*(end[k][1]-p[1])/runM[k]);
      intervals.push({piece:piece.id,row,centerStart:start[1],centerEnd:end[1],runM,gradePct,
        gradeChangePP:previousGrade && gradePct.map((v,k)=>v-previousGrade[k])});
      previousGrade=gradePct;
    }
    previousRow=rows.at(-1);
  }
  return {trackOrder:['edge0','center','edge1'],intervals,joints};
}
// A local parabolic sag tangent to the two original centerline intervals.
// Keep each lateral cross-section and bank, moving only its elevation.
function fitSag(rows,row) {
  const [a,b,c] = rows.slice(row-1,row+2);
  const approach = plan(a[1],b[1]), departure = plan(b[1],c[1]);
  const half = Math.min(approach,departure);
  const gradeIn = (b[1][1]-a[1][1])/approach;
  const gradeOut = (c[1][1]-b[1][1])/departure;
  const replacement = [];
  for (let i=0;i<=12;i++) {
    const s = half*(i/6-1);
    if ((i===0 && half===approach) || (i===12 && half===departure)) continue;
    const neighbor = s<0 ? a : c;
    const t = Math.abs(s)/(s<0 ? approach : departure);
    const y = b[1][1]+gradeIn*s+(gradeOut-gradeIn)*(s+half)**2/(4*half);
    const offset = y-(b[1][1]+(s<0 ? gradeIn : gradeOut)*s);
    replacement.push(b.map((point,k)=>point.map((v,axis)=>
      v+t*(neighbor[k][axis]-v)+(axis===1 ? offset : 0))));
  }
  rows.splice(row,1,...replacement);
}
export const studies = {
  main: {revision:revisions.main,piece:prefix+'0-154',row:5},
  pr638: {revision:revisions.pr638,piece:prefix+'0-56',row:22},
};
if (import.meta.main) {
  const result = {};
  for (const [label,study] of Object.entries(studies)) {
    result[label] = profile(study.revision);
    result[label+'FittedRows'] = profile(study.revision,study);
  }
  console.log(JSON.stringify(result,null,2));
}
