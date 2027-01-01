import { fitTimecarAmber, fitTimecarLamps } from "./timecarLamps.ts";
import { fitTimecarFrontGrille, fitTimecarFrontIntake } from "./timecarFrontGrille.ts";
import {
  BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, type Texture,
} from "three";

// The two net sheets cover finished tubes and controls. Two more passes
// draw opaque RGB copies of the same equipment over the base atlases. Keep
// their indices available to the steering and gullwing splits, but let only
// the detailed base surfaces write depth. Leave the lower radiator intact.
const slots = new Map<number, [string, number, number, number?, number?]>([
  // slot, vertices, indices, roughness and metalness. Omit both for overlays.
  [1, ["Base", 592, 1422, .72, .04]],
  [2, ["Coloured", 15957, 28500, .51, .19]],
  [3, ["EngineA", 26314, 50316, .43, .45]],
  [4, ["Grille1ADetails", 2642, 6615, .42, .58]],
  [5, ["Grille2ADetails", 442, 1500, .38, .48]],
  [6, ["GrilleAlpha6A", 8, 18, .59, .17]],
  [7, ["GrilleAlpha7A", 227, 507]],
  [8, ["GrilleAlpha8A", 10, 24]],
  [9, ["GrilleNoAlpha1A", 57, 168, .5, .27]],
  [10, ["GrilleNoAlpha2A", 74, 243, .5, .27]],
  [11, ["GrilleNoAlpha3A", 213, 858, .5, .27]],
  [12, ["GrilleNoAlpha4A", 72, 192, .5, .27]],
  [13, ["GrilleNoAlpha5A", 4, 6, .5, .27]],
  [14, ["GrilleNoAlpha9A", 12447, 24147, .48, .21]],
  [15, ["InteriorA", 9314, 22314, .71, .025]],
  [16, ["LightA", 887, 2973, .29, .32]],
  [20, ["TexturedA", 2463, 5724, .57, .07]],
  [22, ["light_glass", 231, 723, .12, 0]],
  [23, ["red_glas", 144, 540, .18, 0]],
  [24, ["orange_glass", 104, 336, .17, 0]],
  [25, ["Grille1ADetails", 2546, 6471]],
  [26, ["InteriorA", 8429, 20949]],
  [27, ["LightEmissiveA", 891, 2970]],
]);

// The second atlas is a second drawing of the entire exhaust assembly.
// Most faces are coincident, but a different triangulation across the
// shrouds also crosses the backing. A depth bias cannot put these in order.
// Match both siblings before retiring either layer on a revised export.
function pairedExhaust(mesh: Mesh) {
  return [4, 25].every(id => {
    const part = mesh.parent?.children.find(child => child.name === "Mesh046_" + id);
    const [, vertices, indices] = slots.get(id)!;
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial) ||
        (!part.material.map && !part.material.userData.timecarDetail) || part.geometry.index?.count !== indices ||
        part.material.name !== (id === 4 ? "Time:" : "map2:") + "BTTF_TimeMachine1_1985Grille1ADetails_Material1") return false;
    const p = part.geometry.attributes.position;
    return p?.count === vertices && Math.abs(p.getX(1900) + .4894) < .0001 &&
      Math.abs(p.getY(1900) - .35058) < .0001 && Math.abs(p.getZ(1900) + 2.04476) < .0001;
  });
}

