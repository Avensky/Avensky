import {
  BackSide, DoubleSide, FrontSide, Object3D,
  type Camera, type Material, type Mesh, type Scene, type WebGLRenderer,
} from "three";
import type { DriverHeadView } from "../../../vehicles/drivers/driverEye";

/** Three owns these programs. Retain exact objects, not currentProgram, which
 * a rear-mirror render can replace while the main-canvas variant is pending. */
type DriverProgram = {
  isReady(): boolean;
  getUniforms(): unknown;
  getAttributes(): unknown;
  diagnostics?: { runnable?: boolean };
};
type Draw = { mesh: Mesh; geometry: Mesh["geometry"]; material: Material };
export type DriverShaderPreparationInput = {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: Camera;
  head: DriverHeadView | undefined;
  owner: unknown;
  frame: number;
  enabled: boolean;
};
type Job = {
  input: DriverShaderPreparationInput;
  draws: Draw[];
  configuration: unknown[];
  initialized: Set<DriverProgram>;
  pending: Set<DriverProgram>;
  lastFrame: number | undefined;
  ready: boolean;
};

function selectedDraws(head: DriverHeadView, scene: Scene, camera: Camera): Draw[] {
  const draws: Draw[] = [];
  for (const mesh of head.meshes()) {
    let parent: Object3D | null = mesh;
    while (parent && parent !== scene) parent = parent.parent;
    if (!parent || !mesh.layers.test(camera.layers)) continue;
    const source = mesh.material;
    const materials = Array.isArray(source)
      ? mesh.geometry.groups.map(group => source[group.materialIndex ?? 0])
      : [source];
    for (const material of new Set(materials)) {
      if (material?.visible) draws.push({ mesh, geometry: mesh.geometry, material });
    }
  }
  return draws;
}

function shaderConfiguration({ renderer, scene, camera }: DriverShaderPreparationInput) {
  // Colors, light motion/intensity, exposure and material.version are uniforms
  // or ordinary mirror bookkeeping; they must not restart a pending job.
  const values: unknown[] = [
    scene.environment, scene.environment?.mapping, scene.fog,
    renderer.outputColorSpace, renderer.toneMapping, renderer.localClippingEnabled,
    renderer.shadowMap?.enabled, renderer.shadowMap?.type, camera.layers.mask,
  ];
  scene.traverseVisible(object => {
    const light = object as Object3D & { isLight?: boolean; castShadow?: boolean; map?: unknown };
    if (light.isLight && light.layers.test(camera.layers))
      values.push(light.type, light.castShadow, Boolean(light.map));
  });
  return values;
}
function sameValues(a: readonly unknown[], b: readonly unknown[]) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}
function sameDraws(a: readonly Draw[], b: readonly Draw[]) {
  return a.length === b.length && a.every((draw, index) =>
    draw.mesh === b[index].mesh && draw.geometry === b[index].geometry && draw.material === b[index].material);
}

/** A compiler-only view inherits the actual skin/morph/instancing parameters.
 * It owns no geometry, material or skeleton and never enters the live graph.
 * Native compile traverses hidden descendants, so give it exactly one selected
 * draw/material instead of the complete actor and its unequipped wardrobe. */
function compileDraw(job: Job, draw: Draw) {
  const { renderer, scene, camera } = job.input;
  const view = Object.create(draw.mesh) as Mesh;
  Object.defineProperty(view, "material", { value: draw.material });
  const scope = new Object3D();
  scope.traverse = callback => { callback(view); };
  const material = draw.material;
  const originalSide = material.side;
  const sides: Material["side"][] = material.transparent && originalSide === DoubleSide && !material.forceSinglePass
    ? [BackSide, FrontSide] : [originalSide];
  try {
    for (const side of sides) {
      // Match Three's transparent two-pass preparation, taking each program
      // immediately so neither the second side nor a mirror can replace it.
      if (material.side !== side) { material.side = side; material.needsUpdate = true; }
      renderer.compile(scope, camera, scene);
      const cached = renderer.properties.get(material) as { currentProgram?: DriverProgram } | undefined;
      const program = cached?.currentProgram;
      if (!program || typeof program.isReady !== "function" ||
          typeof program.getUniforms !== "function" || typeof program.getAttributes !== "function")
        throw Error("The driver shader program could not be prepared.");
      if (!job.initialized.has(program)) job.pending.add(program);
    }
  } finally { material.side = originalSide; }
}

function acquireMainPrograms(job: Job) {
  const { renderer } = job.input;
  const target = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const mip = renderer.getActiveMipmapLevel();
  try {
    // Offscreen targets use a different output/tone-mapping shader variant.
    renderer.setRenderTarget(null);
    for (const draw of job.draws) compileDraw(job, draw);
  } finally { renderer.setRenderTarget(target, face, mip); }
}

/** One finite covered-entry owner. No render, timer, promise, extra fence,
 * resource disposal or work after the existing loading context ends. */
export function createDriverShaderPreparation() {
  let job: Job | undefined;
  const reset = () => { job = undefined; };
  return {
    reset,
    update(input: DriverShaderPreparationInput): "pending" | "ready" {
      try {
        const { renderer, scene, camera, head, owner, frame, enabled } = input;
        if (!enabled || !head || scene.overrideMaterial ||
            typeof renderer.compile !== "function" || !renderer.properties?.get) {
          reset();
          return "ready";
        }
        if (renderer.getContext().isContextLost()) {
          reset();
          throw Error("The graphics context was lost while preparing the driver.");
        }
        const draws = selectedDraws(head, scene, camera);
        if (!draws.length) { reset(); return "ready"; }
        const configuration = shaderConfiguration(input);
        // Check owners and selections BEFORE touching a possibly disposed old
        // program. Never use material.version: two-sided mirrors change it.
        if (!job || job.input.renderer !== renderer || job.input.scene !== scene ||
            job.input.camera !== camera || job.input.head !== head || job.input.owner !== owner ||
            !sameDraws(job.draws, draws) || !sameValues(job.configuration, configuration)) {
          job = { input, draws, configuration, initialized: new Set(), pending: new Set(),
            lastFrame: undefined, ready: false };
          acquireMainPrograms(job);
        }
        if (job.lastFrame === frame) return job.ready ? "ready" : "pending";
        job.lastFrame = frame;
        job.ready = false;
        // Initialize at most one ready program per actual R3F frame. Without
        // KHR_parallel_shader_compile, isReady returns true immediately; the
        // deferred link/log/location work must still happen under this cover.
        for (const program of job.pending) {
          if (!program.isReady()) continue;
          program.getUniforms();
          program.getAttributes();
          if (program.diagnostics?.runnable === false) {
            reset();
            throw Error("A driver shader failed to link.");
          }
          job.pending.delete(program);
          job.initialized.add(program);
          break;
        }
        if (!job.pending.size) {
          // Reacquire the actual current native cache keys before reveal. This
          // catches in-place shader-setting changes without duplicating Three's
          // key logic or mistaking mirror version increments for invalidation.
          acquireMainPrograms(job);
          job.ready = job.pending.size === 0;
        }
        return job.ready ? "ready" : "pending";
      } catch (error) { reset(); throw error; }
    },
  };
}
