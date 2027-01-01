import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Texture } from "three";
import { applyTrialPaint, finishes } from "../src/vehicles/cosmetics/trialFinish.ts";
import { prepareAmbulanceSurfaces, shvanAmbulance, vitoAmbulance } from "../src/vehicles/ems/surfaces.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";

const vans = [
  [vitoAmbulance, process.env.AVENSKY_VITO_GLB, ["Body_Body"], "Body", 2],
  [shvanAmbulance, process.env.AVENSKY_SHVAN_GLB, ["Body","Hood","Ambulance_Stuff"], "body", 4],
];

function part(name, material) {
  return Object.assign(new Mesh(new BufferGeometry(),new MeshStandardMaterial({name:material,map:new Texture()})),{name});
}

function verifyPaint(root,id,panels) {
  const originals=new Map();
  root.traverse(m=>{if (m instanceof Mesh) originals.set(m,m.material);});
  for (const finish of Object.keys(finishes)) {
    const undo=applyTrialPaint(root,id,{color:"#1874b1",finish});
    const changed=[...originals].filter(([node,m])=>node.material!==m);
    assert.deepEqual(changed.map(([m])=>m.name).sort(),[...panels].sort());
    for (const [m,source] of changed) {
      const coat=m.material;
      assert.equal(coat.color.getHexString(),"1874b1");
      assert.equal(coat.map,id===vitoAmbulance ? null : source.map);
      assert.deepEqual([coat.roughness,coat.metalness],finishes[finish]);
      const shader={...ShaderLib.standard};
      coat.onBeforeCompile(shader);
      assert.match(shader.fragmentShader,/texture2D\(emsSheet,uvEMS\)/);
      assert.doesNotMatch(shader.fragmentShader,/#include <map_fragment>/);
      assert.match(shader.vertexShader,/emsPanel = position/);
    }
    undo();
    for (const [node,material] of originals) assert.equal(node.material,material);
  }
}

for (const [id,file,panels,paint,windows] of vans) {
  test(id+" repaints only the marked shell, retaining Avensky markings and restoring each finish",()=>{
    const root=new Group();
    root.add(...panels.map(name=>part(name,paint)),part("Reverse","reverse"),part("Windshield","window"),
      part("Wheel_FL_1","rim"),part("Body_glass","glass"),part("Interior","interior"));
    verifyPaint(root,id,panels);
  });

  test(id+" keeps the fitted cab glazing separate from optics, wheel and cabin textures",{skip:!file},async()=>{
    const {scene}=await loadVehicleGeometry(await readFile(file));
    const roots=[scene,new Group()];
    for (const key of ["FL","FR","BL","BR"]) roots[1].add(scene.getObjectByName("Wheel_"+key));
    const before=new Map();
    for (const r of roots) r.traverse(m=>{if (m instanceof Mesh) before.set(m,[m.geometry,m.material]);});
    const restore=prepareAmbulanceSurfaces(id,...roots,scene);
    let panes=0,tires=0,rims=0,mirrors=0;
    for (const [mesh,[g,m]] of before) {
      const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];
      if (mesh.geometry!==g) assert.equal(mesh.geometry.index.count,g.index.count);
      for (const next of mats) {
        if (panels.includes(mesh.name)) {
          assert.notEqual(m,next);
          assert.equal(next.color.getHexString(),"f3f5f7");
          assert.equal(next.customProgramCacheKey(),"avensky-ems-1-"+(id===vitoAmbulance?"vito":"shvan"));
        }
        if (next.userData.cabinWindow) {
          assert.equal(next.map,null);
          assert.ok(next.transparent && !next.depthWrite && next.forceSinglePass);
          assert.ok(!/Headlights_Glass|lens|lightbar/.test(mesh.name));
          panes++;
        }
        if (next.userData.mirrorFace) mirrors++;
        if (next.name==="tire") {
          assert.ok(next.map && next.bumpMap);
          assert.equal(next.map,m.map);
          tires++;
        }
        if (/^Wheel_/.test(mesh.name) && /^(rim|Chrome_Matte)$/.test(next.name)) {
          assert.ok(next.map && next.metalness>.7);
          assert.equal(next.map,m.map);
          rims++;
        }
        if (id===shvanAmbulance && /^(bottom|interior|rim|tire)$/.test(next.name)) {
          assert.ok(next.roughnessMap);
          assert.equal(next.roughnessMap,next.metalnessMap);
          assert.equal(next.roughnessMap,next.bumpMap);
        }
        if (/^(v_interior|interior)$/.test(next.name)) {
          assert.ok(next.map && next.map===m.map && next.emissiveMap===next.map);
        }
      }
    }
    assert.deepEqual([panes,tires,rims],[windows,4,4]);
    if (id===vitoAmbulance) {
      const glass=scene.getObjectByName("Body_glass");
      assert.deepEqual(glass.geometry.groups.map(g=>g.count),[689*3,817*3]);
      assert.ok(glass.material[0].opacity<.15 && !glass.material[0].userData.cabinWindow);
      assert.equal(scene.getObjectByName("Body_Chrome").material.customProgramCacheKey(),"ems-vito-mirrors-1");
    } else {
      assert.equal(mirrors,1);
      const dash=scene.getObjectByName("Interior");
      const old=before.get(dash)[0].attributes.uv;
      const {position,uv}=dash.geometry.attributes;
      let panel=0, cowl=0;
      for (let i=0;i<position.count;i++) {
        if (uv.getX(i)===old.getX(i) && uv.getY(i)===old.getY(i)) continue;
        if (Math.abs(position.getZ(i)-1.6335)<.0002) {
          assert.ok(uv.getY(i)>.92 && uv.getY(i)<1 && uv.getX(i)>.05 && uv.getX(i)<.416);
          panel++;
        } else {
          assert.ok(uv.getY(i)>.37 && uv.getY(i)<.49);
          cowl++;
        }
      }
      assert.equal(panel,15);
      assert.ok(cowl>0);
    }
    verifyPaint(scene,id,panels);
    restore();
    for (const [node,[g,m]] of before) {
      assert.equal(node.material,m);
      assert.equal(node.geometry,g);
    }
  });
}

