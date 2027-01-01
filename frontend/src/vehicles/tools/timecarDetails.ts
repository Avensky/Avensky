import {
  BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  type MeshStandardMaterial, type Texture,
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
  [4, ["Grille1ADetails", 2642, 6615, .47, .31]],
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
  [25, ["Grille1ADetails", 2546, 6471, .46, .46]],
  [26, ["InteriorA", 8429, 20949]],
  [27, ["LightEmissiveA", 891, 2970]],
]);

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
    // The vent backing also wraps around the exposed corners beyond
    // the weathered panels. Match the dark steel at those seams.
    if (id === 4) copy.color.set(0x696b7a);
    if (id === 16) conduitFinish(copy);
    if (id === 25) {
      // This secondary atlas carries the worn steel on the rear vents.
      // Resolve coincident faces consistently above the plain backing.
      copy.alphaTest = 0;
      copy.polygonOffset = true;
      copy.polygonOffsetFactor = -1;
      copy.polygonOffsetUnits = -2;
    }
    if (lens) {
      copy.color.set(id === 22 ? 0xdce8ef : id === 23 ? 0xa80d09 : 0xf68310);
      copy.opacity = id === 22 ? .16 : .63;
      copy.transparent = true;
      copy.depthWrite = false;
    }
  }
  const releaseReadouts = id === 26 && source.map ? dashboardReadouts(mesh, source.map) : undefined;
  mesh.material = copy;
  return () => {
    releaseReadouts?.();
    if (mesh.material === copy) mesh.material = source;
    copy.dispose();
  };
}