// The thicker base mesh already contains the bevels, six baffles and two
// splitters. Shade the folded sheets face by face. The old atlas normals
// roll around tight folds and some even point through the opposite face.
function exhaustSteel(material: MeshStandardMaterial) {
  material.map = null;
  material.normalMap = null;
  material.flatShading = true;
  material.color.set(0x84919b);
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|timecar-exhaust";
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    shader.vertexShader = "varying vec3 exhaustPoint;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n exhaustPoint=position;");
    shader.fragmentShader = "varying vec3 exhaustPoint;\n" + shader.fragmentShader.replace(
      "#include <lights_physical_fragment>", `{
        // Brush along the car. Filter the grain at distance. The heat tint,
        // folded lip and soot all follow the raked mouth in local metres.
        float x=abs(exhaustPoint.x), y=exhaustPoint.y, z=-exhaustPoint.z;
        float depth=z+.236*y+.045*(x-.35);
        float brush=(x+y)*3010.;
        float lines=(.07*sin(brush)+.04*sin(brush*.619+z*24.))*
          (1.-smoothstep(.65,3.,fwidth(brush)));
        if (depth>1.50 && x>.17 && x<.51) {
          float mouth=depth-2.20;
          float heat=smoothstep(-.19,-.025,mouth);
          float lip=1.-smoothstep(.003,.009,abs(mouth));
          float baffle=smoothstep(.005,.014,mouth);
          float cool=1.-smoothstep(.018,.092,abs(mouth+.078));
          vec3 steel=mix(vec3(.17,.20,.235),vec3(.125,.135,.17),heat);
          steel+=cool*vec3(.005,.018,.048);
          steel=mix(steel,vec3(.39,.42,.44),.74*lip);
          steel=mix(steel,vec3(.225,.245,.255),baffle);
          // Recess the vane roots into shadow while leaving their lips bright.
          float inside=smoothstep(.212,.235,x)*(1.-smoothstep(.464,.49,x));
          float shade=mix(.32,1.,smoothstep(-.111,.012,mouth));
          diffuseColor.rgb=steel*(1.+lines)*mix(1.,shade,inside);
          roughnessFactor=.43+.06*heat-.16*lip-.09*baffle+lines*.45;
          totalEmissiveRadiance+=diffuseColor.rgb*.065;
        }
      }
      #include <lights_physical_fragment>
      `);
  };
}

// Close both hollow ducts behind the vanes with one recessed perforated
// liner. The edges sit inside the folded walls, clear of the outer shell.
function exhaustCores(shell: Mesh) {
  const geometry = new BufferGeometry();
  const points: number[] = [];
  for (const side of [1, -1]) {
    points.push(side * .20402, .218, -1.91, side * .4885, .218, -1.91,
      side * .489, .491, -1.91, side * .20947, .484, -1.91);
  }
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]);
  geometry.computeVertexNormals();
  const material = new MeshStandardMaterial({ color: 0x455362, roughness: .64, metalness: .36 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 coreGrid;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n coreGrid=position.xy*83.;");
    shader.fragmentShader = "varying vec2 coreGrid;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>", `#include <color_fragment>
      {
        vec2 cell=coreGrid;
        float blur=max(fwidth(cell.x),fwidth(cell.y));
        cell.x+=.5*mod(floor(cell.y),2.);
        float hole=1.-smoothstep(.22,.38,length(fract(cell)-.5));
        diffuseColor.rgb*=mix(1.-.83*hole,.76,smoothstep(.14,.58,blur));
      }`);
  };
  const cores = new Mesh(geometry, material);
  cores.name = "timecar-exhaust-cores";
  shell.add(cores);
  return () => {
    cores.removeFromParent();
    geometry.dispose();
    material.dispose();
  };
}

