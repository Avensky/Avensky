import type { Mesh, MeshStandardMaterial } from "three";
import { lampHardware } from "./lampHardware.ts";
import { withReflector } from "./lampReflector.ts";

// The Spec C shares one light atlas with the front lamps and auxiliary pods.
// The rear UVs count up from the bottom of that atlas in both releases.
export function wrxRallyOptic(mesh: Mesh, m: MeshStandardMaterial): MeshStandardMaterial | undefined {
  const { position, uv } = mesh.geometry.attributes;
  const count = mesh.geometry.index?.count;
  if (m.name === "mat_9" && /^x0_light_glass_b[lr]$/.test(mesh.name) &&
      position?.count === 211 && count === 696) return lampHardware(mesh, m.name, "clear");
  if (m.name !== "mat_3") return;
  const housing = /^x0_light_pod_b[lr]$/.test(mesh.name) && position?.count === 456 && count === 1251;
  const upper = /^x0_light_rev_pod_b[lr]$/.test(mesh.name) && position?.count === 135 && count === 366;
  const lower = /^x0_light_combi_pod_b[lr]$/.test(mesh.name) && position?.count === 94 && count === 276;
  if (!housing && !upper && !lower) return;

  const insert = lampHardware(mesh, m.name, upper ? "reflector" : "tail");
  const image = m.map?.image as { width?: number; height?: number } | undefined;
  if (!m.map || image?.width !== 512 || image.height !== 512 || uv?.count !== position.count) return insert;
  insert.map = m.map;
  insert.color.setHex(0xffffff);
  insert.metalness = upper ? .42 : .18;
  const prepare = insert.onBeforeCompile;
  insert.customProgramCacheKey = () => housing ? "spec-c-housing-v1" : "spec-c-bulbs-v1";
  insert.onBeforeCompile = function (shader, renderer) {
    prepare.call(this, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
      vMapUv.y = 1. - vMapUv.y;`);
    // Only the red prismatic tile between the round inner lens and the
    // low stop returns incident headlight energy. Neither bulb is on it.
    if (housing) shader.fragmentShader = withReflector(shader.fragmentShader,
      "step(.74, vMapUv.x) * step(.795, vMapUv.y)");
  };
  return insert;
}
