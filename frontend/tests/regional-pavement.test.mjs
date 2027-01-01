import { coastHeight } from "../src/world/regionalRelief.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { finishPavement, onStrand, strandShoulder } from "../src/world/regionalPavement.ts";

function strip(layer, minX, maxX, minZ, maxZ, h = 0, grade = 0) {
  const geometry = new BufferGeometry();
  const xyz = [[minX,minZ], [minX,maxZ], [maxX,maxZ], [maxX,minZ]]
    .flatMap(([x,z]) => [x, h + z * grade, z]);
  geometry.setAttribute("position", new Float32BufferAttribute(xyz,3));
  geometry.setIndex([0,1,2,0,2,3]);
  return { layer, geometry };
}

const points = piece => piece.geometry.getAttribute("position");

test("near-grade dirt sits below the pavement without disturbing a hill, apron edge or overpass", () => {
  const ground = strip(1,-2,2,6,10,.16);
  const hill = strip(1,-2,2,6,10,5);
  const outside = strip(1,7,8,6,10,.16);
  const road = strip(2,-4,4,0,52);
  const bridge = strip(2,-4,4,0,52,8);
  const layers = finishPavement([ground,hill,outside,road,bridge]);
  assert.ok(points(ground).getY(1) < -.05);
  assert.equal(points(hill).getY(0),5);
  assert.ok(points(outside).getY(0) > .15);
  assert.equal(points(road).getY(1),0);
  assert.equal(points(bridge).getY(1),8);
  const yellow = points(layers.find(l => l.layer === 4));
  const levels = new Set();
  for (let i=0; i<yellow.count; i++) {
    assert.ok(Math.abs(yellow.getX(i)) < .21);
    levels.add(Math.round(yellow.getY(i)));
  }
  assert.deepEqual([...levels].sort(), [0,8]);
});

test("estimated lines follow a grade and never paint through a break or along end caps", () => {
  const layers = finishPavement([strip(2,-4,4,-32,-12,0,.04),strip(2,-4,4,0,20,0,.04)]);
  for (const kind of [3,4]) {
    const p = points(layers.find(l => l.layer === kind));
    assert.ok(p.count > 0);
    for (let i=0; i<p.count; i++) {
      const z = p.getZ(i);
      assert.ok(z <= -12 || z >= 0);
      assert.ok(Math.abs(p.getY(i) - z*.04 - .025) < .001);
      assert.ok(kind === 3 ? Math.abs(p.getX(i)) > 3.6 : Math.abs(p.getX(i)) < .21);
    }
  }
});

test("wide east-west pavement gets intermittent dividers, with no yellow centerline", () => {
  const layers = finishPavement([strip(2,-40,40,-7,7)]);
  assert.equal(layers.some(l => l.layer === 4),false);
  const p = points(layers.find(l => l.layer === 3));
  const painted = new Set();
  for (let i=0; i<p.count; i++) if (Math.abs(p.getZ(i)) < 5) painted.add(p.getX(i));
  assert.ok(painted.has(-10) && painted.has(2));
  assert.ok(!painted.has(-5) && !painted.has(6));
});

test("preserve authored paint, skip bare dirt and avoid duplicate estimates", () => {
  const road = strip(2,-4,4,0,50);
  const white = strip(3,-.1,.1,0,50,.03);
  assert.equal(finishPavement([road,white]).length,2);
  assert.equal(finishPavement([strip(1,-4,4,0,50)]).length,1);
  const layers = finishPavement([road]);
  assert.equal(finishPavement(layers).length,3);
});

test("authored dashes mask only their own pavement, including gaps between dashes", () => {
  const roads = [strip(2,-4,4,0,100), strip(2,8,16,0,100), strip(2,-4,4,0,100,7)];
  const dashes = [30,40,50].map(z => strip(3,-.1,.1,z,z+3,.025));
  const result = finishPavement([...roads, ...dashes]);
  const yellow = points(result.find(l => l.layer === 4));
  const present = new Set();
  for (let i=0; i<yellow.count; i++) {
    const z = yellow.getZ(i);
    if (z < 30 || z > 53) {
      if (yellow.getY(i) < 1 && yellow.getX(i) < 4) present.add("beyond");
      continue;
    }
    if (yellow.getX(i) > 8) present.add("parallel");
    else if (yellow.getY(i) > 6) present.add("upper");
    else present.add("duplicate");
  }
  assert.deepEqual([...present].sort(), ["beyond","parallel","upper"]);
  assert.ok(dashes.every(part => result.includes(part)));
  const count = result.length;
  assert.equal(finishPavement(result).length,count);
});