// Keep the six blue sleeves on the actual tubes. Test UVs at vertices so
// unrelated faces spanning the same part of the atlas keep their own map.
function conduitFinish(material: MeshStandardMaterial) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|timecar-conduits";
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer);
    shader.vertexShader = "varying float conduit;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `
        #include <begin_vertex>
        conduit = float(uv.x>.9033 && uv.x<.9332 && uv.y>.669 && uv.y<.7063);
      `);
    shader.fragmentShader = "varying float conduit;\n" + shader.fragmentShader.replace(
      "#include <lights_physical_fragment>", `
        if(conduit>.5){
          diffuseColor.rgb=vec3(.052,.22,.38)*(.62+.5*diffuseColor.b);
          totalEmissiveRadiance+=vec3(.014,.085,.18);
          roughnessFactor=.33;
          metalnessFactor=.12;
        }
        #include <lights_physical_fragment>
      `);
  };
}

// The interior overlay's blank pixels otherwise darken the whole cabin.
// Reuse just the fifteen clock windows and the two dashboard digits. Keep
// the parent geometry intact for the steering and gullwing partitions.
function dashboardReadouts(mesh: Mesh, map: Texture) {
  const { index, attributes: { position: p, uv } } = mesh.geometry;
  if (!index || !uv || uv.count !== p.count) return;
  const points: number[] = [], coords: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i+1), c = index.getX(i+2);
    if (p.getZ(a) < .35 || p.getZ(a) > .43) continue;
    const area = (uv.getX(b)-uv.getX(a))*(uv.getY(c)-uv.getY(a)) -
      (uv.getX(c)-uv.getX(a))*(uv.getY(b)-uv.getY(a));
    if (Math.abs(area) < .009 || ![a,b,c].every(v => p.getZ(v) > .35 && p.getZ(v) < .43 &&
        Math.abs(p.getX(v)) < .315 && p.getY(v) > .018 && p.getY(v) < .21)) continue;
    for (const v of [a,b,c]) {
      points.push(p.getX(v),p.getY(v),p.getZ(v));
      coords.push(uv.getX(v),uv.getY(v));
    }
  }
  if (points.length !== 17*18) return;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(coords, 2));
  const display = new Mesh(geometry, new MeshBasicMaterial({
    map, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  }));
  display.name = "timecar-readouts";
  mesh.add(display);
  return () => {
    display.removeFromParent();
    display.geometry.dispose();
    display.material.dispose();
  };
}

export function fitTimecarDetail(mesh: Mesh, source: MeshStandardMaterial) {
  if (!mesh.name.startsWith("Mesh046_") || source.userData.timecarDetail) return;
  const id = Number(mesh.name.slice(8)), slot = slots.get(id);
  if (!slot || mesh.name !== "Mesh046_" + id) return;
  const [name, vertices, indices, roughness, metalness] = slot;
  const lens = id >= 22 && id <= 24;
  const expected = lens ? name : (id >= 25 ? "map2:" : "Time:") + "BTTF_TimeMachine1_1985" + name + "_Material1";
  if (source.name !== expected || mesh.geometry.attributes.position?.count !== vertices ||
      mesh.geometry.index?.count !== indices || (id !== 1 && !lens && !source.map)) return;
  if ((id === 4 || id === 25) && !pairedExhaust(mesh)) return;
  const copy = source.clone();
  copy.onBeforeCompile = source.onBeforeCompile;
  copy.customProgramCacheKey = source.customProgramCacheKey;
  copy.userData.timecarDetail = true;
  if (roughness === undefined || metalness === undefined) {
    copy.visible = false;
  } else {
    copy.roughness = roughness;
    copy.metalness = metalness;
    if (copy instanceof MeshPhysicalMaterial) {
      copy.specularColor.set(0xffffff);
      copy.transmission = 0;
    }
    if (id === 1) copy.color.set(0x171a1c);
    if (id === 4) exhaustSteel(copy);
    if (id === 6) fitTimecarFrontIntake(mesh, copy);
    if (id === 16) conduitFinish(copy);
    if (id === 2 || id === 16) fitTimecarLamps(copy, id === 2);
    if (lens) {
      copy.userData.opticalCover = true;
      copy.flatShading = true;
      if (id === 24) fitTimecarAmber(copy);
      copy.color.set(id === 22 ? 0xdce8ef : id === 23 ? 0xa80d09 : 0xf68310);
      copy.opacity = id === 22 ? .085 : .26;
      copy.transparent = true;
      copy.depthWrite = false;
    }
  }
  const releaseDetail = id === 2 ? fitTimecarFrontGrille(mesh)
    : id === 4 ? exhaustCores(mesh)
    : id === 26 && source.map ? dashboardReadouts(mesh, source.map) : undefined;
  mesh.material = copy;
  return () => {
    releaseDetail?.();
    if (mesh.material === copy) mesh.material = source;
    copy.dispose();
  };
}
