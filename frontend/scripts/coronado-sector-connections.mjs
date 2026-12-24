// Offline Road/GPS handoff for the installed Coronado deck and village turn.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const deck = 'bay-bridge-1', village = 'bay-village-0';
const hash = value => createHash('sha256').update(value).digest('hex');
function xyz(point) {
  const result = [point?.x, point?.y, point?.z];
  assert.ok(result.every(Number.isFinite), 'missing XYZ geometry');
  return result;
}
const cell = ([x,,z]) => [Math.floor(x/512), Math.floor(z/512)];

export function resolveCoronado(nav, layout) {
  assert.equal(nav.map_id, 'binational_practice');
  assert.equal(layout.map_id, nav.map_id);
  const owner = id => {
    const objects = layout.objects.filter(o => o.id === id);
    assert.equal(objects.length, 1, 'ambiguous or absent authored owner: '+id);
    const o = objects[0];
    assert.ok(o.solid && o.terrain?.surface === 'firm', 'review support source: '+id);
    return {id, home:cell(o.position), recordSha256:hash(JSON.stringify(o))};
  };
  const apron = 'coronado-village-apron';
  const owners = [owner(deck),owner(village),owner(apron)];
  // This identity follows exact authored geometry through lane/junction array
  // reindexing. A geometry revision deliberately needs a new comparison.
  const laneKey = lane => [lane.mode,lane.road,xyz(lane.start),xyz(lane.end)];
  const records = [];
  function add(kind, indices, from, to, junction) {
    const lanes = indices.map(i => nav.lanes[i]);
    const key = [nav.map_id,kind,lanes.map(laneKey),junction];
    records.push({kind,id:hash(JSON.stringify(key)),indices,from,to,
      cells:[cell(from),cell(to)],owners:[...new Set(lanes.map(l => l.road)),
        ...(kind === 'village-exit' ? [apron] : [])]});
  }
  const crosses = (a,b) => (a.x<0)!==(b.x<0);
  for (const [i,lane] of nav.lanes.entries()) {
    if (lane.road !== deck || lane.mode !== 'road') continue;
    if (crosses(lane.start,lane.end)) add('boundary-lane',[i],xyz(lane.start),xyz(lane.end),null);
    for (const n of lane.next) {
      const next = nav.lanes[n];
      assert.ok(next, 'missing successor');
      if (next.mode !== 'road' || (next.road !== deck && next.road !== village)) continue;
      if (next.road === deck && !crosses(lane.end,next.start)) continue;
      assert.equal(lane.to,next.from,'disconnected junction');
      add(next.road === deck ? 'boundary-turn' : 'village-exit',[i,n],
        xyz(lane.end),xyz(next.start),xyz(nav.junctions[lane.to]));
    }
  }
  for (const kind of ['boundary-lane','boundary-turn','village-exit'])
    assert.equal(records.filter(r=>r.kind===kind).length,1,'review '+kind+' cardinality');
  return {owners,records:records.sort((a,b)=>a.kind.localeCompare(b.kind))};
}

export function atRevision(revision) {
  assert.match(revision,/^[0-9a-f]{40}$/);
  const read = path => execFileSync('git',['show',revision+':avenlab-server/src/assets/'+path],{maxBuffer:64*1024*1024});
  const nav = read('navigation/binational_practice.json'), map = read('blocks/binational_practice_colliders.json');
  return {revision,navSha256:hash(nav),mapSha256:hash(map),
    ...resolveCoronado(JSON.parse(nav),JSON.parse(map).authored_layout)};
}
if (import.meta.main) console.log(JSON.stringify(atRevision(process.argv[2]),null,2));