test("a short wide strip retains both edges at the middle without painting its ends across the lanes", () => {
  const layers = finishPavement([strip(2,-10,10,0,24)]);
  const white = points(layers.find(l => l.layer === 3));
  const edges = new Set();
  for (let i=0; i<white.count; i++) {
    if (Math.abs(white.getX(i)) > 9.5) edges.add(white.getZ(i));
  }
  for (let z=0; z<24; z++) assert.ok(edges.has(z));
});

test("a 28 m freeway gets dashed dividers while a square paved area is left clear", () => {
  const freeway = finishPavement([strip(2,-14,14,0,100)]);
  const p = points(freeway.find(l => l.layer === 3));
  let interior = false;
  for (let i=0; i<p.count; i++) if (Math.abs(p.getX(i)) < 12) interior = true;
  assert.ok(interior);
  assert.equal(finishPavement([strip(2,-14,14,0,28)]).length,1);
});

function taper(minZ, maxZ, left, right, nextLeft, nextRight) {
  const piece = strip(2,left,right,minZ,maxZ);
  const p = points(piece);
  p.setX(1,nextLeft);
  p.setX(2,nextRight);
  return piece;
}

function estimatedVertices(roads) {
  return finishPavement(roads).filter(l => l.layer >= 3 && !l.geometry.getIndex()).flatMap(piece => {
    const p = points(piece);
    return Array.from({length:p.count}, (_,i) => [p.getX(i), p.getY(i), p.getZ(i)]);
  });
}

test("a merging ramp cannot pull the freeway dividers sideways through the gore", () => {
  const road = strip(2,-7,7,0,150);
  const ramp = taper(0,100,12,16,3,7);
  const paint = estimatedVertices([road,ramp]);
  assert.ok(paint.some(([x,,z]) => x > 10 && z < 20));
  assert.ok(paint.some(([x,,z]) => Math.abs(x) < 6 && z > 115));
  // From z=56 until 100 the ramp and freeway footprints overlap.
  assert.ok(!paint.some(([,,z]) => z > 57 && z < 99));
});

test("crossing asphalt at nearly the same height stays clear, the upper bridge keeps its lines", () => {
  const roads = [strip(2,-6,6,-80,80), strip(2,-70,70,-5,5,.2), strip(2,-6,6,-80,80,7)];
  const paint = estimatedVertices(roads);
  const crossing = paint.filter(([x,,z]) => Math.abs(x) < 6 && Math.abs(z) < 5);
  assert.ok(crossing.length > 0 && crossing.every(([,y]) => y > 6));
  assert.ok(paint.some(([x,y]) => Math.abs(x) > 30 && y < 1));
  assert.ok(paint.some(([,y,z]) => Math.abs(z) > 30 && y < 1));
});

test("stable lanes survive small width changes and stop before a widening approach", () => {
  const paint = estimatedVertices([
    taper(0,40,0,14.1,0,14.3), taper(40,80,0,14.3,0,18.3), strip(2,0,18.3,80,140),
  ]);
  const dashes = paint.filter(([x,,z]) => x > 1 && x < 13 && z < 35);
  assert.ok(dashes.length > 0);
  assert.ok(dashes.every(([x]) => Math.abs(x-4.7) < .2 || Math.abs(x-9.45) < .2));
  assert.ok(!paint.some(([x,,z]) => z > 45 && z < 75 && x > 1 && x < 13));
  assert.ok(paint.some(([x,,z]) => z > 45 && z < 75 && x < 1));
  assert.ok(paint.some(([x,,z]) => z > 100 && x > 1 && x < 14));
});

