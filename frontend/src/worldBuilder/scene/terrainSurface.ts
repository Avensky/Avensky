import { useEffect, useMemo } from "react";
import { BufferGeometry, Color, Float32BufferAttribute, type DataTexture, type MeshStandardMaterial, Vector3 } from "three";
import { cloudNoise } from "../../world/cloudNoise.ts";
import type { LayoutObject } from "../document/layoutDocument.ts";
import { terrainIndices } from "../document/terrainGrid.ts";
import { coastalPaintedRoad } from "./coastalRoadPaint.ts";
import { pavementCoordinates } from "./southBaySurface.ts";

type Soil = "grass" | "dirt" | "sand" | "mud";

// The scenery:2 river has two additional shallow samples on each bank.
// Legacy drafts and all other terrain retain their existing finish.
export const riverBankSurface = (item:LayoutObject) => item.piece === "terrain-grid" &&
  item.terrain?.columns === 33 && /(?:^|-)vale-sector-\d+$/.test(item.id);

export function naturalSurface(item: LayoutObject): Soil | undefined {
  if (item.piece !== "terrain-grid" || !item.terrain) return;
  const { surface } = item.terrain;
  if (surface === "grass" || surface === "dirt" || surface === "sand" || surface === "mud") return surface;
  // The original Summit Crossing didn't label the strip over the bore.
  if (!surface && item.id === "mountain-cover") return item.color === "#ae7d58" ? "dirt" : "grass";
}

// Share one 64 KiB repeating, mipmapped height field across all the visible
// patches. It is unrelated to weather time and needs no per-frame updates.
export function useTerrainField(enabled: boolean) {
  const field = useMemo(() => enabled ? cloudNoise() : null, [enabled]);
  useEffect(() => () => field?.dispose(), [field]);
  return field;
}

// The trail and its banks share samples. Match a point at the middle of
// either edge, away from intersections, to pick up the adjacent paint.
function shoulderColors(trail: LayoutObject, neighbours: LayoutObject[]) {
  const up = new Vector3(0,1,0);
  const world = (item: LayoutObject, i: number) => new Vector3(...item.terrain!.points[i])
    .multiply(new Vector3(...item.size)).applyAxisAngle(up, item.yaw * Math.PI / 180)
    .add(new Vector3(...item.position));
  const mid = Math.floor(trail.terrain!.points.length / 6) * 3;
  const edges = [world(trail, mid), world(trail, mid + 2)];
  const empty = [0,0,0,0], colors = [empty, empty, empty];
  for (const bank of neighbours) {
    const soil = naturalSurface(bank);
    if (!soil || bank.terrain?.trail) continue;
    const {columns, points} = bank.terrain!;
    const radius = .5 * Math.hypot(bank.size[0], bank.size[2]) + .01;
    if (!edges.some(p => Math.hypot(p.x-bank.position[0], p.z-bank.position[2]) <= radius)) continue;
    for (let i = 0; i < points.length; i += columns) {
      for (const j of [i, i + columns - 1]) {
        const point = world(bank, j);
        const side = edges.findIndex(p => p.distanceToSquared(point) < .0001);
        if (side >= 0) colors[side*2] = [...new Color(bank.color).toArray(), soil === "grass" ? -1 : 1];
      }
    }
  }
  return colors;
}

