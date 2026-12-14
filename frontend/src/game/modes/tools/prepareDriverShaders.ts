import {
  BackSide, DoubleSide, FrontSide, Object3D,
  type Camera, type LineSegments, type Material, type Mesh, type Scene, type WebGLRenderer,
} from "three";
import type { DriverHeadView } from "../../../vehicles/drivers/driverEye";

/** Three owns these programs. Retain exact objects, not currentProgram, which
 * a rear-mirror render can replace while the main-canvas variant is pending. */
type EntryProgram = {
  isReady(): boolean;
  getUniforms(): unknown;
  getAttributes(): unknown;
  diagnostics?: { runnable?: boolean };
};
type Draw = {
  mesh: Mesh | LineSegments;
  geometry: Mesh["geometry"];
  material: Material;
};
type EntryView = {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: Camera;
  owner: unknown;
  frame: number;
};
export type DriverShaderPreparationInput = EntryView & {
  head: DriverHeadView | undefined;
  /** Whether the selected driver's head needs a canvas variant. */
  enabled: boolean;
};
type WeatherInput = EntryView & {
  weather: { lightning: boolean };
};
type ProgramSelection<T extends EntryView> = {
  input: T;
  draws: Draw[];
  configuration: unknown[];
  initialized: Set<EntryProgram>;
  pending: Set<EntryProgram>;
};
type Job = ProgramSelection<DriverShaderPreparationInput> & {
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

/** Both effects remain mounted while clear. Compilation must not force them
 * visible, run rain's per-camera roof update, or simulate a lightning event. */
function selectWeather({ scene, camera, weather }: WeatherInput) {
  const draws: Draw[] = [];
  const rain = scene.getObjectByName("world-rain") as LineSegments | undefined;
  const bolt = weather.lightning ? scene.getObjectByName("storm-lightning") as Mesh | undefined : undefined;
  for (const mesh of [rain?.isLineSegments ? rain : undefined, bolt?.isMesh ? bolt : undefined]) {
    if (mesh && !Array.isArray(mesh.material) && mesh.material.visible && mesh.layers.test(camera.layers))
      draws.push({ mesh, geometry: mesh.geometry, material: mesh.material });
  }
  return draws;
}

function shaderConfiguration({ renderer, scene, camera }: EntryView) {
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
function compileDraw(job: ProgramSelection<EntryView>, draw: Draw) {
  const { renderer, scene, camera } = job.input;
  const view = Object.create(draw.mesh) as Draw["mesh"];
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
      const cached = renderer.properties.get(material) as { currentProgram?: EntryProgram } | undefined;
      const program = cached?.currentProgram;
      if (!program || typeof program.isReady !== "function" ||
          typeof program.getUniforms !== "function" || typeof program.getAttributes !== "function")
        throw Error("The world entry shader program could not be prepared.");
      if (!job.initialized.has(program)) job.pending.add(program);
    }
  } finally { material.side = originalSide; }
}

function acquirePrograms(job: ProgramSelection<EntryView>) {
  const { renderer } = job.input;
  const target = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const mip = renderer.getActiveMipmapLevel();
  try {
    renderer.setRenderTarget(null);
    for (const draw of job.draws) compileDraw(job, draw);
  } finally { renderer.setRenderTarget(target, face, mip); }
}

/** One finite covered-entry owner. No render, timer, promise, extra fence,
 * resource disposal or work after the existing loading context ends. */
