import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, MeshStandardMaterial, SkinnedMesh,
  Uint16BufferAttribute, Vector3, type Material, type Object3D,
} from "three";

// Rest-pose pattern in metres. Each row gives height, half-width and front/back depth.
const rows = [
  [.975,.155,.143,.111], [.980,.155,.143,.111], [1.065,.148,.148,.105],
  [1.155,.145,.157,.102], [1.235,.148,.168,.107], [1.287,.155,.170,.104],
  [1.335,.160,.141,.095], [1.373,.172,.108,.086], [1.395,.170,.085,.078],
  [1.417,.087,.071,.059], [1.431,.060,.057,.050],
];
const segments = 40;

/** One continuous crew neck, torso and two short sleeves. The picture uses the actor's skin weights. */
function teeGeometry(donors: SkinnedMesh[], female: boolean) {
  const vertices: Vector3[] = [], indices: number[] = [];
  const at = (row: number, segment: number) => row * segments + segment % segments;
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a,b,d,b,c,d);
  for (const [i, [y,width,front,back]] of rows.entries()) {
    for (let j = 0; j < segments; j++) {
      const angle = 2 * Math.PI * j / segments, z = Math.cos(angle);
      const neck = i >= rows.length - 2 ? .022 * Math.max(0,z) : 0;
      vertices.push(new Vector3(width * Math.sin(angle), y - neck, z * (z > 0 ? front : back)));
      const armhole = i >= 4 && i < 8 && (j >= 6 && j < 14 || j >= 26 && j < 34);
      if (i < rows.length - 1 && !armhole) quad(at(i,j),at(i,j+1),at(i+1,j+1),at(i+1,j));
    }
  }
  for (const [start, side] of [[6,1],[26,-1]]) {
    const hole: number[] = [];
    for (let j = start; j < start + 8; j++) hole.push(at(4,j));
    for (let i = 4; i < 8; i++) hole.push(at(i,start+8));
    for (let j = start+8; j > start; j--) hole.push(at(8,j));
    for (let i = 8; i > 4; i--) hole.push(at(i,start));
    const cuff = vertices.length;
    for (const index of hole) {
      const p = vertices[index], rise = p.y - 1.315;
      vertices.push(new Vector3(side * (.220 + .40*rise), 1.257 + .68*rise, .015 + .94*p.z));
    }
    hole.forEach((index, j) => {
      const next = (j+1)%hole.length;
      quad(index,hole[next],cuff+next,cuff+j);
    });
  }
  const positions: number[] = [], joints: number[] = [], weights: number[] = [];
  const buckets = new Map<number, { mesh: SkinnedMesh; i: number; p: Vector3 }[]>();
  for (const mesh of donors) {
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const p = new Vector3().fromBufferAttribute(pos, i);
      if (p.y < .91 || p.y > 1.68 || Math.abs(p.x) > .36) continue;
      const key = Math.floor(p.y * 25);
      let bin = buckets.get(key);
      if (!bin) buckets.set(key, bin = []);
      bin.push({ mesh, i, p });
    }
  }
  for (const p of vertices) {
    if (!female) p.set(1.16*p.x, p.y+.158, 1.09*p.z+.012);
    positions.push(p.x,p.y,p.z);
    let distance = Infinity, closest: { mesh: SkinnedMesh; i: number } | undefined;
    const row = Math.floor(p.y * 25);
    for (let j = row-2; j <= row+2; j++) for (const sample of buckets.get(j) ?? []) {
      const d = p.distanceToSquared(sample.p);
      if (d < distance) { closest = sample; distance = d; }
    }
    if (!closest) { joints.push(0,0,0,0); weights.push(1,0,0,0); continue; }
    const { mesh, i } = closest;
    for (let j=0; j<4; j++) {
      joints.push(mesh.geometry.getAttribute("skinIndex").getComponent(i,j));
      weights.push(mesh.geometry.getAttribute("skinWeight").getComponent(i,j));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions,3));
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(joints,4));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(weights,4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function dressHairPortrait(root: Object3D, female: boolean) {
  const skin: SkinnedMesh[] = [], donors: SkinnedMesh[] = [];
  const originals = new Map<SkinnedMesh, SkinnedMesh["material"]>();
  const owned = new Set<MeshStandardMaterial>();
  root.traverse(part => {
    if (/^(CLOTH_|ACC_)/.test(part.name) && part.name !== "ACC_HAT") part.visible = false;
    const body = /^(BODY_WARDROBE$|BODY_OUTFIT_CUT$|BODY_REGION_)/.test(part.name);
    if (body || !female && part.name === "CLOTH_TOP_COAT") part.traverse(child => {
      if (!(child instanceof SkinnedMesh)) return;
      donors.push(child);
      if (body) skin.push(child);
    });
  });
  const actor = skin[0];
  if (!actor) return () => {};
  const cotton = new MeshStandardMaterial({ color: 0xf1f0ed, roughness: .94, side: DoubleSide });
  const shirt = actor.clone(false);
  shirt.name = "Studio crew-neck tee";
  shirt.geometry = teeGeometry(donors, female);
  shirt.material = cotton;
  shirt.visible = true;
  shirt.frustumCulled = false;
  actor.parent?.add(shirt);
  owned.add(cotton);
  for (const body of skin) {
    body.visible = true;
    originals.set(body, body.material);
    const copySkin = (material: Material) => {
      const copy = material.clone() as MeshStandardMaterial;
      copy.onBeforeCompile = shader => {
        shader.vertexShader = "varying vec3 vStudioRest;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", "#include <begin_vertex>\nvStudioRest = position;");
        shader.fragmentShader = "varying vec3 vStudioRest;\n" + shader.fragmentShader.replace(
          "#include <color_fragment>", `#include <color_fragment>
          vec3 p = vStudioRest - vec3(0., ${female ? "0." : ".158"}, 0.);
          if (abs(p.x) < .15 && p.y > .985 && p.y < 1.36) discard;
          if (abs(p.x) < .23 && p.y < 1.02) diffuseColor.rgb = vec3(.075,.079,.084);`);
      };
      owned.add(copy);
      return copy;
    };
    body.material = Array.isArray(body.material) ? body.material.map(copySkin) : copySkin(body.material);
  }
  return () => {
    shirt.removeFromParent();
    shirt.geometry.dispose();
    originals.forEach((original, body) => { body.material = original; });
    owned.forEach(material => material.dispose());
  };
}
