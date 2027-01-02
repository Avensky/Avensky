import { Mesh, MeshStandardMaterial, Vector2, type Object3D } from "three";

// Strand Rescue 08 packs its gear by material. Counts are vertices, indices,
// board + paddle indices, then can + tow line indices in the released GLB.
const fittings = [
  ["Anodized | black",   3627,  8376,   276,  1824],
  ["Powder coat | gunmetal", 3329, 8460,  0,     0],
  ["Alloy | satin",      2174,  4512,  1128,     0],
  ["Vermilion polymer",  9278, 39324, 22644, 12984],
  ["Ivory composite",    7366, 37212, 10932, 24432],
  ["High visibility vinyl", 2288, 9180, 7896,  720],
  ["Marine blue EVA",    2375,  6000,  5436,     0],
  ["Amber | optic",      2325,  5640,     0,     0],
  ["Amber | lens",       9774, 18048,     0,     0],
] as const;

const mounted = new WeakSet<Object3D>();

// The original eight emitters, two end caps and 32 prisms already span
// both banks. Drive their two existing draws without adding light meshes.
function beacon(source: MeshStandardMaterial, banks: Vector2) {
  const material = source.clone(), key = source.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|strand-amber";
  material.onBeforeCompile = function (shader, renderer) {
    source.onBeforeCompile.call(this, shader, renderer);
    shader.uniforms.strandBanks = { value: banks };
    shader.vertexShader = "varying float strandRight;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        strandRight = step(0.0, position.x);
      `);
    shader.fragmentShader = "uniform vec2 strandBanks;\nvarying float strandRight;\n" +
      shader.fragmentShader.replace("#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        float strandPower = mix(strandBanks.x, strandBanks.y, strandRight);
        totalEmissiveRadiance *= strandPower;
        diffuseColor.rgb *= mix(0.3, 1.0, strandPower);
      `);
  };
  return material;
}

export function mountLifeguardKit(root: Object3D, parts = { board: true, cans: true }) {
  const rack = root.getObjectByName("StrandRescue_Hardware");
  if (!rack || mounted.has(rack) || rack.parent?.name !== "Avensky_Strand_Rescue" ||
      rack.children.length !== fittings.length) return;
  const apply: (() => void)[] = [], restore: (() => void)[] = [];
  const banks = new Vector2();
  for (const [slot, [name, vertices, indices, board, cans]] of fittings.entries()) {
    const mesh = rack.children[slot];
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) ||
        mesh.material.name !== name) return;
    const geometry = mesh.geometry, { index, attributes: { position } } = geometry;
    if (position?.count !== vertices || index?.count !== indices) return;
    if (name === "Amber | optic" || name === "Amber | lens") {
      const original = mesh.material;
      apply.push(() => {
        const local = beacon(original, banks);
        mesh.material = local;
        restore.push(() => {
          if (mesh.material === local) mesh.material = original;
          local.dispose();
        });
      });
      continue;
    }
    if ((!board || parts.board) && (!cans || parts.cans)) continue;

    // Work in unscaled GLB metres. Stay below the curved board nose
    // (1.9996 m) and outside the rack end plugs when selecting webbing.
    const labels = new Uint8Array(vertices);
    for (let i = 0; i < vertices; ++i) {
      const x = Math.abs(position.getX(i)), y = position.getY(i), z = position.getZ(i);
      if (y > 1.985 && x < .7) labels[i] = 1;
      else if (y > 1.45 && y < 1.985 && x > .7 && z > -1.8 && z < -.6) labels[i] = 2;
    }
    const keep: number[] = [];
    let boardCount = 0, canCount = 0;
    for (let i = 0; i < indices; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      const part = labels[a];
      if (part === undefined || labels[b] !== part || labels[c] !== part) return;
      if (part === 1) boardCount += 3;
      if (part === 2) canCount += 3;
      if ((part !== 1 || parts.board) && (part !== 2 || parts.cans)) keep.push(a, b, c);
    }
    if (boardCount !== board || canCount !== cans) return;
    apply.push(() => {
      const local = geometry.clone().setIndex(keep);
      mesh.geometry = local;
      restore.push(() => {
        if (mesh.geometry === local) mesh.geometry = geometry;
        local.dispose();
      });
    });
  }

  // Only commit after the complete donor passes its checks.
  mounted.add(rack);
  for (const install of apply) install();
  return {
    update(time: number, on: boolean, reduced: boolean) {
      const pulse = reduced || !on ? 0 : Math.cos(time * (2 * Math.PI / 1.4));
      if (!on) banks.set(0, 0);
      else if (reduced) banks.set(.72, .72);
      else banks.set(((1 + pulse) / 2) ** 2, ((1 - pulse) / 2) ** 2);
      return on && !reduced;
    },
    dispose() {
      if (!restore.length) return;
      for (const reset of restore.splice(0)) reset();
      mounted.delete(rack);
    },
  };
}
