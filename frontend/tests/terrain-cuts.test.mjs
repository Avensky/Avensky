import test from "node:test";
import assert from "node:assert/strict";
import { Ray, Vector3 } from "three";
import { emptyLayout, layoutJSON, parseLayoutText } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainIndices, terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox, excavateRoute, presetPath } from "../src/worldBuilder/generation/excavation.ts";
import { alpineCircuit } from "../src/worldBuilder/generation/alpineCircuit.ts";
import { mountainPass } from "../src/worldBuilder/generation/mountainPass.ts";
import { scenicPath, carveScenicRoad } from "../src/worldBuilder/generation/scenicRoad.ts";

const base = (...objects) => ({ ...emptyLayout("test"), ground:false, repeat:false, objects });
const options = (points,kind="road") => ({ kind,points,width:9,shoulder:1.5,height:7,depth:4,resolution:2,rails:false,waterfall:false });
const patch = (id,xs,zs,y=12) => terrainPatch(id,"Hill",zs.map(z=>xs.map(x=>[x,y,z])),"#649051");
const prop = (id,x,y,z,piece="scenic-pine") => colliderBox(id,piece,[x,y,z],[2,6,2],"#33532a",0,false);
const find = (doc,id) => doc.objects.find(o=>o.id===id);

// Independently sample the exported triangles, including non-uniform scale,
// yaw and the diagonal used by the renderer and the collision mesh.
function surface(o) {
  const vertices = o.terrain.points.map(p=>new Vector3(...p).multiply(new Vector3(...o.size))
    .applyAxisAngle(new Vector3(0,1,0),o.yaw*Math.PI/180).add(new Vector3(...o.position)));
  const indices = terrainIndices(o.terrain), hit = new Vector3();
  return (x,z) => {
    const ray = new Ray(new Vector3(x,1000,z),new Vector3(0,-1,0));
    for (let i=0;i<indices.length;i+=3)
      if (ray.intersectTriangle(vertices[indices[i]],vertices[indices[i+1]],vertices[indices[i+2]],false,hit))
        return hit.y;
    throw Error("Sample outside grid");
  };
}

test("a graded scenic S clears rotated hillside triangles across the road and both shoulders", () => {
  const axis = Array.from({length:19},(_,i)=>12*(i-9));
  const hill = patch("hill",axis,axis,23);
  hill.position[2] = 30;
  hill.yaw = 25;
  hill.size[0] *= 1.2;
  const remote = patch("remote",[300,312],[-20,20]);
  const visual = {...patch("backdrop",[-20,20],[-20,20]),solid:false};
  const doc = base(hill,remote,visual), before = structuredClone(doc);
  const points = scenicPath("hillside",120,45,[-20,1,-25],0,8);
  const result = carveScenicRoad(doc,options(points));
  assert.deepEqual(doc,before);
  assert.equal(result.changed,1);
  assert.equal(result.shapes,2*18*18+2+points.length-1);
  assert.deepEqual(find(result.doc,"remote"),remote);
  assert.deepEqual(find(result.doc,"backdrop"),visual);
  const saved = parseLayoutText(layoutJSON(result.doc)), cut = find(saved,"hill");
  assert.deepEqual(saved,result.doc);
  assert.equal(cut.yaw,hill.yaw);
  assert.deepEqual(cut.terrain.points.map(([x,,z])=>[x,z]),hill.terrain.points.map(([x,,z])=>[x,z]));
  const height = surface(cut);
  for (let i=1;i<points.length;i++) {
    const [x,y,z] = points[i-1], [dx,dy,dz] = points[i].map((v,j)=>v-points[i-1][j]);
    const length = Math.hypot(dx,dz);
    for (const t of [0,.5,1]) for (const d of [-6,-4.5,0,4.5,6]) {
      const h = height(x+t*dx+d*dz/length,z+t*dz-d*dx/length);
      assert(h<y+t*dy-.04, "no protruding triangle at "+[i,t,d]);
    }
  }
});

