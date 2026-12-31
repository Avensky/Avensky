import assert from "node:assert/strict";
import test from "node:test";
import { readStreets } from "../src/worldBuilder/generation/geoStreets.ts";

// Synthetic fixtures near San Diego. Approximate metres here are only for
// making readable test inputs, not the importer's conversion constants.
const coord=([x,z])=>[-117.16+x/93800,32.72-z/110900];
const feature=(path,properties={})=>({type:"Feature",properties,
  geometry:{type:"LineString",coordinates:path.map(coord)}});
const json=(...features)=>JSON.stringify({type:"FeatureCollection",features});
const graph=paths=>readStreets(json(...paths.map(p=>feature(p))),1);
const street=feature([[-100,0],[100,0]],{name:" Broadway "});

test("skewed centerlines close four clockwise blocks and preserve street names and topology at game scale",()=>{
  const paths=[...[-100,0,100].map(x=>[[x-16,-100],[x+16,100]]),
    ...[-100,0,100].map(z=>[[-100+.16*z,z],[100+.16*z,z]])];
  const keys=["NAME","RoadName","street","STREET_NAME","FullName","name"];
  const source=json(...paths.map((p,i)=>feature(p,{[keys[i]]:"Avenue "+i})));
  const g=readStreets(source,1);
  assert.deepEqual(g.origin,[-117.16,32.72]);
  assert.equal(g.nodes.length,9);
  assert.equal(g.edges.length,12);
  assert.deepEqual([...new Set(g.edges.map(e=>e.name))],paths.map((_,i)=>"Avenue "+i));
  assert.equal(g.blocks.length,4);
  assert.ok(Math.abs(g.nodes[0][0]+116)<.5 && Math.abs(g.nodes[0][1]+100)<.5);
  for(const ring of g.blocks){
    assert.equal(ring.length,4);
    assert.equal(new Set(ring).size,4);
    const area=ring.reduce((sum,a,i)=>{
      const b=ring[(i+1)%ring.length];
      assert.ok(g.edges.some(e=>e.a===a && e.b===b || e.a===b && e.b===a));
      return sum+g.nodes[a][0]*g.nodes[b][1]-g.nodes[b][0]*g.nodes[a][1];
    },0)/2;
    assert.ok(Math.abs(area-10000)<80);
  }
  for(const scale of [.55,.75]){
    const small=readStreets(source,scale);
    assert.deepEqual(small.edges,g.edges);
    assert.deepEqual(small.blocks,g.blocks);
    assert.deepEqual(small.nodes,g.nodes.map(p=>p.map(v=>v*scale)));
  }
});

test("a diagonal splits a block, a dead end is excluded from its ring and duplicate streets collapse",()=>{
  const box=[[0,0],[100,0],[100,100],[0,100],[0,0]];
  const g=graph([box,[[0,0],[100,100]],[[100,100],[0,0]],[[50,.4],[50,26]]]);
  assert.equal(g.nodes.length,6);
  assert.equal(g.edges.length,7);
  assert.equal(g.blocks.length,2);
  assert.deepEqual(g.blocks.map(r=>r.length).sort(),[3,4]);
  assert.ok(!g.blocks.flat().includes(5));
  const pieces=graph([[[0,0],[100,0]],[[80,0],[20,0]],[[20,0],[80,0]]]);
  assert.equal(pieces.edges.length,3);
  assert.equal(pieces.blocks.length,0);
});

test("split and unsplit streets meet at T junctions and multiway intersections",()=>{
  const source=json(street,{type:"Feature",properties:{ROAD_NAME:"Market"},geometry:{type:"MultiLineString",
    coordinates:[[[0,-80],[0,-.2]],[[.2,0],[0,80]],[[50,60],[50,.4]]].map(p=>p.map(coord))}});
  const g=readStreets(source,1);
  assert.equal(g.edges.length,6);
  assert.equal(g.edges.filter(e=>e.name==="Broadway").length,3);
  assert.equal(g.nodes.length,7);
  assert.ok(g.nodes.some((_,i)=>g.edges.filter(e=>e.a===i||e.b===i).length===4));
  assert.equal(graph([[[0,0],[.1,0],[4,0],[21,.02],[90,0]]]).edges.length,1);
  assert.equal(graph([[[0,0],[25,20],[50,0]]]).edges.length,2);
});

test("invalid geography, separated networks and grade-separated crossings are rejected",()=>{
  for(const text of ["", "null", "[]",json(),json({type:"Feature",geometry:null}),
      json({type:"Feature",geometry:{type:"Polygon",coordinates:[]}}),
      json({...street,geometry:{type:"LineString",coordinates:[[0,1],["5",1]]}}),
      json({...street,geometry:{type:"LineString",coordinates:[[181,32],[181,33]]}}),
      json({...street,geometry:{type:"LineString",coordinates:[[1,2,0],[1,2,8]]}}),
      JSON.stringify({type:"FeatureCollection",crs:{properties:{name:"EPSG:3857"}},features:[street]})])
    assert.throws(()=>readStreets(text,1),/GeoJSON|WGS84|LineString/);
  for(const props of [{bridge:"yes"},{TUNNEL:true},{layer:-1},{is_bridge:1}]){
    assert.throws(()=>readStreets(json(street,feature([[0,-50],[0,50]],props)),.75),/surface streets/);
  }
  assert.equal(readStreets(json({...street,properties:{layer:0,tunnel:"no",bridge:false}}),1).edges.length,1);
  assert.throws(()=>graph([[[0,0],[0,25]],[[30,0],[30,25]]]),/connected/);
  assert.throws(()=>graph([[[0,0],[0,0]]]),/single point/);
  assert.throws(()=>graph([[[0,0],[10,0]]]),/12 m/);
  assert.throws(()=>graph([[[0,0],[1100,0]]]),/1 km/);
  for(const scale of [0,.4,1.1,NaN,Infinity])assert.throws(()=>readStreets(json(street),scale),/scale/);
});

test("file size is bounded in UTF-8 bytes, positions before simplification and street count after splitting",()=>{
  assert.throws(()=>readStreets(json({...street,properties:{name:"街".repeat(90000)}}),1),/256 KiB/);
  assert.equal(readStreets(json(...Array(256).fill(street)),1).edges.length,1);
  assert.throws(()=>readStreets(json(...Array(257).fill(street)),1),/512/);
  const axes=Array.from({length:8},(_,i)=>i*50);
  assert.throws(()=>graph([...axes.map(x=>[[x,0],[x,350]]),...axes.map(z=>[[0,z],[350,z]])]),/96/);
});
