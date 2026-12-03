import {
  Box3, CircleGeometry, CylinderGeometry, DataTexture, Group, HalfFloatType, LinearFilter, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Quaternion, RGBAFormat, ShaderMaterial,
  Vector3, Vector4, WebGLRenderTarget,
  type BufferGeometry, type Object3D, type Scene, type WebGLRenderer,
} from "three";
import { gatePlanarReflectionCapture } from "../../game/preview/garageFloorEffects";
import { splitVehicleAssembly } from "../../game/preview/splitGarageSteering";
import { bindSecondaryVehicleView } from "../drivers/secondaryVehicleViews";

/** The installed car already has a mirror face. Preserve its exact outline,
 * curved edge and frame; the owned face becomes a labeled rear-camera display. */
export const BRZ_REAR_VIEW_FACE = "Mesh125_mirror_0";
const BRZ_REAR_VIEW_HOUSING = "Mesh125_black1_0";

/** Measured on the installed full BRZ export. The windshield bracket stays
 * fixed while the native stem articulates at its front connector. A small
 * downward adjustment retains a readable physical face for the selected eye.
 * These joints position the screen; its image comes from the exterior sensor. */
export const BRZ_REAR_VIEW_TARGET = [0, 1.2, -9] as const;
const BRZ_REAR_VIEW_FACE_DROP = .0132;
const armPart = {
  sourceName: BRZ_REAR_VIEW_HOUSING, material: "black1", count: 6402, vertex: 4325,
  point: [-.0100454688, 1.1075921059, -.3245713711],
  ranges: [[1443, 1447], [1455, 1479], [1541, 1586], [1606, 1621]],
} as const;
const housingPart = {
  sourceName: BRZ_REAR_VIEW_HOUSING, material: "black1", count: 6402, vertex: 3141,
  point: [-.0023962259, 1.0843852758, -.2592290044],
  ranges: [[1047, 1443], [1447, 1455], [1489, 1493], [1527, 1541], [1586, 1606],
    [1621, 1623], [1665, 1781], [1958, 2056], [2062, 2074], [2080, 2092], [2120, 2134]],
} as const;

export type RearViewFrame = {
  active: boolean;
  elapsedSeconds: number;
  compact: boolean;
  /** Actual camera eye in the prepared vehicle root's local coordinates. */
  eye: readonly [number, number, number];
  withDriverVisible?: (render: () => void) => void;
};

function facePlane(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position");
  if (!position || position.count < 3) return;
  const index = geometry.index;
  const count = index?.count ?? position.count;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const ab = new Vector3(), ac = new Vector3(), normal = new Vector3();
  for (let i = 0; i + 2 < count; i += 3) {
    a.fromBufferAttribute(position, index?.getX(i) ?? i);
    b.fromBufferAttribute(position, index?.getX(i + 1) ?? i + 1);
    c.fromBufferAttribute(position, index?.getX(i + 2) ?? i + 2);
    normal.add(ab.subVectors(b, a).cross(ac.subVectors(c, a)));
  }
  if (normal.lengthSq() < 1e-12) return;
  normal.normalize();
  const bounds = new Box3();
  // Both ordinary and interleaved GLTF position attributes are supported.
  for (let i = 0; i < position.count; i++) bounds.expandByPoint(a.fromBufferAttribute(position, i));
  const center = bounds.getCenter(new Vector3());
  return { center, normal };
}

/** Factory-style mirror orientation about the real ball joint. The center
 * moves as the housing turns, so include that displacement in the bisector.
 * This positions the physical screen; it does not generate the camera image. */
export function aimRearViewMirror(pivot: Vector3, centerAtRest: Vector3, normalAtRest: Vector3,
  eye: Vector3, rear: Vector3, rotation = new Quaternion()) {
  const offset = centerAtRest.clone().sub(pivot), center = centerAtRest.clone();
  const toEye = new Vector3(), toRear = new Vector3();
  for (let i = 0; i < 12; i++) {
    toEye.subVectors(eye, center).normalize();
    toRear.subVectors(rear, center).normalize();
    toEye.add(toRear);
    if (toEye.lengthSq() < 1e-12) break;
    rotation.setFromUnitVectors(normalAtRest, toEye.normalize());
    center.copy(offset).applyQuaternion(rotation).add(pivot);
  }
  return rotation;
}