test("unfitted covers and unrelated vehicles are left alone",()=>{
  const root=new Group(), glass=part("Body_glass","glass"), chrome=part("Body_Chrome","Chrome"), wheel=part("Wheel_FL_tire","tire");
  root.add(glass,chrome,wheel);
  const original=root.children.map(m=>m.material);
  const undo=prepareAmbulanceSurfaces(vitoAmbulance,root);
  assert.equal(glass.material,original[0]);
  assert.equal(chrome.material,original[1]);
  undo();
  prepareAmbulanceSurfaces("other",root)();
  root.children.forEach((m,i)=>assert.equal(m.material,original[i]));
});

test("Avensky graphics stay isolated by van and share a disposable sheet across paint changes",()=>{
  const old = globalThis.document;
  const text=[];
  const context=new Proxy({
    measureText:()=>({width:200,actualBoundingBoxAscent:73}),
    fillText:value=>text.push(value),
  },{get:(target,key)=>target[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>context})};
  function getSheet(coat) {
    const shader={...ShaderLib.standard,uniforms:{}};
    coat.onBeforeCompile(shader);
    return shader.uniforms.emsSheet.value;
  }
  try {
    for (const [id,,panels,paint] of vans) {
      text.length=0;
      const root=new Group(), shell=part(panels[0],paint);
      const original=shell.material;
      root.add(shell);
      const undo=prepareAmbulanceSurfaces(id,root);
      const sheet=getSheet(shell.material);
      const unit=id===vitoAmbulance?"A21":"A92";
      assert.equal(sheet.name,"Avensky EMS "+unit);
      assert.equal(sheet.flipY,false);
      assert.ok(text.includes(unit) && text.includes("AVENSKY EMS") && text.includes("AMBULANCE"));
      assert.ok(!text.some(label=>/112|269|AMBULANTA|FIRST RESPONDER/.test(label)));
      let disposed=0;
      sheet.addEventListener("dispose",()=>disposed++);
      const unpaint=applyTrialPaint(root,id,{color:"#446688",finish:"Satin"});
      assert.equal(getSheet(shell.material),sheet);
      unpaint();
      assert.equal(disposed,0);
      undo();
      assert.equal(shell.material,original);
      assert.equal(disposed,1);
    }
  } finally {
    if (old===undefined) delete globalThis.document;
    else globalThis.document=old;
  }
});
