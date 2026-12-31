import { cleanTouringIdentity } from "../src/vehicles/tools/touringIdentity.ts";

// Numeric fit diagnostics only. The two hub badges share chrome with the
// rest of the wheel hardware. Report only large components, in local mm.
function componentCounts({index,attributes:{position:p}}) {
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
  // The hatch has 2807 script, 2992 emblem and 3416 hybrid triangles.
  const expected = {
    Mesh069_2:8956, Mesh069_8:120, Mesh069_9:552, Mesh069_11:264, Mesh085_8:120, Mesh085_7:9215, Mesh003_6:5644,
    polySurface27:2812, polySurface59:2798, Mesh085_9:270,
    fenderPaint:0, Mesh085_1:0, Mesh085_2:0, Mesh085_3:0, Mesh085_4:0, Mesh069_3:0,
  };
  const saved = Object.keys(expected).map(name => {
    let mesh;
    if (name === "fenderPaint") {
      // The named body node is a group. Resolve its paint primitive, not
      // the sibling with the default material or the parent transform.
      scene.traverse(node=>{
        if (node.material?.name==="EX_CarPaint" && node.geometry.attributes.position.count===44445) mesh=node;
      });
    } else mesh=scene.getObjectByName(name);
    if (!mesh?.geometry?.index) { console.log("Camry missing part",name); throw Error("Missing Camry trim " + name); }
    return {mesh, name, before:mesh.geometry, original:mesh.material, visible:mesh.visible};
  });
  const undo = cleanTouringIdentity("review-camry-xv70-hybrid",scene);
  const dropped = {};
  try {
    for (const {mesh,name,before} of saved) {
      if (before.attributes.position.count === 9196 || before.attributes.position.count === 44445) {
        if (!mesh.material.userData.camryPlainPaint) throw Error("Camry baked emblem " + mesh.name);
        if (mesh.name === "Mesh085_4") {
          let leveled=0;
          for (let i=0;i<9196;i++)
            if (Math.abs(before.attributes.position.getX(i)-mesh.geometry.attributes.position.getX(i))>.0005) leveled++;
          if (leveled<100 || leveled>350) throw Error("Camry lid crown " + leveled);
        }
      }
      if (name==="Mesh069_11" && !mesh.getObjectByName("XV70 grille blades")) { console.log("Camry grille failed"); throw Error("Grille center"); }
      const now = mesh.visible ? mesh.geometry.index.count : 0;
      dropped[name] = (before.index.count - now)/3;
      if ((mesh.name === "Mesh003_6" || mesh.name === "Mesh085_7") && dropped[name] !== expected[name])
        console.log("Camry component fit",id,mesh.name,JSON.stringify(componentCounts(before)));
    }
    console.log("Camry removed faces",id,JSON.stringify(dropped));
  } finally {
    undo?.();
  }
  for (const {mesh,name,before,visible,original} of saved) {
    if (mesh.geometry !== before || mesh.material !== original || mesh.visible !== visible) throw Error("Camry cleanup drift " + mesh.name);
    const n = dropped[name];
    if (n !== expected[name])
      throw Error("Camry trim fit " + mesh.name);
  }
}
