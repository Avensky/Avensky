import assert from "node:assert/strict";
import test from "node:test";
import {approachTransitions, portMovement} from "../scripts/ysidro-port-movement.mjs";

const object = {id:"port",terrain:{traffic:"two-way"}};
const section = {id:"test-port",from:"north",to:"south",points:[[0,0],[0,10]],
  alignment:"illustrative",laneBasis:"authoring preset"};
const project = (x,z) => ({x,z});
const map = {
  junctions:[{x:0,z:0.001},{x:0,z:5},{x:0,z:10}],
  lanes:[[0,1],[1,2],[2,1],[1,0]].map(([from,to])=>({road:"port",from,to})),
};

test("the same two-way surface yields distinct directed movements",()=>{
  const outbound = portMovement(map,[0,1],object,section,project);
  const inbound = portMovement(map,[2,3],object,section,project);
  assert.deepEqual(outbound.routeEndpoints,["north","south"]);
  assert.deepEqual(inbound.routeEndpoints,["south","north"]);
  assert.deepEqual(inbound.endpointErrorsM,[0,.001]);
  assert.equal(inbound.sourceAlignment,"illustrative");
});

test("a partial route, a broken chain and coincident source endpoints cannot establish direction",()=>{
  assert.throws(()=>portMovement(map,[0],object,section,project),/both authored/);
  assert.throws(()=>portMovement(map,[0,2],object,section,project),/discontinuous/);
  const coincident={...section,points:[[0,0],[0,0]]};
  assert.throws(()=>portMovement(map,[0,3],object,coincident,project),/both authored/);
});

test("inspect every receiving lane and distinguish a separate approach to just one lane",()=>{
  const lanes=[
    {road:"port",from:0,to:1,next:[1,2]},
    {road:"i5",from:1,to:2,next:[]}, {road:"i5",from:1,to:2,next:[]},
    {road:"i5",from:2,to:1,next:[]}, {road:"i5",from:1,to:3,next:[]},
    {road:"alternate",from:4,to:1,next:[2]},
  ];
  assert.deepEqual(approachTransitions({lanes},1),[
    {lane:1,incomingRoads:["port"]}, {lane:2,incomingRoads:["alternate","port"]},
  ]);
});