test("a bend with constant lane width keeps dividers through a change of heading", () => {
  const curve = Array.from({length:14}, (_,i) => {
    const a = .15 + i * .04, b = a + .04;
    const p = [[93,a],[93,b],[107,b],[107,a]].flatMap(([r,t]) => [r*Math.cos(t), 0, r*Math.sin(t)]);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(p,3));
    geometry.setIndex([0,1,2,0,2,3]);
    return { layer:2, geometry };
  });
  const paint = estimatedVertices(curve);
  for (const row of [30,40,50]) {
    assert.ok(paint.some(([x,,z]) => z === row && Math.abs(Math.hypot(x,z)-100) < 6));
  }
});

function bayRibbon(x, z, widths, y = 0, grade = 0) {
  const result = [];
  for (const width of widths) {
    result.push(strip(2, x, x + width, z, z + 100, y - z * grade, grade));
    x += width;
  }
  return result;
}

function estimatedStripes(layers, x, z, length=0) {
  const result = finishPavement(layers, true);
  const lines = new Set();
  for (const part of result.filter(p => p.layer >= 3 && !p.geometry.getIndex())) {
    const positions = points(part);
    for (let i = 0; i < positions.count; i += 6) {
      if (positions.getZ(i)<z || positions.getZ(i)>z+length) continue;
      const middle = (positions.getX(i) + positions.getX(i + 2)) / 2 - x;
      lines.add(Math.round(middle * 100) / 100);
    }
  }
  return [...lines].sort((a,b) => a - b);
}

test("Palm and Sweetwater require repeated lane and shoulder cuts, not just a wide surface", () => {
  const cases = [
    [7092,14700,[.65,3.65,3.65,1.35],[4.3]],
    [7092,14700,[3.45,3.65,3.65,3.65,3.5],[7.1,10.75]],
    [5521,7250,[1.65,3.65,3.65,3.65,3.65,1.65],[5.3,8.95,12.6]],
    [5521,7250,[3,3.65,3.65,3],[6.65]],
    [5521,7250,[3,3.65,3.65,3.65,3.65,3.65,3.65,3],[6.65,10.3,13.95,17.6,21.25]],
  ];
  // The wide shoulder also fits a lane. Two different lane inventories
  // match these seams, so the fallback must leave the interior clear.
  const ambiguous = bayRibbon(7092,14700,[5.3,3.65,3.65,3.65,1.65]);
  assert.deepEqual(estimatedStripes(ambiguous,7092,14720),[.26,17.64]);
  for (const [x,z,widths,expected] of cases) {
    const w = widths.reduce((sum,v) => sum + v, 0);
    const edges = [.26, Math.round((w - .26) * 100) / 100];
    const roads = bayRibbon(x,z,widths,5,.035);
    const before = roads.map(r => points(r).array.slice());
    assert.deepEqual(estimatedStripes(roads,x,z+20),[edges[0],...expected,edges[1]]);
    assert.ok(roads.every(p => p.layer !== 4));
    assert.deepEqual(roads.slice(0,widths.length).map(r => points(r).array),before);
    assert.deepEqual(estimatedStripes(bayRibbon(x,z,[w]),x,z+20),edges);
  }
});

test("the registered upper ramp keeps native paint separate from the lower approach", () => {
  const surface = bayRibbon(7092,14700,[9],1);
  const upper = bayRibbon(7092,14700,[.65,3.65,3.65,1.05],9);
  const mark = strip(3,7096.2,7096.4,14700,14800,9.025);
  const layers = [...surface,...upper,mark];
  assert.deepEqual(estimatedStripes(layers,7092,14720),[.26,8.74]);
  assert.ok(layers.includes(mark));
  assert.ok(!layers.some(p => p.layer === 4));
  const otherFrame = finishPavement(bayRibbon(7092,14700,[9]));
  assert.ok(otherFrame.some(p => p.layer === 4));
});

test("the 19 m shared Strand has two lanes per direction and a painted median on the measured grade", () => {
  const x = 2220, z = 9620;
  assert.ok(onStrand(x,z));
  assert.equal(onStrand(6100,z),false);
  const layers = bayRibbon(x,z,[19],2,.04);
  assert.deepEqual(estimatedStripes(layers,x,z+20,13),[2.49,5.75,9,10,13.25,16.51]);
  const yellow = points(layers.find(p => p.layer === 4));
  for (let i=0; i<yellow.count; ++i) {
    assert.ok(Math.abs(Math.abs(yellow.getX(i)-x-9.5)-.5)<.08);
    assert.ok(Math.abs(yellow.getY(i)-2-.025-.04*(yellow.getZ(i)-z))<.001);
  }
  assert.deepEqual(estimatedStripes(bayRibbon(x,z,[18]),x,z+20),[.26,17.74]);
  assert.deepEqual(estimatedStripes(bayRibbon(2370,10080,[19]),2370,10100),[.26,18.74]);
  const mark = strip(3,x+3,x+3.15,z,z+100,.025);
  assert.deepEqual(estimatedStripes([...bayRibbon(x,z,[19]),mark],x,z+20),[]);
});

