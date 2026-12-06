import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { partTransform } from "../src/worldBuilder/document/layoutDocument.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";

const file = new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json", import.meta.url);
const { objects } = JSON.parse(readFileSync(file)).authored_layout;
const cross = (a,b,p) => (b[0]-a[0])*(p[2]-a[2]) - (b[2]-a[2])*(p[0]-a[0]);

function* terrainTriangles(item) {
  const angle = item.yaw*Math.PI/180;
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const points = item.terrain.points.map(([u,v,w]) => {
    const [x,y,z] = [u*item.size[0], v*item.size[1], w*item.size[2]];
    return [item.position[0]+x*cosine+z*sine, item.position[1]+y, item.position[2]-x*sine+z*cosine];
  });
  const indices = terrainIndices(item.terrain);
  for (let i=0; i<indices.length; i+=3) yield indices.slice(i,i+3).map(index => points[index]);
}

function* roadTriangles(item) {
  if (item.terrain && /^(drivable-city-|p1-ramp-|eastbank-quay-)/.test(item.id)) {
    yield* terrainTriangles(item);
  } else if (item.piece === "road" || item.piece === "excavated-road" || item.piece === "intersection") {
    const parts = item.piece === "excavated-road" ? item.parts.slice(0,1) : item.parts;
    for (const part of parts) {
      if (part.shape !== "box" || part.solid === false) continue;
      const { position:[x,y,z], size:[width,height,depth], yaw } = partTransform(item,part);
      const cosine = Math.cos(yaw), sine = Math.sin(yaw);
      const corners = [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([u,v]) => [
        x+u*width*cosine+v*depth*sine,
        y+height/2+(part.rise??0)*item.size[1]*u,
        z-u*width*sine+v*depth*cosine,
      ]);
      yield [corners[0],corners[1],corners[2]];
      yield [corners[0],corners[2],corners[3]];
    }
  }
}

function* cells(points) {
  const columns = points.map(p=>Math.floor(p[0]/64));
  const rows = points.map(p=>Math.floor(p[2]/64));
  for (let col=Math.min(...columns); col<=Math.max(...columns); col++) {
    for (let row=Math.min(...rows); row<=Math.max(...rows); row++) yield col+","+row;
  }
}

// Convex clipping preserves the ground height at each intersection. Since both
// surfaces are planar, their closest vertical approach is at a polygon vertex.
function overlap(ground, road, winding) {
  let polygon = ground;
  for (let edge=0; edge<3 && polygon.length; edge++) {
    const a=road[edge], b=road[(edge+1)%3], clipped=[];
    let start=polygon.at(-1), startSide=winding*cross(a,b,start);
    for (const end of polygon) {
      const endSide=winding*cross(a,b,end);
      if ((startSide<0) !== (endSide<0)) {
        const fraction=startSide/(startSide-endSide);
        clipped.push(start.map((value,axis)=>value+(end[axis]-value)*fraction));
      }
      if (endSide>=0) clipped.push(end);
      start=end;
      startSide=endSide;
    }
    polygon=clipped;
  }
  return polygon.some((point,i)=>Math.abs(cross(polygon[0],point,polygon[(i+1)%polygon.length]))>1e-6) ? polygon : [];
}

test("outside the Ridge Tunnel bore, carved grass stays below the entire drivable surface",()=>{
  const byCell = new Map();
  let roadCount=0, intersections=0, tunnelContacts=0;
  for (const item of objects.filter(item=>item.solid)) {
    for (const points of roadTriangles(item)) {
      const [a,b,c] = points, area=cross(a,b,c);
      if (Math.abs(area)<1e-7) continue;
      const road = {id:item.id, points, winding:Math.sign(area),
        height: point => a[1]+(cross(a,point,c)*(b[1]-a[1])+cross(a,b,point)*(c[1]-a[1]))/area};
      roadCount++;
      for (const key of cells(points)) {
        if (!byCell.has(key)) byCell.set(key,[]);
        byCell.get(key).push(road);
      }
    }
  }
  for (const item of objects.filter(item=>item.solid && item.terrain?.surface==="grass")) {
    for (const ground of terrainTriangles(item)) {
      const candidates=new Set(Array.from(cells(ground)).flatMap(key=>byCell.get(key)??[]));
      for (const road of candidates) {
        const polygon=overlap(ground,road.points,road.winding);
        if (!polygon.length) continue;
        intersections++;
        const clearance=Math.min(...polygon.map(p=>road.height(p)-p[1]));
        if (item.id==="landform-187" && /^city-ridge-/.test(road.id)) {
          if (clearance<0) tunnelContacts++;
        } else {
          assert.ok(clearance>=.03, item.id+" rises into "+road.id+" (clearance "+clearance.toFixed(3)+" m)");
        }
      }
    }
  }
  assert.ok(roadCount>1900 && intersections>0 && tunnelContacts>0);
});
