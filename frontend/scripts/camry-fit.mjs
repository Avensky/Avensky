import { cleanTouringIdentity } from "../src/vehicles/tools/touringIdentity.ts";

// Numeric fit diagnostics only. The two hub badges share chrome with the
// rest of the wheel hardware. Report only large components, in local mm.
function hubCounts({index,attributes:{position:p}}) {
  const parents = Int32Array.from({length:p.count},(_,i) => i);
  function head(i) {
    while (i !== parents[i]) i = parents[i] = parents[parents[i]];
    return i;
  }
  for (let i = 0; i < index.count; i += 3) {
    const k = head(index.getX(i));
    parents[head(index.getX(i+1))] = parents[head(index.getX(i+2))] = k;
  }
  const rows = new Map();
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i), id = head(v);
    if (!rows.has(id)) rows.set(id,[i/3,0,0,Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]);
    const row = rows.get(id);
    row[1] = Math.floor(i/3)+1;
    if (i%3 === 0) row[2]++;
    for (let j=0;j<3;j++) {
      const n = Math.round(p.getComponent(v,j)*1000);
      row[j+3] = Math.min(row[j+3],n);
      row[j+6] = Math.max(row[j+6],n);
    }
  }
  return [...rows.values()].filter(row => row[2] >= 300).slice(0,12);
}

export function inspectCs(id,scene) {
  if (id !== "review-camry-xv70-hybrid" && id !== "camry-drive") return;
  // Removed triangles. The hatch includes interleaved single-face pieces.
  const expected = {
    Mesh069_2:2978, Mesh069_8:120, Mesh085_8:120, Mesh085_7:9215, Mesh003_6:5644,
    polySurface27:2812, polySurface59:2798, Mesh085_9:270,
    Mesh085_1:0, Mesh085_2:0, Mesh085_3:0, Mesh085_4:0, Mesh069_3:0,
  };
  const saved = Object.keys(expected).map(name => {
    const mesh = scene.getObjectByName(name);
    if (!mesh?.geometry?.index) throw Error("Missing Camry trim " + name);
    return {mesh, before:mesh.geometry, visible:mesh.visible};
  });
  const undo = cleanTouringIdentity("review-camry-xv70-hybrid",scene);
  const dropped = {};
  try {
    for (const {mesh,before} of saved) {
      const now = mesh.visible ? mesh.geometry.index.count : 0;
      dropped[mesh.name] = (before.index.count - now)/3;
      if (mesh.name === "Mesh003_6" && dropped[mesh.name] !== expected.Mesh003_6)
        console.log("Camry rear hub fit",id,JSON.stringify(hubCounts(before)));
    }
    console.log("Camry removed faces",id,JSON.stringify(dropped));
  } finally {
    undo?.();
  }
  for (const {mesh,before,visible} of saved) {
    if (mesh.geometry !== before || mesh.visible !== visible) throw Error("Camry cleanup drift " + mesh.name);
    const n = dropped[mesh.name];
    if (mesh.name === "Mesh085_7" ? n < expected.Mesh085_7 || n > 10423 : n !== expected[mesh.name])
      throw Error("Camry trim fit " + mesh.name);
  }
}
