import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { Matrix4, PerspectiveCamera, Vector3 } from "three";
import { scenicCourse, scenicRoutes } from "../previews/scenicDrive.ts";
import { isRegionalLand, isRegionalWater } from "../src/world/regionalSurfaceGeometry.ts";
import { geographicTreeDefinition } from "../src/worldBuilder/generation/geographicTrees.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { miniSanDiegoRoads, nearestSanDiegoRoad } from "../src/worldBuilder/generation/miniSanDiegoRoads.ts";
import { miniSanDiegoScenery } from "../src/worldBuilder/generation/miniSanDiegoScenery.ts";
import { isTorreyPine, torreyPinePieces } from "../src/worldBuilder/props/torreyPines.ts";
import { geographicTreeCanopy } from "../src/worldBuilder/scene/geographicTreeCanopy.ts";

const map = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/mini_san_diego_colliders.json",import.meta.url)));

test("Torrey pines use the native tree pipeline, fork above grounded roots and retain the crown in budget at distance", () => {
  for (const piece of torreyPinePieces) {
    assert.equal(geographicTreeDefinition({id:"world-builder-placement",piece:piece.id}),piece);
    assert.equal(piece.urls.length,0);
    assert.equal(piece.parts.length,1);
    let previous=Infinity;
    for (const level of ["close","middle","coarse"]) {
      const g=geographicTreeCanopy(piece.id,level);
      const pos=g.getAttribute("position"), flex=g.getAttribute("leafFlex"), uv=g.getAttribute("uv");
      const triangles=g.index.count/3;
      assert.ok(triangles<previous && triangles<1400);
      previous=triangles;
      let high=-Infinity,low=Infinity,windward=0,leeward=0;
      for(let i=0; i<pos.count;i++) {
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
        low=Math.min(low,y); high=Math.max(high,y);
        if (flex.getX(i)>0) {
          assert.ok(y>.44 && uv.getX(i)<.5 && uv.getY(i)>.5);
          windward=Math.min(windward,x); leeward=Math.max(leeward,x);
        }
        if (y<.03) assert.ok(Math.hypot(x,z)<.05 && flex.getX(i)===0);
      }
      assert.ok(low<.005 && high>.92 && leeward>.53 && windward<-.4 && leeward>-windward);
      g.dispose();
    }
    assert.ok(previous<300);
  }
});

test("the main-road grove and gliderport grove reuse one-collider planting slots and preserve two westward sightlines", () => {
  const network=miniSanDiegoRoads(),scenery=miniSanDiegoScenery(network);
  const installed=map.authored_layout.objects, land=installed.filter(isRegionalLand),surface=landSurvey(land);
  scenery.settle(land,network.objects.filter(o=>o.piece==="sidewalk"),installed.filter(isRegionalWater));
  const trees=scenery.objects.filter(o=>isTorreyPine(o.piece));
  const spur=network.paths.find(p=>p.id==="sd-torrey-scenic");
  const main=network.paths.find(p=>p.id==="sd-torrey");
  const groveRoads=[main,spur], routes=scenicRoutes(network.objects);
  const geometry=new Map(torreyPinePieces.map(piece=>[piece.id,geographicTreeCanopy(piece.id,"close")]));
  const cameras=[{route:main,metres:420},{route:spur,metres:39},{route:spur,metres:80}].map(({route,metres})=>{
    const {eye,target}=scenicCourse(routes.get(route.id).pieces).station(metres);
    const camera=new PerspectiveCamera(58,16/9,.1,2000);
    camera.position.fromArray(eye);
    camera.lookAt(new Vector3(...target));
    camera.updateMatrixWorld();
    return {camera,forks:0,crowns:0,centralFoliage:0};
  });
  let spurTrees=0;
  assert.equal(trees.length,14);
  assert.deepEqual(installed.filter(o=>isTorreyPine(o.piece)),trees);
  for (const t of trees) {
    const [x,y,z]=t.position, closest=nearestSanDiegoRoad(network.paths,x,z);
    assert.match(t.id,/^scene-sd-tree-\d+$/);
    assert.equal(t.parts.length,1);
    assert.ok(Math.abs(y+.03-surface(x,z))<.001);
    assert.ok(closest.distance>=closest.width/2+2.7);
    if(closest.path===spur) {
      spurTrees++;
      assert.ok(Math.hypot(x-spur.points.at(-1)[0],z-spur.points.at(-1)[2])>15);
    } else {
      assert.equal(closest.path,main);
      if ((z< -2195 && z> -2292)||(z< -2338 && z> -2433)) assert.ok(x>closest.point[0]);
    }
    const g=geometry.get(t.piece), pos=g.getAttribute("position"), flex=g.getAttribute("leafFlex");
    const transform=new Matrix4().makeRotationY(t.yaw*Math.PI/180).scale(new Vector3(...t.size)).setPosition(x,y,z);
    for (let i=0;i<pos.count;i++) {
      const v=new Vector3().fromBufferAttribute(pos,i).applyMatrix4(transform);
      const road=nearestSanDiegoRoad(groveRoads,v.x,v.z);
      if(road.distance<=road.width/2-.7) assert.ok(v.y>road.point[1]+4.6,`${t.id} overhangs the travel envelope`);
      for (const view of cameras) {
        if (v.distanceTo(view.camera.position)>43 || v.y<view.camera.position.y+.7) continue;
        const q=v.clone().project(view.camera);
        if (q.z<0 || q.z>=1 || Math.abs(q.x)>.96 || Math.abs(q.y)>.97) continue;
        if (flex.getX(i)>0 && q.y>.25) view.crowns++;
        if (flex.getX(i)===0 && pos.getY(i)>.35 && pos.getY(i)<.66 && q.y>.15) view.forks++;
        if (flex.getX(i)>0 && Math.abs(q.x)<.14 && q.y<.20) view.centralFoliage++;
      }
    }
  }
  assert.equal(spurTrees,4);
  for (const [i,view] of cameras.entries()) {
    assert.ok(view.crowns>50 && view.forks>10,`Tree trunk and crown must clear the road bank from driver's view ${i}`);
    assert.equal(view.centralFoliage,0,"Keep the ocean/road directly ahead in the foreground tree window");
  }
  geometry.forEach(g=>g.dispose());
});