/** The avatar's prepared eye height depends on the selected rig/appearance.
 * Keep the measured face height while the two native joints accommodate that
 * eye, without moving the camera or hiding either cross-cabin cage bar. */
export function aimRearViewMount(front: Vector3, ball: Vector3, faceCenter: Vector3, normal: Vector3,
  eye: Vector3, target: Vector3, armRotation = new Quaternion(), housingRotation = new Quaternion()) {
  const pivot = ball.clone().sub(front), center = faceCenter.clone().sub(front);
  const localEye = new Vector3(), localTarget = new Vector3(), movedCenter = new Vector3(), inverse = new Quaternion();
  const xAxis = new Vector3(1, 0, 0), desiredHeight = faceCenter.y - BRZ_REAR_VIEW_FACE_DROP;
  let low = -20 * Math.PI / 180, high = 0;
  for (let i = 0; i < 16; i++) {
    const pitch = (low + high) / 2;
    armRotation.setFromAxisAngle(xAxis, pitch); inverse.copy(armRotation).invert();
    localEye.copy(eye).sub(front).applyQuaternion(inverse);
    localTarget.copy(target).sub(front).applyQuaternion(inverse);
    aimRearViewMirror(pivot, center, normal, localEye, localTarget, housingRotation);
    movedCenter.copy(center).sub(pivot).applyQuaternion(housingRotation).add(pivot).applyQuaternion(armRotation).add(front);
    if (movedCenter.y < desiredHeight) low = pitch;
    else high = pitch;
  }
}

/** Original tiny bitmap lettering stays readable without an async font or a
 * second HUD layer. The label is composited on the physical display itself. */
function rearCameraLabel() {
  const glyphs: Record<string, readonly string[]> = {
    A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
    E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  };
  const width = 148, height = 24, data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    data.set([5, 12, 20, 232], (y * width + x) * 4);
  }
  for (const [letter, character] of [..."REAR CAMERA"].entries()) {
    const glyph = glyphs[character];
    if (!glyph) continue;
    for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) if (glyph[row][col] === "1") {
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
        const px = 8 + letter * 12 + col * 2 + x, py = 5 + (6 - row) * 2 + y;
        data.set([211, 238, 247, 255], (py * width + px) * 4);
      }
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat);
  texture.name = "REAR CAMERA"; texture.minFilter = LinearFilter; texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export type RearCameraDisplay = Mesh<BufferGeometry, ShaderMaterial> & {
  camera: PerspectiveCamera; forceUpdate: boolean; getRenderTarget(): WebGLRenderTarget;
};

/** A camera-fed instrument, explicitly labeled on the authored mirror face.
 * This does not hide cage bars or pretend an exterior sensor is a reflection. */