export function terrainGeometry(item: LayoutObject, mode: "asphalt" | "concrete" | "plain" | "soil" | "tracks", neighbours: LayoutObject[] = []) {
  const grid = item.terrain!, mesh = new BufferGeometry();
  // Compute slope in metres before normalization for the editor transform.
  const positions = new Float32BufferAttribute(grid.points.flatMap(p => p.map((v,i) => v * item.size[i])), 3);
  mesh.setAttribute("position", positions);
  mesh.setIndex(terrainIndices(grid));
  mesh.computeVertexNormals();
  const bankHeights=riverBankSurface(item) ? grid.points.map((p,i)=>{
    const shore=grid.points[Math.floor(i/grid.columns)*grid.columns+13];
    return (p[1]-shore[1])*item.size[1];
  }) : null;
  if (bankHeights) mesh.setAttribute("riverBankHeight",new Float32BufferAttribute(bankHeights,1));
  if (mode === "asphalt" && (grid.columns === 2 || grid.columns === 4)) {
    // Distances to both banks interpolate across each pair on a curved road.
    const banks = [];
    for (let left = 0; left < positions.count; left += grid.columns) {
      const right = left + grid.columns - 1;
      for(let point=left;point<=right;point++) {
        const distance = (other:number) => Math.hypot(positions.getX(other)-positions.getX(point),positions.getZ(other)-positions.getZ(point));
        banks.push(distance(left),distance(right));
      }
    }
    mesh.setAttribute("streetBanks", new Float32BufferAttribute(banks,2));
    if (coastalPaintedRoad(item)) mesh.setAttribute("coastalStripeBanks", new Float32BufferAttribute(banks,2));
    pavementCoordinates(mesh,item);
  } else if (mode === "concrete") {
    // Signed distances interpolate linearly over each trapezoid, so the
    // curb retains its width on the slanted side and after a resize.
    const points=grid.points.map(([x,,z])=>[x*item.size[0],z*item.size[2]]);
    const edges=points.flatMap(([x,z])=>[[0,2],[0,1],[1,3],[2,3]].map(([i,j])=>{
      const [a,b]=points[i],[c,d]=points[j];
      return Math.abs((x-a)*(d-b)-(z-b)*(c-a))/Math.max(.001,Math.hypot(c-a,d-b));
    }));
    mesh.setAttribute("walkEdges",new Float32BufferAttribute(edges,4));
  } else if (mode === "tracks") {
    // Signed distance to the center of each three-point cross section.
    // Track spacing stays in metres when the route bends or is resized.
    const paint = shoulderColors(item, neighbours);
    mesh.setAttribute("bankColor", new Float32BufferAttribute(grid.points.flatMap((_, i) => paint[i % 3]), 4));
    mesh.setAttribute("crossTrack", new Float32BufferAttribute(grid.points.map((_, i) => {
      const side = i%3 - 1, mid = i-side;
      return side * Math.hypot(positions.getX(i)-positions.getX(mid), positions.getZ(i)-positions.getZ(mid));
    }), 1));
  } else if (mode === "plain" && item.piece === "terrain-grid") {
    const color = new Color(item.color), stone = new Color("#777972"), tint = new Color();
    const colors: number[] = [];
    grid.points.forEach(([x,y,z],i) => {
      const slope = Math.abs(mesh.attributes.normal.getY(i));
      const steep = Math.min(1, Math.max(0,(.86-slope)*4));
      const grain = Math.sin(117*x+19*y+76*z)*.09 + Math.cos(61*z-51*y)*.065;
      tint.copy(color).lerp(stone,steep);
      if (bankHeights) {
        const height=bankHeights[i], mask=1-Math.min(1,Math.max(0,(height-.6)/2));
        const shore=new Color("#a79570").lerp(stone,.5+.28*Math.sin(z*25+x*14));
        shore.multiplyScalar(height<.15 ? .64:1);
        tint.lerp(shore,mask);
      }
      tint.multiplyScalar(.95+grain);
      colors.push(tint.r,tint.g,tint.b);
    });
    mesh.setAttribute("color", new Float32BufferAttribute(colors, 3));
  }
  mesh.scale(1/item.size[0],1/item.size[1],1/item.size[2]);
  return mesh;
}