export function createDriverShaderPreparation() {
  let job: Job | undefined;
  let initializedFrame: number | undefined;
  const reset = () => { job = undefined; initializedFrame = undefined; };
  return {
    reset,
    initializedOn: (frame: number) => initializedFrame === frame,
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
          throw Error("The graphics context was lost while preparing world entry.");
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
          acquirePrograms(job);
        }
        if (job.lastFrame === frame) return job.ready ? "ready" : "pending";
        job.lastFrame = frame;
        job.ready = false;
        // Initialize at most one ready program per actual R3F frame. Without
        // KHR_parallel_shader_compile, isReady returns true immediately; the
        // deferred link/log/location work must still happen under this cover.
        for (const program of job.pending) {
          if (!program.isReady()) continue;
          initializedFrame = frame;
          program.getUniforms();
          program.getAttributes();
          if (program.diagnostics?.runnable === false) {
            reset();
            throw Error("A world entry shader failed to link.");
          }
          job.pending.delete(program);
          job.initialized.add(program);
          break;
        }
        if (!job.pending.size) {
          // Reacquire the actual current native cache keys before reveal. This
          // catches in-place shader-setting changes without duplicating Three's
          // key logic or mistaking mirror version increments for invalidation.
          acquirePrograms(job);
          job.ready = job.pending.size === 0;
        }
        return job.ready ? "ready" : "pending";
      } catch (error) { reset(); throw error; }
    },
  };
}

/** Optional weather only spends frames already covered by world entry. Without
 * KHR, Three reports every program ready immediately. Submit one fence after
 * linking and poll with zero wait before querying native locations. */
export function createWeatherShaderPreparation() {
  let job: ProgramSelection<WeatherInput> | undefined;
  let fence: WebGLSync | null = null;
  let abandoned = false;
  let lastFrame: number | undefined;
  const releaseFence = () => {
    const owned = fence;
    fence = null;
    if (owned && job) {
      try { (job.input.renderer.getContext() as WebGL2RenderingContext).deleteSync(owned); } catch { /* A lost context can reject cleanup. */ }
    }
  };
  const reset = () => { releaseFence(); job = undefined; abandoned = false; lastFrame = undefined; };
  return {
    reset,
    update(input: WeatherInput, allowInitialize = true) {
      const { renderer, scene, camera, owner, frame } = input;
      if (job && (job.input.owner !== owner || job.input.renderer !== renderer ||
          job.input.scene !== scene || job.input.camera !== camera)) reset();
      if (abandoned || lastFrame === frame) return;
      lastFrame = frame;
      try {
        if (scene.overrideMaterial || !renderer.properties?.get || typeof renderer.compile !== "function") return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (gl.isContextLost()) { releaseFence(); abandoned = true; return; }
        const parallel = renderer.extensions?.has("KHR_parallel_shader_compile");
        if (!parallel && (!gl.fenceSync || !gl.clientWaitSync || !gl.deleteSync || !gl.flush)) return;
        const draws = selectWeather(input);
        if (!draws.length) { releaseFence(); job = undefined; return; }
        const configuration = shaderConfiguration(input);
        if (!job || !sameDraws(job.draws, draws) || !sameValues(job.configuration, configuration)) {
          releaseFence();
          job = { input, draws, configuration, initialized: job?.initialized ?? new Set(), pending: new Set() };
          acquirePrograms(job);
          if (!parallel && job.pending.size) {
            fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            if (!fence) { abandoned = true; return; }
            gl.flush();
          }
        }
        if (!allowInitialize || !job.pending.size) return;
        if (fence) {
          const status = gl.clientWaitSync(fence, 0, 0);
          if (status === gl.TIMEOUT_EXPIRED) return;
          releaseFence();
          if (status !== gl.ALREADY_SIGNALED && status !== gl.CONDITION_SATISFIED) {
            abandoned = true;
            return;
          }
        }
        // This may be the only covered frame left before the driver is ready.
        // Finish the ready rain/bolt pair, but never wait for the other effect
        // or expand the budget if a material grows extra shader variants.
        let remaining = 2;
        for (const program of job.pending) {
          if (!program.isReady()) continue;
          program.getUniforms();
          program.getAttributes();
          job.pending.delete(program);
          job.initialized.add(program);
          if (--remaining === 0) break;
        }
      } catch {
        releaseFence();
        abandoned = true;
      }
    },
  };
}
