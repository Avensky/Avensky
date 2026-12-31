import { Box3, Ray, Triangle, Vector3 } from "three";

// Scene-space metres. These are discovery candidates, never automatic approvals.
// Require a roof or lid, material below the tray and uninterrupted bottle clearance.
export function inspectBottleSpace(scene, [passengerX, seatZ]) {
  scene.updateMatrixWorld(true);
  const body = new Box3().setFromObject(scene);
  const regions = [
    ["rear", body.min.z + .25, -1.05, 0],
    ["front", 1.05, body.max.z - .25, 0],
    ["bench", seatZ - .88, seatZ - .48, 0],
    ["passenger", seatZ - .2, seatZ + .2, passengerX],
  ];
  const parts = [], triangles = [];
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { index, attributes: { position } } = mesh.geometry;
    const name = mesh.name + "/" + mesh.material.name;
    const points = Array.from({length:position.count}, (_, i) =>
      new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
    const bounds = new Box3().setFromPoints(points);
    const side = bounds.max.x < -.03 && bounds.min.x > -.85;
    const isolated = side && bounds.min.z > seatZ - .65 && bounds.max.z < seatZ + .52 &&
      bounds.max.y - bounds.min.y > .24;
    if (isolated || /seat|bucket|sparco|recaro/i.test(name)) {
      parts.push({name, isolated, bounds: [...bounds.min, ...bounds.max].map(n => +n.toFixed(3))});
    }
    const at = i => points[index ? index.getX(i) : i];
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const t = new Triangle(at(i), at(i+1), at(i+2));
      const box = new Box3().setFromPoints([t.a, t.b, t.c]);
      if (box.max.x < -.72 || box.min.x > .48) continue;
      triangles.push({ t, box, name });
    }
  });
  const hit = new Vector3(), ray = new Ray(new Vector3(), new Vector3(0,-1,0));
  const result = {};
  for (const [area, start, end, center] of regions) {
    const possible = [], surfaces = new Set();
    const along = area === "passenger";
    const width = along ? .095 : .25, depth = along ? .25 : .095;
    const region = triangles.filter(({box}) => box.max.z >= start-depth && box.min.z <= end+depth);
    for (let z = start; z < end; z += .025) {
      const strip = region.filter(({box}) => box.min.z <= z+depth && box.max.z >= z-depth);
      function heights(x, p) {
        ray.origin.set(x, body.max.y + .2, p);
        const hits = [];
        for (const {t,box,name} of strip) {
          if (x < box.min.x || x > box.max.x || p < box.min.z || p > box.max.z) continue;
          if (ray.intersectTriangle(t.a,t.b,t.c,false,hit)) hits.push({y:hit.y,name});
        }
        return hits;
      }
      for (const x of [center,center-.13,center+.13]) {
        const middle = heights(x,z);
        for (const {y,name} of middle) {
          if (y < body.min.y + .16 || y > body.max.y - .2) continue;
          surfaces.add(name);
          if (/undercarriage|underbody|[ /_]under$|exhaust|tyre|tire|glass|wheel/i.test(name)) continue;
          const volume = new Box3(new Vector3(x-width,y+.028,z-depth),new Vector3(x+width,y+.20,z+depth));
          if (strip.some(({box,t})=>box.intersectsBox(volume) && volume.intersectsTriangle(t))) continue;
          let spread=0, lid=Infinity;
          for (const u of [-.185,0,.185]) for (const v of [-.06,0,.06]) {
            const hits = heights(x+(along?v:u), z+(along?u:v));
            const support = Math.max(...hits.filter(h=>h.y<=y+.03).map(h=>h.y));
            spread = Math.max(spread,Math.abs(y-support));
            const above = hits.filter(h=>h.y>y+.20).map(h=>h.y-y);
            lid = Math.min(lid,above.length ? Math.min(...above) : 0);
          }
          if (spread < .0175 && lid > .20) possible.push({
            x:+x.toFixed(4), z:+z.toFixed(4), floor:+y.toFixed(5), name,
            spread:+spread.toFixed(5), lid:+lid.toFixed(4),
          });
        }
      }
    }
    possible.sort((a,b)=>Math.abs(a.x-center)-Math.abs(b.x-center) || a.spread-b.spread || b.lid-a.lid);
    result[area] = {count:possible.length, best:possible.slice(0,3), surfaces:[...surfaces].slice(0,10)};
  }
  return {parts:parts.slice(0,16), ...result};
}