export function createRearCameraSurface(source: Mesh, camera: PerspectiveCamera, reflectiveNormal?: Vector3) {
  if (!source.parent) return;
  const plane = facePlane(source.geometry);
  if (!plane) return;
  if (reflectiveNormal) plane.normal.copy(reflectiveNormal).normalize();
  if (source.matrixAutoUpdate) source.updateMatrix();
  const orientation = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), plane.normal);
  const localPlane = new Matrix4().compose(plane.center, orientation, new Vector3(1, 1, 1));
  const geometry = source.geometry.clone().applyMatrix4(localPlane.clone().invert());
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!, size = bounds.getSize(new Vector3());
  const textureMatrix = new Matrix4().set(1 / size.x, 0, 0, -bounds.min.x / size.x,
    0, 1 / size.y, 0, -bounds.min.y / size.y, 0, 0, 1, 0, 0, 0, 0, 1);
  const target = new WebGLRenderTarget(512, 160, { samples: 0, type: HalfFloatType });
  const label = rearCameraLabel();
  const material = new ShaderMaterial({ name: "physical-rear-camera-display",
    uniforms: { tDiffuse: { value: target.texture }, tLabel: { value: label }, textureMatrix: { value: textureMatrix } },
    vertexShader: `
      uniform mat4 textureMatrix;
      varying vec2 vUv;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vUv = (textureMatrix * vec4(position, 1.0)).xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform sampler2D tLabel;
      varying vec2 vUv;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      void main() {
        #include <logdepthbuf_fragment>
        // A rear-facing sensor has the opposite screen handedness to a mirror.
        gl_FragColor = texture2D(tDiffuse, vec2(1.0 - vUv.x, vUv.y));
        vec2 labelUv = (vUv - vec2(.025, .03)) / vec2(.36, .25);
        if (labelUv.x >= 0.0 && labelUv.x <= 1.0 && labelUv.y >= 0.0 && labelUv.y <= 1.0) {
          vec4 tag = texture2D(tLabel, labelUv);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, tag.rgb, tag.a);
        }
        gl_FragColor.a = 1.0;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mirror: RearCameraDisplay = Object.assign(new Mesh(geometry, material), {
    camera, forceUpdate: true, getRenderTarget: () => target,
  });
  mirror.name = "driver-rear-view-mirror";
  mirror.userData.dynamic = true; mirror.userData.instrument = "REAR CAMERA";
  mirror.matrixAutoUpdate = false; mirror.matrix.multiplyMatrices(source.matrix, localPlane);
  mirror.visible = false; source.parent.add(mirror);
  const view = bindSecondaryVehicleView("rear-camera:" + source.uuid);
  const originalVisible = source.visible;
  let frame: RearViewFrame = { active: false, elapsedSeconds: 0, compact: false, eye: [0, 0, 0] };
  let compact = false, disposed = false;
  const viewport = new Vector4(), scissor = new Vector4();
  const pixels = { width: 512, height: 160 };
  mirror.onBeforeRender = function (renderer: WebGLRenderer, scene: Scene) {
    if (!frame.active || disposed) return;
    const previousTarget = renderer.getRenderTarget();
    const cubeFace = renderer.getActiveCubeFace(), mipLevel = renderer.getActiveMipmapLevel();
    const xr = renderer.xr.enabled, shadows = renderer.shadowMap.autoUpdate;
    const scissorTest = renderer.getScissorTest();
    renderer.getViewport(viewport); renderer.getScissor(scissor);
    const capture = () => {
      // Defer resize until a permitted capture so a budgeted frame never shows
      // a newly cleared target in place of the last complete rear image.
      if (target.width !== pixels.width || target.height !== pixels.height) target.setSize(pixels.width, pixels.height);
      mirror.visible = false;
      renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
      // setRenderTarget installs its viewport in physical target pixels.
      // setViewport here would multiply those pixels by the canvas DPR.
      renderer.setRenderTarget(target);
      renderer.setScissorTest(false); renderer.state.buffers.depth.setMask(true);
      if (!renderer.autoClear) renderer.clear(true, true, true);
      camera.updateWorldMatrix(true, false);
      renderer.render(scene, camera);
      mirror.forceUpdate = false;
    };
    try {
      if (frame.withDriverVisible) frame.withDriverVisible(capture);
      else capture();
    } finally {
      mirror.visible = frame.active && !disposed;
      renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = shadows;
      // Restore logical canvas settings first. Rebinding the previous target
      // then reinstalls its own raw-pixel viewport/scissor (including a parent
      // offscreen pass), without multiplying that target's size by canvas DPR.
      renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
      renderer.setRenderTarget(previousTarget, cubeFace, mipLevel);
    }
  };
  gatePlanarReflectionCapture(mirror, () => frame.elapsedSeconds, 1 / 20, () => frame.active && !disposed);
  return {
    mirror, source, camera,
    update(next: RearViewFrame) {
      if (disposed) return;
      if (compact !== next.compact || next.active !== frame.active) mirror.forceUpdate = true;
      compact = next.compact; frame = next;
      pixels.width = compact ? 384 : 512; pixels.height = compact ? 120 : 160;
      camera.updateWorldMatrix(true, false);
      // The actual remote fleet consumes this same view/pixel budget before
      // capture; rear traffic cannot be culled solely by the forward view.
      view.update(next.active ? camera : null, pixels);
      mirror.visible = next.active; source.visible = next.active ? false : originalVisible;
    },
    dispose() {
      if (disposed) return;
      disposed = true; view.dispose(); source.visible = originalVisible;
      mirror.removeFromParent(); target.dispose(); label.dispose(); material.dispose(); geometry.dispose();
    },
  };
}

function rootBounds(root: Object3D, mesh: Mesh) {
  const transform = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld), bounds = new Box3(), point = new Vector3();
  const position = mesh.geometry.getAttribute("position");
  if (!position) return;
  for (let i = 0; i < position.count; i++) bounds.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(transform));
  return bounds;
}

/** Sensor fitted to the real trunk immediately above its plate. This source
 * puts the lens ~[.00267,.76718,-2.06686], outside the trunk, below the wing and
 * above the bumper. The camera/housing follow the trunk's own transform. */
export function prepareBrzRearCamera(root: Object3D) {
  const trunk = root.getObjectByName("TRUNK"), plate = root.getObjectByName("TRUNK_LISENCE_PLATE");
  if (!(trunk instanceof Mesh) || !(plate instanceof Mesh)) return;
  root.updateWorldMatrix(true, true);
  const trunkBounds = rootBounds(root, trunk), plateBounds = rootBounds(root, plate);
  if (!trunkBounds || !plateBounds || trunkBounds.isEmpty() || plateBounds.isEmpty()) return;
  const sensor = new Group(); sensor.name = "driver-rear-camera-sensor"; sensor.userData.dynamic = true;
  sensor.position.set((plateBounds.min.x + plateBounds.max.x) / 2, plateBounds.max.y + .018, trunkBounds.min.z - .020);
  const housingGeometry = new CylinderGeometry(.013, .015, .024, 16); housingGeometry.rotateX(Math.PI / 2);
  const housingMaterial = new MeshStandardMaterial({ color: "#131b22", roughness: .64, metalness: .2 });
  const housing = new Mesh(housingGeometry, housingMaterial); housing.position.z = .012; sensor.add(housing);
  const lensGeometry = new CircleGeometry(.008, 16), lensMaterial = new MeshBasicMaterial({ color: "#234452" });
  const lens = new Mesh(lensGeometry, lensMaterial); lens.rotation.y = Math.PI; lens.position.z = -.0005; sensor.add(lens);
  const aspect = 512 / 160, vertical = 2 * Math.atan(Math.tan(75 * Math.PI / 360) / aspect) * 180 / Math.PI;
  const camera = new PerspectiveCamera(vertical, aspect, .025, 200);
  camera.name = "driver-rear-exterior-camera"; camera.position.z = -.003; sensor.add(camera);
  root.add(sensor); trunk.attach(sensor); sensor.updateWorldMatrix(true, true);
  let disposed = false;
  return { camera, mount: sensor, dispose() {
    if (disposed) return;
    disposed = true; sensor.removeFromParent(); housingGeometry.dispose(); housingMaterial.dispose(); lensGeometry.dispose(); lensMaterial.dispose();
  } };
}

function jointCenter(source: Mesh, ranges: readonly (readonly [number, number])[], sourceToRoot: Matrix4) {
  const bounds = new Box3(), point = new Vector3();
  const index = source.geometry.index!, position = source.geometry.getAttribute("position");
  for (const [from, to] of ranges) for (let i = from * 3; i < to * 3; i++) {
    bounds.expandByPoint(point.fromBufferAttribute(position, index.getX(i)).applyMatrix4(sourceToRoot));
  }
  return bounds.getCenter(new Vector3());
}

export function prepareBrzRearViewMirror(root: Object3D) {
  const source = root.getObjectByName(BRZ_REAR_VIEW_FACE), body = root.getObjectByName(BRZ_REAR_VIEW_HOUSING);
  if (!(source instanceof Mesh) || !source.parent || !(body instanceof Mesh) || body.geometry.index?.count !== 6402) return;
  const plane = facePlane(source.geometry);
  if (!plane) return;
  root.updateWorldMatrix(true, true);
  const rootInverse = new Matrix4().copy(root.matrixWorld).invert();
  const sourceToRoot = new Matrix4().multiplyMatrices(rootInverse, source.matrixWorld);
  const bodyToRoot = new Matrix4().multiplyMatrices(rootInverse, body.matrixWorld);
  const normal = plane.normal.clone().transformDirection(sourceToRoot);
  if (normal.z > 0) { normal.negate(); plane.normal.negate(); }
  const center = plane.center.clone().applyMatrix4(sourceToRoot);
  const frontJoint = jointCenter(body, [[1443, 1447], [1455, 1469]], bodyToRoot);
  const rearJoint = jointCenter(body, [[1047, 1057], [1586, 1606]], bodyToRoot);
  // Both fingerprinted splits must succeed. The remainder includes the fixed
  // windshield bracket and unrelated cabin geometry sharing this material.
  const sensor = prepareBrzRearCamera(root);
  if (!sensor) return;
  const arm = splitVehicleAssembly(root, [armPart], "driver-rear-view-arm", frontJoint);
  if (!arm) { sensor.dispose(); return; }
  const housing = splitVehicleAssembly(root, [housingPart], "driver-rear-view-housing", rearJoint);
  if (!housing) { arm.dispose(); sensor.dispose(); return; }
  arm.root.attach(housing.root);
  const original = { parent: source.parent, index: source.parent.children.indexOf(source),
    position: source.position.clone(), quaternion: source.quaternion.clone(), scale: source.scale.clone(),
    matrix: source.matrix.clone(), matrixAutoUpdate: source.matrixAutoUpdate };
  housing.root.attach(source);
  const surface = createRearCameraSurface(source, sensor.camera, plane.normal);
  const restoreSource = () => {
    original.parent.add(source);
    source.position.copy(original.position); source.quaternion.copy(original.quaternion); source.scale.copy(original.scale);
    source.matrix.copy(original.matrix); source.matrixAutoUpdate = original.matrixAutoUpdate;
    const siblings = original.parent.children, index = siblings.indexOf(source);
    siblings.splice(index, 1); siblings.splice(original.index, 0, source);
    source.updateWorldMatrix(true, true);
  };
  if (!surface) { restoreSource(); housing.dispose(); arm.dispose(); sensor.dispose(); return; }
  arm.root.traverse(object => { if (object !== source) object.userData.dynamic = true; });
  // Measure the actual articulated frame once in the reflector's coordinates.
  // The UI projects these cached corners without reading a DOM rectangle.
  const localBounds = new Box3(), point = new Vector3();
  housing.root.updateWorldMatrix(true, true);
  const inverseMirror = surface.mirror.matrixWorld.clone().invert(), toMirror = new Matrix4();
  housing.root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const position = object.geometry.getAttribute("position");
    if (!position) return;
    toMirror.multiplyMatrices(inverseMirror, object.matrixWorld);
    for (let i = 0; i < position.count; i++) {
      localBounds.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(toMirror));
    }
  });
  const frameCorners = [new Vector3(localBounds.min.x, localBounds.min.y, 0),
    new Vector3(localBounds.max.x, localBounds.min.y, 0), new Vector3(localBounds.max.x, localBounds.max.y, 0),
    new Vector3(localBounds.min.x, localBounds.max.y, 0)];
  const eye = new Vector3(), rear = new Vector3().fromArray(BRZ_REAR_VIEW_TARGET);
  const lastEye = new Vector3(NaN, NaN, NaN);
  let active = false, disposed = false;
  return {
    mirror: surface.mirror, source, arm: arm.root, housing: housing.root, frameCorners, camera: sensor.camera, cameraMount: sensor.mount,
    update(next: RearViewFrame) {
      if (disposed) return;
      const enabled = next.active && next.eye.every(Number.isFinite);
      eye.fromArray(next.eye);
      if (enabled && (!active || eye.distanceToSquared(lastEye) > 1e-8)) {
        lastEye.copy(eye);
        aimRearViewMount(frontJoint, rearJoint, center, normal, eye, rear, arm.root.quaternion, housing.root.quaternion);
        arm.root.updateWorldMatrix(true, true);
      } else if (!enabled && active) {
        arm.root.quaternion.identity(); housing.root.quaternion.identity();
        arm.root.updateWorldMatrix(true, true);
      }
      active = enabled;
      surface.update(enabled === next.active ? next : { ...next, active: enabled });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      surface.dispose(); restoreSource(); housing.dispose(); arm.dispose(); sensor.dispose();
    },
  };
}
