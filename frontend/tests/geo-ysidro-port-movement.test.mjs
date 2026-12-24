import assert from "node:assert/strict";
import test from "node:test";
import {approachTransitions, portDetours, portMovement, sampleExitTrace} from "../scripts/ysidro-port-movement.mjs";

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

test("detour restrictions cover parallel lanes and retain the opposite port direction", () => {
  const lanes = [
    {road:"deck",from:0,to:1}, {road:"port",from:1,to:2}, {road:"destination",from:2,to:3},
    {road:"local",from:1,to:1}, {road:"port",from:1,to:2}, {road:"other crossing",from:1,to:2},
    {road:"port",from:2,to:1}, {road:"return",from:1,to:2},
  ];
  const baseline = [0,1,2];
  const alternatives = [baseline,[0,4,2],[0,3,4,2],[0,5,6,7,2]];
  const solve = (_map,_start,_end,allow) => alternatives.find(path =>
    path.slice(1).every((id,i) => allow(lanes[path[i]],lanes[id]))) ?? null;
  const probe = () => portDetours({lanes},{lane:0},{lane:2},baseline,"deck","port",solve);
  const report = probe();
  assert.equal(report.excludedPortLanes,2);
  assert.deepEqual(report.withoutDeckExit.lanes,[0,3,4,2]);
  assert.equal(report.withoutDeckExit.usesReversePort,true);
  assert.deepEqual(report.withoutReversePort.lanes,[0,5,6,7,2]);
  assert.equal(report.withoutReversePort.usesReversePort,false);
  alternatives.pop();
  assert.equal(probe().withoutReversePort,null);
});

test("a mesh gap and a parapet in plan are separate observations on a GPS chord", () => {
  const points = [0,.5,1].map(x => ({x,y:4,z:0}));
  const report = sampleExitTrace(points, x => x === .5 ? undefined : 3.75, x => x === .25 ? 6 : undefined);
  assert.equal(report.samples,5);
  assert.equal(report.parapetOverlaps,1);
  assert.equal(report.firstOverlap.x,.25);
  assert.equal(report.unsupported,1);
  assert.equal(report.firstUnsupported.x,.5);
  assert.equal(report.maxHeightErrorM,.25);
  assert.equal(sampleExitTrace(points,()=>undefined,()=>undefined).maxHeightErrorM,null);
});