// A narrow two-foot cradle can bridge a slope. Require four supported corners,
// a same-material floor, and room for both caps in either orientation.
export function inspectCradle(scene, {z:mountZ, floor, rise}) {
  const triangles = [], bounds = new Box3().setFromObject(scene);
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const {index, attributes: {position}} = mesh.geometry;
    const points = Array.from({length:position.count}, (_,i) =>
      new Vector3().fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld));
    const at = i => points[index ? index.getX(i) : i];
    for(let i=0; i<(index?.count ?? position.count); i+=3) {
      const t = new Triangle(at(i), at(i+1), at(i+2));
      const box = new Box3().setFromPoints([t.a,t.b,t.c]);
      if (box.min.x < .67 && box.max.x > -.67) triangles.push({t,box,name:mesh.material.name});
    }
  });
  const ray = new Ray(new Vector3(),new Vector3(0,-1,0)), p = new Vector3();
  const best = new Map(), sections = [];
  for(let n=-76; n<=76; n++){
    const z=n*.025;
    if(Math.abs(z)<.8) continue;
    const strip=triangles.filter(({box:b})=>b.min.z<=z+.24 && b.max.z>=z-.24);
    function at(x,dz){
      const hits=[];
      ray.origin.set(x,bounds.max.y+.2,z+dz);
      for(const {t,box:b,name} of strip) {
        if(x<b.min.x || x>b.max.x || z+dz<b.min.z || z+dz>b.max.z)continue;
        if(ray.intersectTriangle(t.a,t.b,t.c,false,p)) hits.push({y:p.y,name});
      }
      return hits.sort((a,b)=>b.y-a.y);
    }
    if(n%8===0)sections.push([z,at(0,0).map(h=>[h.name,+h.y.toFixed(3)])]);
    for(const x of [0,-.16,.16,-.32,.32,-.4,.4]) for(const along of [false,true]){
      const w=along?.088:.235,d=along?.235:.088;
      const samples=[[-.12,-.025],[-.12,.025],[.085,-.025],[.085,.025],[0,0]]
        .map(([u,v])=>at(x+(along?v:u),along?u:v));
      for(const {y,name} of samples[4]) {
        if(y<bounds.min.y+.105 || y>bounds.max.y-.2 || /glass|wheel|tire|tyre/i.test(name))continue;
        const foot=samples.map(s=>s.find(h=>h.name===name && Math.abs(h.y-y)<.07)?.y);
        if(foot.some(a=>a===undefined))continue;
        const top=Math.max(...foot),spread=top-Math.min(...foot);
        if(spread>.065 || !samples.every(s=>s.some(h=>h.y>top+.2)))continue;
        const volume=new Box3(new Vector3(x-w,top+.012,z-d),new Vector3(x+w,top+.20,z+d));
        if(strip.some(({t,box})=>box.intersectsBox(volume)&&volume.intersectsTriangle(t)))continue;
        const key=[z>0?"front":"rear",name,along?"long":"cross"].join("/");
        const rank=spread+.01*Math.abs(x);
        if(!best.has(key)||rank<best.get(key).rank)best.set(key,{x,z,top,spread,rank});
      }
    }
  }
  const above = floor + rise;
  const envelope = new Box3(new Vector3(-.25,floor+.014,mountZ-.095),new Vector3(.25,above+.2,mountZ+.095));
  const obstructions = new Set(), feet = [], cover = [];
  for (const {t,box,name} of triangles) {
    if (box.intersectsBox(envelope) && envelope.intersectsTriangle(t)) obstructions.add(name);
  }
  for (const x of [-.16,-.12,.12,.16]) for (const dz of [-.04,.04]) {
    ray.origin.set(x,bounds.max.y+.2,mountZ+dz);
    const hits=[];
    for (const {t} of triangles) {
      if (ray.intersectTriangle(t.a,t.b,t.c,false,p)) hits.push(p.y);
    }
    feet.push(Math.max(...hits.filter(y=>y<floor+.014)));
    const ceiling = Math.min(...hits.filter(y=>y>=floor+.014));
    cover.push(Number.isFinite(ceiling) ? ceiling : -Infinity);
  }
  return {sections,options:Object.fromEntries(best),raised:{feet,cover,obstructions:[...obstructions]}};
}
