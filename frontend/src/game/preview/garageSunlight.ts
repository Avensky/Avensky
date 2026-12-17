import {
  AdditiveBlending, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute,
  Group, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, SRGBColorSpace,
} from "three";
import { GARAGE_BAY_DOORS, GARAGE_ENTRY_BAY } from "./garageDoorLayout.ts";

// Sun-bleached silhouettes in the haze beyond the drivable apron. One soft
// backdrop spans the whole bank, so the horizon stays fixed between shutters.
function horizon() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, "#ffe6c8");
  sky.addColorStop(.48, "#fff9e8");
  sky.addColorStop(1, "#ffffff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.filter = "blur(1.8px)";
  ctx.fillStyle = "#ebba80";
  for (const [x, y, scale, lean] of [
    [140, 226, .69, -.09], [295, 196, .96, .10], [394, 259, .61, -.09],
    [510, 204, .98, .05], [636, 245, .75, -.08], [858, 217, .94, -.07],
    [988, 246, .61, .10], [1138, 245, .72, -.08], [1243, 201, .97, .08], [1394, 251, .68, -.08],
  ]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.rotate(lean);
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.lineTo(-6, 276);
    ctx.lineTo(6, 276);
    ctx.lineTo(3, 0);
    ctx.fill();
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      for (const [w, h, bend] of [[12, -36, -30], [36, -18, -43], [59, 6, -21], [50, 32, -14], [30, 49, 5], [12, 37, 6]]) {
        const top = bend + 5 * Math.sin(w + side * x);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(w * .64, top, w, h);
        ctx.quadraticCurveTo(w * .64, top + 20, 2, 6);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  const haze = ctx.createLinearGradient(0, 209, 0, canvas.height);
  haze.addColorStop(0, "rgba(255,249,222,.29)");
  haze.addColorStop(1, "#ffffff");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "destination-in";
  const fade = ctx.createLinearGradient(0, 0, 0, canvas.height);
  fade.addColorStop(0, "transparent");
  fade.addColorStop(.26, "#fff");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

// One draw per open bay. The shutter's actual lift bounds both the projection
// on the floor and the thin slices of forward-scattered light above it.
function sunGeometry() {
  const vertices: number[] = [], indices: number[] = [];
  for (const height of [0, .33, .57, .78, .86, .97]) {
    const i = vertices.length / 3;
    vertices.push(-1, height, 0, 1, height, 0, -1, height, 1, 1, height, 1);
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  return geometry;
}

function sunMaterial() {
  const material = new ShaderMaterial({
    transparent: true, blending: AdditiveBlending, side: DoubleSide, depthWrite: false, toneMapped: false,
    uniforms: { lift: { value: 0 }, daylight: { value: 0 } },
    vertexShader: `
      uniform float lift;
      varying vec3 sheet;
      varying float distanceFade;
      void main() {
        sheet = position;
        distanceFade = smoothstep(2., 8., length(cameraPosition - modelMatrix[3].xyz));
        float lengthRatio = position.y == 0. ? 1. : position.y;
        float depth = position.z * lift * lengthRatio;
        vec3 p = vec3(position.x * (1. + depth * .52) + depth * .85,
          .006 + position.y * lift * (1. - position.z), -depth);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: `
      varying vec3 sheet;
      varying float distanceFade;
      uniform float daylight;
      void main() {
        float x = sheet.x, z = sheet.z;
        float soft = 1. - smoothstep(.58, 1., abs(x));
        float taper = (1. - smoothstep(.08, 1., z)) * soft;
        float stripes = .69 + .23 * sin(21. * x + .4) + .08 * sin(63. * x);
        float glow = sheet.y == 0.
          ? (.43 + stripes * .41 + .52 * exp(-z * 9.)) * (1. - smoothstep(.7, .75 + z * .25, abs(x)))
          : .138 * stripes * distanceFade * smoothstep(.015, .25, z);
        gl_FragColor = vec4(1., .49, .17, daylight * glow * taper);
        #include <colorspace_fragment>
      }
    `,
  });
  material.forceSinglePass = true;
  return material;
}

export function createGarageSunlight() {
  const root = new Group();
  root.name = "garage-incoming-daylight";
  root.visible = false;
  const geometry = sunGeometry();
  const rays = GARAGE_BAY_DOORS.map(({ position, width, height }, index) => {
    const beam = new Mesh(geometry, sunMaterial());
    beam.name = "garage-shutter-light-" + index;
    beam.position.set(...position);
    beam.scale.set(width * .69, height, height * 3.14);
    beam.frustumCulled = false; // Vertex shader projects the beam away from its source.
    beam.raycast = () => {};
    root.add(beam);
    return beam;
  });
  const sky = new Mesh(new PlaneGeometry(48, 12), new MeshBasicMaterial({
    map: horizon(), transparent: true, depthWrite: false, toneMapped: false, fog: false,
  }));
  sky.name = "garage-distant-haze";
  sky.position.set(0, 5.95, GARAGE_ENTRY_BAY.position[2] + 16);
  sky.rotation.y = Math.PI;
  sky.raycast = () => {};
  sky.renderOrder = -1;
  root.add(sky);

  function updateBays(openings: ArrayLike<number>, daylight: number, outside = false) {
    const intensity = MathUtils.clamp(daylight, 0, 1);
    let brightest = 0;
    for (let i = 0; i < rays.length; i++) {
      const open = MathUtils.clamp(openings[i] ?? 0, 0, 1);
      const strength = intensity * MathUtils.smoothstep(open, 0, .33);
      const beam = rays[i];
      beam.visible = strength > .001;
      beam.material.uniforms.lift.value = open;
      beam.material.uniforms.daylight.value = strength;
      brightest = Math.max(brightest, strength);
    }
    sky.material.opacity = outside ? intensity : brightest;
    root.visible = sky.material.opacity > .001;
  }
  const single = new Float32Array(rays.length);
  return {
    root, updateBays,
    update(open: number, daylight: number, index = 0) {
      single.fill(0);
      single[index] = open;
      updateBays(single, daylight);
    },
    dispose() {
      sky.geometry.dispose();
      sky.material.map?.dispose();
      sky.material.dispose();
      geometry.dispose();
      rays.forEach(beam => beam.material.dispose());
    },
  };
}