test("a paired I-5 mainline gets two median edges and four lanes each way, unlike the Palm link", () => {
  const x = 6030, z = 8900;
  const pair = (x,z,y) => [...bayRibbon(x,z,[17.9]),...bayRibbon(x+21,z,[17.9],y)];
  const main = pair(x,z,0);
  assert.deepEqual(estimatedStripes(main,x,z+20),[1.74,5.3,8.95,12.6,16.16,22.74,26.3,29.95,33.6,37.16]);
  const yellow = points(main.find(p => p.layer === 4));
  for (let i=0; i<yellow.count; ++i) {
    assert.ok(Math.abs(yellow.getX(i)-x-16.16)<.08 || Math.abs(yellow.getX(i)-x-22.74)<.08);
  }
  const edges = [.26,17.64,21.26,38.64];
  assert.deepEqual(estimatedStripes(pair(x,z,7),x,z+20),edges);
  assert.deepEqual(estimatedStripes(pair(6830,12500,0),6830,12520),edges);
});

test("high Coronado deck puts two island lanes north of the offset double yellow and three south", () => {
  const deck = () => strip(2,950,1060,2765.5,2784.5,32);
  const layers = finishPavement([deck()],true);
  function offsets(layer, row) {
    const vertices = points(layers.find(p=>p.layer===layer)), cuts = [];
    for (let i=0; i<vertices.count; i+=6) {
      if (vertices.getX(i) !== row) continue;
      assert.ok(Math.abs(vertices.getY(i)-32.025)<.001);
      cuts.push(Number(((vertices.getZ(i)+vertices.getZ(i+1))/2-2775).toFixed(3)));
    }
    return cuts.sort((a,b)=>a-b);
  }
  assert.deepEqual(offsets(4,1000),[-1.925,-1.725]);
  assert.deepEqual(offsets(3,1000),[-9.035,-5.475,1.825,5.475,9.035]);
  assert.deepEqual(offsets(3,1006),[-9.035,9.035]);
  const mark = strip(3,950,1060,2770,2770.15,32.025);
  assert.deepEqual(finishPavement([deck(),mark],true).map(l=>l.layer),[2,3]);
  for (const road of [
    strip(2,950,1060,2765.5,2784.5,3),
    strip(2,950,1060,2765,2785,32),
    strip(2,1790,1900,2090.5,2109.5,32),
    strip(2,996.5,1015.5,2720,2830,32),
  ]) assert.ok(!finishPavement([road],true).some(p=>p.layer===4));
  assert.ok(!finishPavement([deck()],false).some(p=>p.layer===4));
});

test("the bridge fallback and its edge margins stay inside the submerged survey", () => {
  for (let z=2470; z<=3040; z+=10) for (let x=40; x<=1160; x+=10) {
    assert.ok(coastHeight(x,z)<-1);
  }
});

test("the measured Strand keeps 2+2 lanes and the same median inside narrower shoulders", () => {
  assert.equal(strandShoulder(17.4),1.6);
  assert.equal(strandShoulder(19),2.4);
  assert.equal(strandShoulder(18),null);
  for (const [x,z] of [[1590,8000],[-372,4810],[4040,14640]]) {
    const layers = bayRibbon(x,z-40,[17.4],3);
    assert.deepEqual(estimatedStripes(layers,x,z,13),[1.69,4.95,8.2,9.2,12.45,15.71]);
  }
});

