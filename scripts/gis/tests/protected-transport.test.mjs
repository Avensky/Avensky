import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_FRAME,project,digest,normalizeGeoJSON,patternDigest,buildBackbone,compareBackbones,
  validateDerivedAlignment,frontageAnchor,reservationConflicts} from '../protected-transport.mjs';

const source={id:'fixture-roads',url:'https://example.invalid/fictional-test-roads',sha256:'a'.repeat(64),
  retrieved_on:'2026-12-12',crs:'EPSG:4326',coordinate_order:'longitude,latitude'};
const a=[-117.20000000012,32.8],b=[-117.199,32.8],c=[-117.198,32.8];
const edge=(id,coordinates,from,to,props={})=>({type:'Feature',properties:{roadsegid:id,rd20name:'Test Street',
  segclass:4,segstat:'C',oneway:'F',fnode:from,tnode:to,f_level:0,t_level:0,...props},geometry:{type:'LineString',coordinates}});
function fixture() {
  const network=normalizeGeoJSON({type:'FeatureCollection',features:[edge('a',[a,b],1,2),edge('b',[b,c],2,3)]},source);
  const pattern={id:'test:pattern:out',agency:'test',route_id:'test:10',route_type:'3',mode:'bus',direction_id:'0',
    shape_id:'test:s',source_feed_sha256:'b'.repeat(64),trip_ids:['test:t'],service_ids:['test:s'],stop_ids:['test:1','test:2'],coordinates:[a,b,c]};
  const transit={schema_version:1,kind:'transit-intake',feeds:[{agency:'test',source_feed_sha256:'b'.repeat(64)}],
    service_window:{start:'2026-12-07',end:'2026-12-13',inclusive:true},patterns:[pattern],
    stops:[{id:'test:1',name:'One',coordinates:a,parent_station:null},{id:'test:2',name:'Two',coordinates:c,parent_station:null}],gaps:[]};
  const match={pattern_id:pattern.id,pattern_sha256:patternDigest(pattern),status:'reviewed',
    evidence:{reference:'synthetic-test-fixture-only',reviewed_on:'2026-12-12',geometry_verified:true,topology_verified:true},
    traversals:network.edges.map(e=>({edge_id:e.id,edge_sha256:digest(e),direction:'forward'}))};
  return {networks:[network],transit,matches:[match]};
}
function derived(backbone) {return backbone.edges.map(edge=>({edge_id:edge.id,source_geometry_sha256:edge.geometry_sha256,
  projected_xz:structuredClone(edge.projected_xz),topology:{from_node:edge.from_node,to_node:edge.to_node,
    from_level:edge.from_level,to_level:edge.to_level,direction:edge.direction}}));}
function resign(contract){delete contract.contract_sha256;contract.contract_sha256=digest(contract);return contract;}

