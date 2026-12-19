import {
  AdditiveBlending, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute,
  Group, InstancedMesh, MathUtils, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, ShaderMaterial, SRGBColorSpace,
} from "three";
import { coastalPalm } from "../../worldBuilder/scene/coastalPalm.ts";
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
  sky.addColorStop(0, "#669fd2");
  sky.addColorStop(.51, "#a8d5f1");
  sky.addColorStop(.80, "#ffca84");
  sky.addColorStop(1, "#ffffff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Low sun in the windscreen, with a soft halo that stays in world space.
  const sun = ctx.createRadialGradient(777, 318, 0, 777, 318, 246);
  sun.addColorStop(0, "#ffffff");
  sun.addColorStop(.047, "#fffef3");
  sun.addColorStop(.052, "#fff7cc");
  sun.addColorStop(.17, "rgba(255,242,186,.88)");
  sun.addColorStop(1, "rgba(255,199,111,0)");
  ctx.fillStyle = sun;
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

// The nearest fronds are beyond the drivable apron. The staggered trunks
// separate in the driver's view as the car passes through the shutter.
function palmRow() {
  const trees = [
    [-10, 5.1, 21.6], [-6.2, 3.1, 19.7], [-4.45, 3.7, 22.2], [-2.2, 2.35, 21.5],
    [2.65, 2.48, 21.1], [4.64, 3.2, 22.1], [6.84, 3, 20.5], [10.3, 5.3, 22.1],
  ];
  const material = new MeshBasicMaterial({
    color: "#a47555", side: DoubleSide, transparent: true, depthWrite: false, toneMapped: false, fog: false,
  });
  material.forceSinglePass = true;
  const geometry = coastalPalm(false);
  const positions = geometry.getAttribute("position");
  const tint = [];
  for (let i = 0; i < positions.count; i++) {
    tint.push(1, 1, 1, MathUtils.smoothstep(positions.getY(i), 0, .54));
  }
  geometry.setAttribute("color", new Float32BufferAttribute(tint, 4));
  material.vertexColors = true;
  const palms = new InstancedMesh(geometry, material, trees.length);
  const tree = new Object3D();
  trees.forEach(([x, height, z], i) => {
    tree.position.set(x, 0, z);
    tree.scale.set(height * .78, height, height * .78);
    tree.rotation.set(0, i * 2.4, .08 * Math.sin(i * 5));
    tree.updateMatrix();
    palms.setMatrixAt(i, tree.matrix);
  });
  palms.name = "garage-backlit-palms";
  palms.renderOrder = -2;
  palms.raycast = () => {};
  return palms;
}

// A single depth-tested disc blooms through the windshield as it approaches
// the open bay. The roof, dashboard and closed shutters still occlude it.
function sunGlare() {
  const material = new ShaderMaterial({
    transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false,
    uniforms: { daylight: { value: 0 } },
    vertexShader: `
      varying vec2 ray;
      varying float approach;
      void main() {
        ray = uv * 2. - 1.;
        vec4 center = modelViewMatrix[3];
        approach = 1. - smoothstep(12., 21., length(center.xyz));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform float daylight;
      varying vec2 ray;
      varying float approach;
      void main() {
        float r = length(ray);
        float halo = (1. - smoothstep(0., 1., r)) * exp(-3.8 * r);
        float streak = exp(-abs(ray.y) * 76.) * (1. - smoothstep(.0, .95, abs(ray.x)));
        float glow = halo * (.48 + .82 * approach) + .19 * streak + .5 * (1. - smoothstep(.036, .044, r));
        gl_FragColor = vec4(1., .65, .25, daylight * min(1., glow));
        #include <colorspace_fragment>
      }
    `,
  });
  const disc = new Mesh(new PlaneGeometry(16, 16), material);
  disc.name = "garage-sun-glare";
  disc.position.set(-.28, 2.01, GARAGE_ENTRY_BAY.position[2] + 15.95);
  disc.rotation.y = Math.PI;
  disc.renderOrder = 30;
  disc.raycast = () => {};
  return disc;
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
  sky.renderOrder = -3;
  const palms = palmRow();
  const glare = sunGlare();
  root.add(sky, palms, glare);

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
    palms.material.opacity = .82 * sky.material.opacity;
    glare.material.uniforms.daylight.value = sky.material.opacity;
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
      glare.geometry.dispose();
      glare.material.dispose();
      palms.geometry.dispose();
      palms.material.dispose();
      palms.dispose();
      sky.geometry.dispose();
      sky.material.map?.dispose();
      sky.material.dispose();
      geometry.dispose();
      rays.forEach(beam => beam.material.dispose());
    },
  };
}