export function terrainShader(field: DataTexture, soil: Soil, tracks: boolean, riverBank=false): MeshStandardMaterial["onBeforeCompile"] {
  return shader => {
    shader.uniforms.landField = { value: field };
    shader.uniforms.bareSoil = { value: Number(soil !== "grass") };
    shader.uniforms.looseSand = { value: Number(soil === "sand") };
    shader.uniforms.wetMud = { value: Number(soil === "mud") };
    shader.vertexShader = `
      varying vec3 landPoint;
      ${riverBank ? "attribute float riverBankHeight; varying float bankElevation;" : ""}
      ${tracks ? "attribute float crossTrack; attribute vec4 bankColor; varying float trackOffset; varying vec4 bank;" : ""}
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        landPoint = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
      #else
        landPoint = (modelMatrix * vec4(position, 1.)).xyz;
      #endif
      ${tracks ? "trackOffset = crossTrack; bank = bankColor;" : ""}
      ${riverBank ? "bankElevation = riverBankHeight;" : ""}
    `);
    shader.fragmentShader = `
      uniform sampler2D landField;
      uniform float bareSoil, looseSand, wetMud;
      varying vec3 landPoint;
      ${riverBank ? "varying float bankElevation;" : ""}
      ${tracks ? "varying float trackOffset; varying vec4 bank;" : ""}
      float landNoise(vec2 uv) { return texture2D(landField, uv).r - .46; }
    ` + shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      // Continuous across object seams. Offset each projection in Y as
      // well as XZ so a cut face still shows bedding, even near vertical.
      vec3 p = landPoint;
      float drift = landNoise(p.xz * .0039 + p.y * vec2(.0017, -.0021));
      float clump = landNoise(mat2(.019, .013, -.013, .019) * p.xz + vec2(drift * .45, p.y * .016));
      float strata = landNoise(vec2(dot(p.xz, vec2(.034, -.025)), p.y * .098 + .009*p.x)
        + vec2(drift * 1.4 + clump * .48, clump * .59 + drift * 1.4));
      float fissure = landNoise(mat2(.115, .072, -.072, .115) * p.xz
        + vec2(p.y * .058 + clump * .48, p.y * .073 + drift * .7));
      // Break up repeated rows of grain when grazing the road at wheel height.
      vec2 warp = vec2(clump * 2.1 + fissure, drift * 3.7 - strata * 1.6);
      float grain = landNoise(mat2(.43, .31, -.31, .43) * p.xz + vec2(p.y * .36, clump * .55) + warp);
      grain = grain * .74 + fissure * .36;
      float slope = 1. - abs(dot(normal, viewMatrix[1].xyz));
      float highland = smoothstep(32., 158., p.y + drift * 148.);
      float exposure = slope + highland * .15 + clump * .33 + drift * .20 + strata * .14;
      float rock = smoothstep(.11, .32, exposure) * (1. - max(looseSand, wetMud));
      float dry = smoothstep(-.14, .22, drift + clump * .77 + highland * .1);
      vec3 grass = mix(vec3(.58, .76, .81), vec3(1.43, 1.09, .79), dry);
      vec3 earth = mix(vec3(.75, .69, .66), vec3(1.23, 1.15, 1.04), dry);
      earth = mix(earth, mix(vec3(.50, .45, .41), vec3(.97, .88, .75), dry), wetMud);
      vec3 cover = diffuseColor.rgb * mix(grass, earth, bareSoil);
      ${tracks ? `
        // Alpha is signed to distinguish a grassy bank from dry soil.
        float edge = abs(bank.a);
        vec3 bankPaint = bank.rgb / max(.001, edge) * (bank.a < 0. ? grass : earth);
        float wash = smoothstep(.63, .98, edge + (clump * .65 + grain * .55) * (1. - edge) * edge * 3.5);
        cover = mix(cover, bankPaint, wash);
      ` : ""}
      vec3 stone = mix(vec3(.145, .152, .149), diffuseColor.rgb * vec3(.85, .69, .64), bareSoil);
      float seam = 1. - smoothstep(.008, .048, abs(strata + .055 + fissure * .42));
      stone *= max(.28, 1. + strata * .74 + fissure * .9 - seam * .20 + highland * .22);
      diffuseColor.rgb = mix(cover, stone, rock) * (1. + clump * .76 + grain * .84 + drift * .27);
      ${riverBank ? `
        float bankMask = 1. - smoothstep(1.2, 2.8, bankElevation + clump * .8);
        float sandPocket = smoothstep(-.16, .20, drift + clump * .65 + sin(p.z * .043) * .13);
        vec3 shingle = mix(vec3(.13, .145, .134), vec3(.34, .285, .185), sandPocket);
        float wetBank = 1. - smoothstep(.02, .60, bankElevation);
        shingle *= (1. - .40 * wetBank) * (1. + grain * .46 + fissure * .25);
        diffuseColor.rgb = mix(diffuseColor.rgb, shingle, bankMask);
      ` : ""}
      // Wind ripples fade below the pixel footprint to avoid sparkle.
      float phase = dot(p.xz, vec2(5.2, 16.4)) + clump * 28. + grain * .8;
      float ripple = looseSand * (1. - smoothstep(.6, 3., fwidth(phase))) * sin(phase);
      diffuseColor.rgb *= 1. + .074 * ripple;
      ${tracks ? `
        float offset = abs(abs(trackOffset + clump * .29 + grain * .055) - 1.92);
        float aa = min(1., fwidth(trackOffset));
        float rut = 1. - smoothstep(.085, .22 + aa, abs(offset - .83));
        float wheel = 1. - smoothstep(.27, .55 + aa, abs(offset - .83));
        diffuseColor.rgb *= 1. - (.24 * rut + .16 * wheel) * (1. - aa);
      ` : ""}
      vec3 grit = vec3(grain, strata * rock, clump - grain * .5 + ripple * .22);
      normal = normalize(normal + mat3(viewMatrix) * grit * (.24 + rock * .55));
      roughnessFactor = clamp(.92 - rock * .18 + grain * .19, .55, 1.);
      roughnessFactor = mix(roughnessFactor, mix(.42, .78, dry), wetMud);
      ${riverBank ? "roughnessFactor = mix(roughnessFactor, .44, bankMask * wetBank);" : ""}
    `);
  };
}