test('all reviewed bus streets become fixed, with original precision and the same regional frame',()=>{
  const result=buildBackbone(fixture());
  assert.equal(result.edges.length,2);assert.ok(result.edges.every(e=>e.protected && e.main_street));
  assert.equal(result.edges[0].coordinates[0][0],a[0]);
  assert.deepEqual(result.edges[0].projected_xz[0],project(a,DEFAULT_FRAME));
  assert.equal(result.coverage.reviewed_bus_patterns,1);
  assert.equal(result.coverage.production_coverage_verified,false);assert.equal(result.runtime_ready,false);
});
test('new road order and unrelated generation seeds leave protected geometry deterministic',()=>{
  const inputs=fixture(), first=buildBackbone(inputs);
  inputs.networks[0].edges.reverse();
  assert.deepEqual(first.edges,buildBackbone(inputs).edges);
  for(const seed of [0,41,4294967295]) {
    const proposal=derived(first);proposal.push({edge_id:`minor-road-${seed}`,projected_xz:[[seed,0],[seed+1,1]]});
    assert.equal(validateDerivedAlignment(first,proposal).ok,true);
  }
});
test('missing a variant is an explicit gap, with no automatic nearest-road approval',()=>{
  const inputs=fixture(), second=structuredClone(inputs.transit.patterns[0]);
  second.id='test:pattern:branch';second.direction_id='1';inputs.transit.patterns.push(second);
  const result=buildBackbone(inputs);
  assert.equal(result.coverage.bus_patterns,2);assert.equal(result.coverage.reviewed_bus_patterns,1);
  assert.ok(result.gaps.some(g=>g.pattern_id===second.id && g.reasons.includes('match_not_reviewed')));
});
test('unbuilt recorded roads cannot be promoted by a route review',()=>{
  const inputs=fixture();inputs.networks[0].edges[0].constructed=false;inputs.networks[0].edges[0].physical_status='A';
  inputs.matches[0].traversals[0].edge_sha256=digest(inputs.networks[0].edges[0]);
  const result=buildBackbone(inputs);assert.equal(result.coverage.reviewed_bus_patterns,0);
  assert.ok(result.gaps.some(g=>g.reasons?.includes('not_a_verified_constructed_road')));
});
test('same crossing node at another level is not an intersection',()=>{
  const inputs=fixture();inputs.networks[0].edges[1].from_level=1;
  inputs.matches[0].traversals[1].edge_sha256=digest(inputs.networks[0].edges[1]);
  const result=buildBackbone(inputs);assert.equal(result.coverage.reviewed_bus_patterns,0);
  assert.ok(result.gaps.some(g=>g.reasons?.includes('disconnected_or_wrong_level')));
});
test('unknown grade separation and wrong-way travel remain unresolved',()=>{
  for(const mutate of [input=>{input.networks[0].edges[0].from_level=null;input.matches[0].traversals[0].edge_sha256=digest(input.networks[0].edges[0]);},
    input=>{input.matches[0].traversals[0].direction='reverse';}]) {
    const input=fixture();mutate(input);assert.equal(buildBackbone(input).coverage.reviewed_bus_patterns,0);
  }
});
test('source refresh invalidates prior shape and road reviews',()=>{
  const input=fixture();input.transit.patterns[0].source_feed_sha256='c'.repeat(64);
  input.transit.feeds[0].source_feed_sha256='c'.repeat(64);
  assert.ok(buildBackbone(input).gaps.some(g=>g.reasons?.includes('stale_pattern_review')));
  const roads=fixture();roads.networks[0].edges[0].name='Updated name';
  assert.ok(buildBackbone(roads).gaps.some(g=>g.reasons?.includes('stale_road_review')));
});
test('route geometry far from an approved path is rejected even with a review label',()=>{
  const input=fixture();input.transit.patterns[0].coordinates=input.transit.patterns[0].coordinates.map(([x,z])=>[x,z+.002]);
  input.matches[0].pattern_sha256=patternDigest(input.transit.patterns[0]);
  assert.ok(buildBackbone(input).gaps.some(g=>g.reasons?.includes('shape_leaves_reviewed_corridor')));
});
test('fixed roads cannot be deleted, shifted, simplified or reconnected in derived output',()=>{
  const backbone=buildBackbone(fixture());
  assert.equal(validateDerivedAlignment(backbone,derived(backbone)).ok,true);
  const missing=derived(backbone);missing.pop();assert.equal(validateDerivedAlignment(backbone,missing).ok,false);
  const moved=derived(backbone);moved[0].projected_xz[0][0]+=.01;assert.equal(validateDerivedAlignment(backbone,moved).ok,false);
  const topology=derived(backbone);topology[0].topology.to_level=2;assert.equal(validateDerivedAlignment(backbone,topology).ok,false);
});
test('trusted baseline rejects moved stops and removed streets across data refreshes',()=>{
  const first=buildBackbone(fixture()), candidate=structuredClone(first);
  candidate.edges.pop();candidate.stops[0].coordinates[0]+=.001;resign(candidate);
  const result=compareBackbones(first,candidate);assert.equal(result.ok,false);
  assert.ok(result.violations.some(v=>v.code==='protected_edge_removed'));
  assert.ok(result.violations.some(v=>v.code==='stop_changed'));
  const forged=structuredClone(first);forged.edges[0].coordinates[0][0]+=.001;
  assert.throws(()=>compareBackbones(first,forged),/digest/);
});
test('frontage stays attached to a fixed edge, and buildings cannot occupy its reservation',()=>{
  const first=buildBackbone(fixture()), id=first.edges[0].id;
  const anchor=frontageAnchor(first,id,2,'left',3), again=frontageAnchor(first,id,2,'left',3);
  assert.deepEqual(anchor,again);assert.ok(anchor.coordinates_xz[1]<first.edges[0].projected_xz[0][1]);
  assert.equal(reservationConflicts(first,[{id:'intrusion',center_xz:first.edges[0].projected_xz[0],radius_world_m:2}]).length,1);
  assert.equal(reservationConflicts(first,[{id:'set-back',center_xz:anchor.coordinates_xz,radius_world_m:2}]).length,0);
  assert.throws(()=>frontageAnchor(first,id,10000,'left',3),/exceeds/);
});
test('multipart source lines are preserved separately with unresolved topology',()=>{
  const feature=edge('multi',[a,b],1,2);feature.geometry={type:'MultiLineString',coordinates:[[a,b],[b,c]]};
  const result=normalizeGeoJSON({type:'FeatureCollection',features:[feature]},source);
  assert.equal(result.edges.length,2);assert.ok(result.edges.every(e=>e.from_node===null));
  assert.equal(result.gaps.filter(g=>g.code==='multipart_topology_unresolved').length,2);
});
test('native feet, duplicate IDs and missing identities cannot silently enter WGS84 inventory',()=>{
  const f={type:'FeatureCollection',features:[edge('same',[a,b],1,2),edge('same',[b,c],2,3)]};
  assert.throws(()=>normalizeGeoJSON(f,source),/Duplicate/);
  assert.throws(()=>normalizeGeoJSON(f,{...source,crs:'EPSG:2230'}),/Reproject/);
  const noId=edge(undefined,[a,b],1,2);assert.throws(()=>normalizeGeoJSON({type:'FeatureCollection',features:[noId]},source),/stable source ID/);
});
test('physical rail is retained without asserting passenger operation or invented elevations',()=>{
  const network=normalizeGeoJSON({type:'FeatureCollection',features:[edge('rail',[a,b],1,2)]},source,{mode:'rail'});
  const input=fixture();input.networks=[network];input.transit.patterns=[];input.matches=[];
  const result=buildBackbone(input);assert.equal(result.edges[0].mode,'rail');assert.equal(result.edges[0].vertical_profile,null);
  assert.equal(result.edges[0].main_street,false);assert.equal(result.runtime_ready,false);
});
test('a state highway is fixed even without scheduled bus service',()=>{
  const input=fixture();input.networks=[normalizeGeoJSON({type:'FeatureCollection',features:[edge('sr52',[a,b],1,2,{segclass:2})]},source)];
  input.transit.patterns=[];input.matches=[];
  const result=buildBackbone(input);assert.equal(result.edges.length,1);assert.equal(result.edges[0].kind,'highway');
});
test('a bidirectional road still requires the correct bus traversal direction',()=>{
  const input=fixture();input.networks[0].edges.forEach(e=>{e.direction='B';});
  input.matches[0].traversals=input.networks[0].edges.toReversed().map(e=>({edge_id:e.id,edge_sha256:digest(e),direction:'reverse'}));
  const result=buildBackbone(input);assert.equal(result.coverage.reviewed_bus_patterns,0);
  assert.ok(result.gaps.some(g=>g.reasons?.includes('shape_traversal_order_or_direction_mismatch')));
});
test('a connected extra detour cannot be approved by a proximity-only route test',()=>{
  const input=fixture(), extra=normalizeGeoJSON({type:'FeatureCollection',features:[edge('extra',[c,[-117.198,32.81]],3,4)]},source).edges[0];
  input.networks[0].edges.push(extra);input.matches[0].traversals.push({edge_id:extra.id,edge_sha256:digest(extra),direction:'forward'});
  const result=buildBackbone(input);assert.equal(result.coverage.reviewed_bus_patterns,0);
  assert.ok(result.gaps.some(g=>g.reasons?.includes('unused_or_untraveled_edge')));
});
test('stale feed membership and missing topology fields cannot bypass normalized input validation',()=>{
  const stale=fixture();stale.transit.feeds[0].source_feed_sha256='d'.repeat(64);
  assert.throws(()=>buildBackbone(stale),/supplied feed snapshot/);
  const incomplete=fixture();delete incomplete.networks[0].edges[0].from_level;
  incomplete.matches[0].traversals[0].edge_sha256=digest(incomplete.networks[0].edges[0]);
  assert.throws(()=>buildBackbone(incomplete),/Missing normalized topology/);
});
