import { DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial, type Mesh } from "three";
import { applyWindowTone, DEFAULT_WINDOW_TONE } from "../../game/preview/windowTones.ts";

// CityBus01 has a single masked, metallic draw for its 33 window sections.
// The seats, frames, wipers and lamps live on the opaque body draw. Check
// both sides and the windshield in the original centimetre vertex buffer.
export function fitBusGlass(mesh: Mesh) {
  const source = mesh.material, g = mesh.geometry, p = g.attributes.position;
  if (mesh.name !== "CityBus01_CityBus01Glass_0" ||
      !(source instanceof MeshStandardMaterial) || source.name !== "CityBus01Glass" ||
      !source.map || source.alphaTest !== .5 || source.transparent || source.emissiveMap ||
      g.groups.length || p?.count !== 214 || g.index?.count !== 498 ||
      Math.abs(p.getX(0) + 119.9602) > .001 || Math.abs(p.getY(120) + 502.7642) > .001 ||
      Math.abs(p.getX(213) - 136.7768) > .001) return;

  const pane = new MeshPhysicalMaterial({
    name: source.name, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
  });
  pane.userData.cabinWindow = true;
  applyWindowTone([pane], DEFAULT_WINDOW_TONE);
  // Grade the tint per fragment so nearby riders stay visible without
  // changing the owner's exterior tone or updating any materials per frame.
  pane.customProgramCacheKey = () => "city-bus-glass-v1";
  pane.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float nearTint = min(0.24, diffuseColor.a * 0.6);
      diffuseColor.a = mix(nearTint, diffuseColor.a, smoothstep(3.0, 10.0, length(vViewPosition)));
      #include <opaque_fragment>`);
  };
  mesh.material = pane;
  return () => pane.dispose();
}
