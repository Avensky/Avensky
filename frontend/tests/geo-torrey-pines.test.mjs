import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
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
  const {eye,target}=scenicCourse(scenicRoutes(network.objects).get("sd-torrey").pieces).station(420);
  const dx=target[0]-eye[0],dz=target[2]-eye[2];
  let ahead=0,spurTrees=0;
  assert.ok(trees.length>=12 && trees.length<=16);
  for (const t of trees) {
    const [x,y,z]=t.position, closest=nearestSanDiegoRoad(network.paths,x,z);
    assert.match(t.id,/^scene-sd-tree-\d+$/);
    assert.equal(t.parts.length,1);
    assert.ok(Math.abs(y+.03-surface(x,z))<.001);
    assert.ok(closest.distance>closest.width/2+.60*Math.max(t.size[0],t.size[2]));
    if(closest.path===spur) {
      spurTrees++;
      assert.ok(Math.hypot(x-spur.points.at(-1)[0],z-spur.points.at(-1)[2])>25);
    } else {
      assert.equal(closest.path,main);
      if ((z< -2195 && z> -2292)||(z< -2338 && z> -2433)) assert.ok(x>closest.point[0]);
      const ex=x-eye[0],ez=z-eye[2],dist=Math.hypot(ex,ez);
      if (dist<60 && (ex*dx+ez*dz)/(dist*Math.hypot(dx,dz))>.74) ahead++;
    }
  }
  assert.ok(spurTrees>=3 && ahead>=2);
});
