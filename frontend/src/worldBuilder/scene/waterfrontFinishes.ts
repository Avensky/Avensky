import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type MeshStandardMaterial } from "three";
import type { LayoutObject, LayoutPart } from "../document/layoutDocument";
import { signedPlaces } from "../generation/waterfrontSigns.ts";

export type WaterfrontFinish = "glass" | "brick" | "stone";
const buildings = new Set<string>(signedPlaces);
const palette = new Map<string, WaterfrontFinish>([
  ...["#466e7d", "#69939a", "#284752", "#3f7580", "#244650", "#66898a"].map(color => [color, "glass"] as const),
  ...["#9c5543", "#b96e4e"].map(color => [color, "brick"] as const),
  ...["#ddd3b9", "#b4a78f", "#f2e4c9", "#d3bea0", "#eadbc3", "#586d79"].map(color => [color, "stone"] as const),
]);
export function waterfrontFinish(item: LayoutObject, part: LayoutPart) {
  if (item.piece === "geo-birch-aquarium") {
    if (part.color === "#345a62") return "glass";
    if (part.color === "#e9d8b5" || part.color === "#d9c9ac" || part.color === "#b8aa93") return "stone";
  }
  if (item.piece === "hillside-villa" && part.color) {
    if (part.color === "#44616a") return "glass";
    if (part.color === item.color || part.color === "#ac9d85" || part.color === "#b4a78f") return "stone";
  }
  return part.color && buildings.has(item.piece) ? palette.get(part.color) : undefined;
}

// Two shared mipmapped tiles. Distances on a wall are in metres, so moving
// or resizing an editor placement preserves brick and limestone course sizes.
const tiles = new Map<string, DataTexture>();
function masonryTile(brick: boolean) {
  const key = brick ? "brick" : "stone";
  const cached = tiles.get(key);
  if (cached) return cached;
  const size = 128, data = new Uint8Array(size * size * 4);
  const width = brick ? 32 : 64, height = brick ? 16 : 32;
  let state = 7231;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const row = Math.floor(y / height), px = (x + row % 2 * width / 2) % size;
    const column = Math.floor(px / width);
    const joint = y % height < (brick ? 2 : 1) || px % width < (brick ? 2 : 1);
    const variation = ((row * 31 + column * 17 + row * column * 3) % 13) / 13;
    const tone = joint ? (brick ? 193 : 184) : 207 + variation * 31 + (state / 4294967296) * 13;
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = tone;
    data[i + 3] = 255;
  }
  const texture = new DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  tiles.set(key, texture);
  return texture;
}

type Compile = MeshStandardMaterial["onBeforeCompile"];
function surface(finish: WaterfrontFinish): Compile {
  return shader => {
    const glass = finish === "glass", brick = finish === "brick";
    shader.vertexShader = "varying vec2 wallMetres; varying vec3 wallReflection;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        mat4 wallMatrix = modelMatrix;
        #ifdef USE_INSTANCING
          wallMatrix *= instanceMatrix;
        #endif
        vec3 span = vec3(length(wallMatrix[0].xyz), length(wallMatrix[1].xyz), length(wallMatrix[2].xyz));
        vec3 localPoint = (position + .5) * span;
        wallMetres = abs(normal.y) > .5 ? localPoint.xz :
          (abs(normal.z) > .5 ? vec2(localPoint.x * normal.z, localPoint.y) : vec2(-localPoint.z * normal.x, localPoint.y));
        ${glass ? `
          vec3 N = normalize(mat3(wallMatrix) * normal);
          vec3 incident = normalize((wallMatrix * vec4(position, 1.)).xyz - cameraPosition);
          wallReflection = reflect(incident, N);
        ` : ""}
      `);
    if (!glass) shader.uniforms.wallMasonry = { value: masonryTile(brick) };
    shader.fragmentShader = "varying vec2 wallMetres; varying vec3 wallReflection; uniform sampler2D wallMasonry;\n" +
      shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        ${glass ? `
          vec2 panes = wallMetres / vec2(1.75, 3.55);
          vec2 cell = floor(panes), p = fract(panes);
          float room = fract(dot(mod(cell, 19.), vec2(.367, .278)));
          vec2 dist = min(p, 1. - p) * vec2(1.75, 3.55);
          float aa = clamp(max(fwidth(wallMetres.x), fwidth(wallMetres.y)), .004, .15);
          float frame = (1. - smoothstep(.016, .028 + aa, min(dist.x, dist.y))) * min(1., .045 / aa);
          vec3 direction = normalize(wallReflection);
          float skyline = .08 * sin(direction.x * 16.) + .045 * sin(direction.z * 30.);
          float sky = smoothstep(skyline - .10, skyline + .18, direction.y);
          vec3 reflection = mix(vec3(.075,.115,.128), vec3(.36,.52,.59), sky);
          reflection += vec3(.12,.105,.083) * (1. - smoothstep(.0,.31,abs(direction.y - skyline)));
          float shade = smoothstep(.78, .84, room) * smoothstep(.46 + .30 * room, .50 + .30 * room, p.y);
          vec3 interior = mix(diffuseColor.rgb * 1.32, vec3(.40,.39,.33), shade * .82);
          diffuseColor.rgb = mix(interior, reflection, .49 + room * .25);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.105,.132,.14), frame);
        ` : `
          float tone = texture2D(wallMasonry, wallMetres / vec2(${brick ? ".92,.60" : "2.4,1.92"})).r;
          diffuseColor.rgb *= (tone * 1.25 - .13);
        `}
      `);
  };
}
export const waterfrontShaders = { glass: surface("glass"), brick: surface("brick"), stone: surface("stone") };
