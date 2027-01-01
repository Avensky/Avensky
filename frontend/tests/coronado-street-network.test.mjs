import assert from "node:assert/strict";
import test from "node:test";
import { buildCoronadoStreetNetwork, makeGradeGuides, streetGrid } from "../src/worldBuilder/roads/coronadoStreetNetwork.ts";
import { buildReviewedSections } from "../src/worldBuilder/roads/coronadoStreetSections.ts";
import { roadNavd88At } from "../src/worldBuilder/roads/coronadoStreetGrades.ts";

const network=buildCoronadoStreetNetwork();
const nodes=new Map(network.nodes.map(n=>[n.id,n]));
test("rounded alignments stay on the true network and tie measured ground at shared nodes",()=>{
  let tied=0;
  const ground=new Map();
  for(const road of network.roads) {
    assert.ok(road.samples.length>=2);
    let previous=-1;
    for(const p of road.samples) {
      assert.ok([p.x,p.z,p.s].every(Number.isFinite) && p.s>previous);
      assert.ok(p.navd88===null || Number.isFinite(p.navd88));
      previous=p.s;
    }
    for(const [id,p] of [[road.from,road.samples[0]],[road.to,road.samples.at(-1)]]) {
      const node=nodes.get(id);
      assert.ok(node.roads.includes(road.tlid));
      assert.ok(Math.hypot(p.x-node.point[0],p.z-node.point[1])<.025);
      if(p.navd88===null)continue;
      if(ground.has(id)) {
        assert.ok(Math.abs(ground.get(id)-p.navd88)<.011,`ground seam at node ${id}`);
        tied++;
      }
      ground.set(id,p.navd88);
    }
  }
  assert.ok(tied>500);
});
test("native height export preserves individual measured spans and holds",()=>{
  assert.throws(()=>makeGradeGuides(network.roads,NaN));
  const guides=makeGradeGuides(network.roads,2), alternate=makeGradeGuides(network.roads,3);
  assert.ok(guides.length>500);
  for(const [i,part] of guides.entries()){
    assert.ok(part.guide.length>=2);
    assert.ok(roadNavd88At(part.tlid,(part.start+part.end)/2)!==undefined);
    assert.equal(part.guide.length,alternate[i].guide.length);
    for(let j=0;j<part.guide.length;j++)assert.ok(Math.abs(part.guide[j][1]-alternate[i].guide[j][1]-1)<1e-8);
  }
});
test("the ordinary editor pavement and collision generator consumes a reviewed ground span",()=>{
  const sample=network.roads.find(r=>r.gradeSpans.length===1 && r.lengthM>25 && r.lengthM<160 &&
    streetGrid.roads.find(s=>s.tlid===r.tlid).points.length===2);
  assert.ok(sample);
  const authoringFixture={tlid:sample.tlid,profile:"localStreet",direction:1,source:"unit test section fixture"};
  for(const direction of [1,-1]){
    const {objects,lanes,receipts}=buildReviewedSections([sample],[{...authoringFixture,direction}],2);
    assert.ok(objects.some(o=>o.terrain?.traffic==="one-way"));
    assert.equal(lanes.length,2);
    assert.deepEqual(receipts[0].spans,sample.gradeSpans);
  }
  assert.throws(()=>buildReviewedSections([sample],[{...authoringFixture,source:""}],2));
  assert.throws(()=>buildReviewedSections([sample],[authoringFixture,authoringFixture],2));
});
test("only corroborated Third and Fourth Street sections automatically generate directed pavement",()=>{
  const sections=network.sectionCandidates;
  assert.equal(sections.length,24);
  const rows=new Map(network.roads.map(r=>[r.tlid,r]));
  for(const s of sections) {
    const r=rows.get(s.tlid), dx=r.samples.at(-1).x-r.samples[0].x;
    assert.ok((r.name==="3rd St" && dx*s.direction<0) || (r.name==="4th St" && dx*s.direction>0));
    assert.equal(r.access,"dedicated-inventory");
  }
  const baked=buildReviewedSections(network.roads,sections,2);
  assert.equal(baked.lanes.length,72);
  assert.ok(baked.objects.every(o=>o.id && o.terrain));
  let joins=0;
  for(const a of sections)for(const b of sections){
    if(a===b)continue;
    const ra=rows.get(a.tlid), rb=rows.get(b.tlid);
    if(ra.name!==rb.name || (a.direction>0?ra.to:ra.from)!==(b.direction>0?rb.from:rb.to))continue;
    const laneFor=(section,i)=>baked.lanes.find(l=>l.id===`survey-${section.tlid}-0-0-lane-${i}`);
    for(let i=0;i<3;i++){
      const end=laneFor(a,i).points.at(-1),start=laneFor(b,i).points[0];
      assert.ok(Math.hypot(...end.map((v,j)=>v-start[j]))<.001);
      joins++;
    }
  }
  assert.ok(joins>=50);
});
