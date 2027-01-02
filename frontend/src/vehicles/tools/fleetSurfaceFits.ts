import { InstancedMesh, Mesh, MeshStandardMaterial, SkinnedMesh, type Object3D } from "three";
import { fitCargoLiner, type LinerFit } from "./cargoLiner.ts";
import { applyFleetCoverage } from "./fleetMaterialLibrary.ts";

type Coverage = "solid" | "cutout";
type Binding = { mesh:string; slot:string; liner:LinerFit } | { slot:string; coverage:Coverage };

// Add verified material bindings here. Only mixed material slots need face
// regions. A paint or cutout slot needs no model-specific rendering code.
const raptorDeck = [[9707,10215],[10321,10417],[10477,10593],[10597,10873],[10885,11385],[11535,12643],[13396,13436],[34650,34708],[34729,34741],[34751,34757],[34759,34830],[34848,34940],[34958,34961]] as const;
const bindings:Record<string,readonly Binding[]> = {
  "review-f450-platinum":[
    {mesh:"F450_Trim",slot:"F450_Trim",liner:{
      vertices:1433,indices:5430,fingerprint:1342629901,floor:0.957,pitch:0.082,
      faces:[[46,85],[124,134],[138,178],[206,259],[295,311],[328,330],
        [414,424],[446,491],[497,640],[648,652],[708,844],[848,860],
        [868,908],[926,956],[970,981],[986,1020],[1030,1098],[1123,1134],
        [1153,1175],[1183,1188],[1785,1807],[1809,1810]],
    }},
  ],
  // The ribbed bed shares the body paint at both distances. Keep the
  // separate tailgate, latch hardware and outer fenders on their own finish.
  "review-cars3-2021-ram-1500-trx":[
    {mesh:"TRX_Body",slot:"TRX_Paint",liner:{
      vertices:13549,indices:53556,fingerprint:2437216662,floor:.918,pitch:0,
      faces:[[14427,14479],[14505,15218],[15234,15262],[15288,15458],
        [15543,16051],[16056,16693],[16709,16790]],
    }},
    {mesh:"TRX_Body",slot:"TRX_Paint",liner:{
      vertices:5380,indices:16959,fingerprint:1790299605,floor:.918,pitch:0,
      faces:[[4383,4407],[4424,4753],[4765,4775],[4792,4875],
        [4892,5138],[5140,5414],[5426,5455]],
    }},
  ],
  "review-colorado-z71":[
    {mesh:"Colorado_Trim",slot:"Colorado_Trim",liner:{
      vertices:3263,indices:11520,fingerprint:1286379256,floor:0.956,pitch:0.074,
      faces:[[765,874],[951,953],[982,1030],[1098,1184],[1414,1418],[1434,1436],
        [1455,1457],[1533,1559],[2067,2075],[2194,2254],[2276,2315],[2327,2333],
        [2369,2373],[2413,2606],[2999,3040],[3712,3717],[3718,3721],[3726,3729],
        [3730,3735],[3793,3799]],
    }},
  ],
  "review-lightbody-85":[
    {mesh:"LB85_Cab_Trim",slot:"Trim",liner:{
      vertices:7466,indices:21231,fingerprint:2667861854,floor:0.708,pitch:0.077,
      faces:[[452,580],[877,1004],[2318,2339],[2343,2345],[3696,3717],[3721,3723],
        [6453,7077]],
    }},
  ],
  "review-cars3-ford-f-150-raptor":[
    {mesh:"F150_Graphite",slot:"Graphite",liner:{
      vertices:67722,indices:195867,fingerprint:3647419386,floor:0.826,pitch:0,
      faces:raptorDeck,
    }},
  ],
  "review-f150-raptor-crew":[
    {mesh:"F150_Graphite",slot:"Graphite",liner:{
      vertices:67873,indices:197391,fingerprint:2958390423,floor:0.826,pitch:0,
      faces:raptorDeck,
    }},
    {mesh:"F150_Graphite",slot:"Graphite",liner:{
      vertices:39671,indices:79227,fingerprint:2083759869,floor:0.826,pitch:0,
      faces:[[3251,3468],[3544,3576],[3602,3879],[3947,4291],[4582,4588],[13343,13363]],
    }},
  ],
  "review-kawasaki-ninja-cyberpunk":[
    {slot:"1002",coverage:"cutout"}, {slot:"1003",coverage:"solid"},
  ],
};

export function fitFleetSurfaces(id:string,roots:readonly Object3D[]) {
  if (!Object.hasOwn(bindings,id)) return;
  const profile=bindings[id];
  const undo:(()=>void)[]=[];
  const seen=new Set<Mesh>();
  for (const root of roots) root.traverse(mesh=>{
    if (!(mesh instanceof Mesh) || mesh instanceof SkinnedMesh || mesh instanceof InstancedMesh || seen.has(mesh)) return;
    const source=mesh.material;
    if (!(source instanceof MeshStandardMaterial)) return;
    const fit=profile.find(b=>b.slot===source.name && ("coverage" in b ||
      (b.mesh===mesh.name && b.liner.vertices===mesh.geometry.attributes.position?.count)));
    if (!fit) return;
    seen.add(mesh);
    if ("liner" in fit) {
      const coated=fitCargoLiner(source,mesh.geometry,fit.liner);
      if (!coated) return;
      mesh.material=coated.material;
      undo.push(()=>{
        if (mesh.material===coated.material) mesh.material=source;
        coated.release();
      });
    } else {
      const material=source.clone();
      material.onBeforeCompile=source.onBeforeCompile;
      material.customProgramCacheKey=source.customProgramCacheKey;
      applyFleetCoverage(material,fit.coverage);
      mesh.material=material;
      undo.push(()=>{
        if (mesh.material===material) mesh.material=source;
        material.dispose();
      });
    }
  });
  return ()=>{ for (const release of undo.splice(0)) release(); };
}