test("adjacent grids stay welded and nearby scenery follows the shoulder without touching other levels", () => {
  const west = patch("west",[-24,-12,0],[-20,0,20]), east = patch("east",[0,12,24],[-20,0,20]);
  const near = prop("stone",3,11,0,"scenic-rock"), lane = prop("tree",-9,11.72,0);
  const high = prop("upper",-9,45,0), far = prop("far",23,11.72,0);
  const doc = base(west,east,near,lane,far,high);
  doc.groups = [{id:"plants",name:"Scenery",kind:"district",parentId:null,objectIds:["tree","stone","far","upper"]}];
  const opts = options([[-9,0,-5],[-9,0,5]]);
  const {doc:out,changed,clearedScenery} = excavateRoute(doc,opts);
  assert.equal(changed,2);
  assert.equal(clearedScenery,1);
  assert.deepEqual(out.groups[0].objectIds,["stone","far","upper"]);
  assert.equal(find(out,"tree"),undefined);
  assert.deepEqual(find(out,"far"),far);
  assert.deepEqual(find(out,"upper"),high);
  const a = surface(find(out,"west")), b = surface(find(out,"east"));
  for (const z of [-15,0,13]) assert(Math.abs(a(0,z)-b(0,z))<.0001);
  assert(b(0,0)<0);
  assert.equal(b(24,0),12);
  assert(Math.abs(find(out,"stone").position[1]-(b(3,0)-1))<.0001);
  east.locked = true;
  assert.throws(()=>excavateRoute(doc,opts),/locked terrain/);
});

test("deep tunnels retain cover and surface crossings fail without punching through locked terrain or lining", () => {
  const pts = [[0,0,-10],[0,0,10]];
  const high = patch("hill",[-20,20],[-20,20]), low = patch("low",[-20,20],[-20,20],2);
  for (const kind of ["tunnel","underpass"]) {
    const result = excavateRoute(base(high),options(pts,kind));
    assert.equal(result.changed,0);
    assert.deepEqual(find(result.doc,"hill"),high);
    assert.throws(()=>excavateRoute(base(low),options(pts,kind)),/crosses the surface/);
  }
  for (const o of [{...high,id:"mountain-cover"},{...high,id:"land-2-aster-ridge"},{...high,piece:"tunnel-lining"},{...high,locked:true}]) {
    const doc = base(o), before = structuredClone(doc);
    assert.throws(()=>excavateRoute(doc,options(pts)),/existing tunnel|locked terrain/);
    assert.deepEqual(doc,before);
  }
  for (const kind of ["canal","trolley"])
    assert.deepEqual(excavateRoute(base(low),options(pts,kind)).doc.objects[0],low);
  assert.equal(excavateRoute(base(low),options([[0,0,22],[0,0,40]])).changed,0);
});

test("an open cut on Summit Crossing preserves its existing measured route, garage and tunnel cover", () => {
  const doc = mountainPass({seed:41,biome:"forest",levels:2,flicker:true});
  const result = excavateRoute(doc,options(presetPath(90,30,[95,2,40],0,4)));
  assert(result.changed>0);
  assert(result.clearedScenery>0);
  for (const id of ["mountain-cover",...doc.groups.filter(g=>["garage","pass"].includes(g.id)).flatMap(g=>g.objectIds)])
    assert.deepEqual(find(result.doc,id),find(doc,id));
});

test("a scenic hairpin with rails fits on the Alpine Circuit while the main loop stays intact", () => {
  const doc = alpineCircuit({seed:41,biome:"forest",levels:2,flicker:true});
  const points = scenicPath("hairpin",180,180,[45,3,10],0,4);
  const result = carveScenicRoad(doc,{...options(points),rails:true});
  assert(result.changed>0);
  assert(result.clearedScenery>0);
  assert.deepEqual(result.obstructions,[]);
  const byId = new Map(result.doc.objects.map(o=>[o.id,o]));
  for (const o of doc.objects)
    if (o.id==="mountain-cover" || !(o.terrain || o.piece.startsWith("scenic-")))
      assert.deepEqual(byId.get(o.id),o);
});

test("an open forest leaves live test space for outer ridges and a railed hairpin", () => {
  const recipe = {seed:41,biome:"forest",levels:2,flicker:true,outerRidges:true};
  const full = alpineCircuit(recipe), open = alpineCircuit({...recipe,openForest:true});
  assert.equal(full.objects.length-open.objects.length,320);
  const kept = new Set(open.objects.map(o=>o.id));
  assert.deepEqual(open.objects,full.objects.filter(o=>kept.has(o.id)));
  assert(full.objects.filter(o=>!kept.has(o.id)).every(o=>o.piece.startsWith("scenic-")));
  const points = scenicPath("hairpin",180,180,[45,3,10],0,4);
  const result = carveScenicRoad(open,{...options(points),rails:true});
  assert.deepEqual(result.obstructions,[]);
  assert(result.changed>0 && result.doc.objects.length<=2048);
});