test("separately streamed I-5 halves keep four lanes and put yellow toward the median", () => {
  for (const [x,width,y,side] of [[6666.07,16.23,6.21,1],[6694.25,16.07,7,-1]]) {
    const slope = .265, factor = Math.hypot(1,slope);
    const road = taper(10810,10910,x-39*slope-width/2,x-39*slope+width/2,x+61*slope-width/2,x+61*slope+width/2);
    for (let i=0;i<4;i++) points(road).setY(i,y);
    const layers = [road], at = x+slope;
    assert.deepEqual(estimatedStripes(layers,at,10850),[-7.2,-3.6,0,3.6,7.2].map(v=>Math.round(v*factor*100)/100));
    const yellow = points(layers.find(p=>p.layer===4));
    for (let i=0;i<yellow.count;i++) {
      const offset = (yellow.getX(i)-x-(yellow.getZ(i)-10849)*slope)/factor;
      assert.ok(Math.abs(offset-side*7.2)<.08);
    }
  }
  for (const width of [3.7,6,18]) {
    const ramp = bayRibbon(5500,7200,[width]);
    assert.deepEqual(estimatedStripes(ramp,5500,7220),[.26,Math.round((width-.26)*100)/100]);
    assert.ok(!ramp.some(p=>p.layer===4));
  }
});

test("Palm reserves the middle and separates both cycle lanes without painting junctions or replacing native stripes", () => {
  const z = 14659.66;
  const palm = () => strip(2,5550,5750,z-17.6,z+17.6,2.68);
  const offsets = (layers,x) => finishPavement(layers,true).flatMap(layer=>{
    if (layer.layer < 3 || layer.geometry.getIndex()) return [];
    const p = points(layer), cuts = [];
    for (let i=0;i<p.count;i+=6) if (p.getX(i)===x) cuts.push(Math.round(((p.getZ(i)+p.getZ(i+1))/2-z)*100)/100);
    return cuts;
  }).sort((a,b)=>a-b);
  assert.deepEqual(offsets([palm()],5650),[-16,-14,-13.2,-9.6,-6,-2.4,2.4,6,9.6,13.2,14,16]);
  assert.deepEqual(offsets([palm(),strip(2,5645,5655,z-100,z+100,2.68)],5650),[]);
  assert.deepEqual(offsets([palm(),strip(3,5550,5750,z,z+.15,2.705)],5650),[]);
  assert.deepEqual(offsets([strip(2,5550,5750,1200,1235.2)],5650),[]);
});

test("Coronado diagonal uses the same lane directions when the stable cross sections switch axes",()=>{
  const slope=-.82, factor=Math.hypot(1,slope);
  const crossing=(width,height)=>{
    const start=1006-50*slope, end=1006+50*slope, h=width*factor/2;
    const deck=taper(2740,2840,start-h,start+h,end-h,end+h);
    for(let i=0;i<4;i++) points(deck).setY(i,height);
    return [deck];
  };
  for(const width of [19,20.5]) {
    const layers=crossing(width,42);
    const cuts=estimatedStripes(layers,1006,2790);
    assert.equal(cuts.length,7);
    assert.ok(layers.some(part=>part.layer===4));
    for(const [i,v] of [-9.035,-5.475,-1.925,-1.725,1.825,5.475,9.035].entries()) {
      assert.ok(Math.abs(cuts[i]-v*factor)<.01);
    }
  }
  for(const layers of [crossing(15.4,42),crossing(19,3),crossing(23,72)]) {
    assert.ok(!finishPavement(layers,true).some(part=>part.layer===4));
  }
});

test("the high channel keeps a continuous divider across clipped cuts and never paints over open air",()=>{
  const parts=[];
  for (let z=2750;z<2830;z++) {
    if (z===2799) continue;
    const x=1032.2-.824*(z-2760);
    const h=z%4<2 ? 8.5 : 13;
    parts.push(taper(z,z+1,x-h,x+h,x-.824-h,x-.824+h));
    for(let i=0;i<4;i++) points(parts.at(-1)).setY(i,72);
  }
  const layers=finishPavement(parts,true);
  const median=points(layers.find(l=>l.layer===4));
  assert.equal(median.count,77*2*6);
  for(const layer of layers.filter(l=>l.layer>=3)) {
    const p=points(layer);
    for(let i=0;i<p.count;i++) {
      const z=p.getZ(i), x=1032.2-.824*(z-2760);
      assert.ok(z!==2799);
      assert.ok(Math.abs(p.getX(i)-x)<=(z%4<2 ? 8.5 : 13));
    }
  }
});
