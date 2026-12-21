import { BufferAttribute, MathUtils, Matrix4, MeshStandardMaterial, SkinnedMesh, Vector3, type BufferGeometry, type Object3D } from "three";

// Some deep pleats turn their original normals almost completely inward.
// Once the skirt spreads, those faces reflect the rim light as long bright
// strips. Read the original fold depth before correcting the light direction.
function shadePleats(geometry: BufferGeometry, source: BufferGeometry) {
  const { position } = source.attributes;
  const { normal, tangent } = geometry.attributes;
  if (!normal) return;
  const color = new BufferAttribute(new Float32Array(position.count * 3).fill(1), 3);
  geometry.setAttribute("color", color);
  const outward = new Vector3(), fold = new Vector3(), along = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i) - .022;
    const radius = Math.hypot(x, z);
    if (radius < .001 || y >= 1.03) continue;
    outward.set(x, .36 * radius, z).normalize();
    // Shade the recesses and tucked faces of the original flaps. A neutral
    // multiplier keeps the outfit dye and fades away at the waistband.
    const facing = fold.fromBufferAttribute(normal, i).dot(outward);
    const ridge = MathUtils.smoothstep(radius + .305 * y, .37, .506);
    const shade = (.28 + .92 * ridge) * (.54 + .46 * MathUtils.smoothstep(facing, -.75, .48));
    const light = MathUtils.lerp(shade, 1, MathUtils.smoothstep(y, .81, .98));
    color.setXYZ(i, light, light, light);
    fold.projectOnPlane(outward).multiplyScalar(.35).add(outward).normalize();
    // Fade into the authored waistband. Preserve UV handedness when
    // reorienting the tangent frame for the fine weave.
    fold.lerp(along.fromBufferAttribute(normal, i), MathUtils.smoothstep(y, .92, 1.03)).normalize();
    normal.setXYZ(i, fold.x, fold.y, fold.z);
    if (tangent) {
      along.fromBufferAttribute(tangent, i).projectOnPlane(fold).normalize();
      tangent.setXYZ(i, along.x, along.y, along.z);
    }
  }
}

// The fitted normals already point out of the skirt, even on the returning
// side of a pleat. Three flips those back faces again for double-sided cloth,
// creating bright slivers. Keep both sides visible with one lighting direction.
function lightPleats(cloth: MeshStandardMaterial) {
  const compile = cloth.onBeforeCompile, cacheKey = cloth.customProgramCacheKey;
  const key = cacheKey.call(cloth);
  const relief = cloth.normalScale.clone();
  const vertexColors = cloth.vertexColors;
  cloth.vertexColors = true;
  cloth.normalScale.multiplyScalar(.30);
  cloth.customProgramCacheKey = () => key + "|hub-pleats";
  cloth.onBeforeCompile = (shader, renderer) => {
    compile.call(cloth, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
      #include <normal_fragment_maps>
      #ifdef DOUBLE_SIDED
        normal *= faceDirection;
      #endif
    `).replace("#include <lights_fragment_end>", `
      #include <lights_fragment_end>
      // Keep the rim light from washing out the folds on dark cloth.
      reflectedLight.directSpecular *= 0.42;
      reflectedLight.indirectSpecular *= 0.42;
    `);
  };
  cloth.needsUpdate = true;
  return () => {
    cloth.normalScale.copy(relief);
    cloth.vertexColors = vertexColors;
    cloth.onBeforeCompile = compile;
    cloth.customProgramCacheKey = cacheKey;
    cloth.needsUpdate = true;
  };
}

// Vesper's stock skirt and petticoat have different topology. Their original
// shin weights pull adjacent folds in opposite directions on a long step.
// Fit in the shared bind space (metres), preserving both hems and the waist.
function fitLayer(mesh: SkinnedMesh, pelvis: number, inner: boolean) {
  const source = mesh.geometry;
  const geometry = source.clone();
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const front = new BufferAttribute(new Float32Array(position.count * 3), 3);
  const back = new BufferAttribute(new Float32Array(position.count * 3), 3);
  const gather = new BufferAttribute(new Float32Array(position.count * 3), 3);
  const lift = new BufferAttribute(new Float32Array(position.count * 3), 3);
  const fold = new BufferAttribute(new Float32Array(position.count * 3), 3);
  // The outer waistband slopes across .97 m. Stop between rows so its
  // overlapping edges keep their original skinning together on a backstep.
  const waist = inner ? .97 : .95;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    // Round the top of the bent waist and carry the hem up with the knees.
    // Keep each horizontal row ordered even when the tuck is at its deepest.
    lift.setXYZ(i, 0, .14 * MathUtils.clamp((.90 - y) / .62, 0, 1), 0);
    fold.setXYZ(i, 0, -.32 * Math.max(0, y - .79), 0);
    if (y >= waist) continue;
    const x = position.getX(i), z = position.getZ(i) - .022;
    const radius = Math.hypot(x, z);
    if (radius < .001) continue;
    const face = z / radius;
    // Keep the gathered lining inside the shell, with room for both shins.
    // Flare the whole outer panel to clear the lining. A common minimum
    // radius collapsed the overlapping edges onto each other. Retain 82%
    // of the original fold depth at the hem and the full shape at the waist.
    const lower = 1 - MathUtils.smoothstep(y, .19, .47);
    const r = inner ? .239 + .045 * lower + .030 * MathUtils.smoothstep(radius, .04, .34)
      : MathUtils.lerp(.128 + .82 * radius, radius, MathUtils.smoothstep(y, .38, .75));
    position.setXYZ(i, x * r / radius, y, .022 + z * r / radius);
    skinIndex.setXYZW(i, pelvis, 0, 0, 0);
    skinWeight.setXYZW(i, 1, 0, 0, 0);
    // A common, linear lift below the waist keeps the ruffle below the
    // outer hem even when the running knee and trailing heel are both high.
    const hem = MathUtils.clamp((.96 - y) / .69, 0, 1);
    const knee = 1 - MathUtils.smoothstep(y, .63, .96);
    const forward = MathUtils.smoothstep(face, -.5, .64) * knee;
    const rear = MathUtils.smoothstep(-face, -.5, .64) * (1 - MathUtils.smoothstep(y, .35, .91));
    fold.setZ(i, -.05 * forward * MathUtils.smoothstep(hem, .55, .95));
    // Only the wider folds have room to move less than the knee and heel.
    // Keep the lining and deep pleats together and preserve the vertical lift.
    const travel = inner ? 1 : 1 - .18 * MathUtils.clamp((r - .30) / .16, 0, 1);
    front.setXYZ(i, 0, .62 * hem * forward, travel * forward * (1 - .05 * hem));
    back.setXYZ(i, 0, .35 * hem * rear, -travel * rear);
    gather.setXYZ(i, 0, (.12 * forward + .07 * rear + .036) * hem,
      travel * (.085 * forward - .025 * rear));
  }
  if (!inner) shadePleats(geometry, source);
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [front, back, gather, lift, fold];
  const original = mesh.morphTargetInfluences;
  return {
    // A deep two-hand brace folds the waistband through the front pleats.
    // Adjust only the fitted copy, on entering and leaving the brace.
    brace(active: boolean) {
      const bind = source.attributes;
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) < waist) continue;
        if (active) {
          skinIndex.setXYZW(i, pelvis, 0, 0, 0);
          skinWeight.setXYZW(i, 1, 0, 0, 0);
        } else {
          for (let j = 0; j < 4; j++) {
            skinIndex.setComponent(i, j, bind.skinIndex.getComponent(i, j));
            skinWeight.setComponent(i, j, bind.skinWeight.getComponent(i, j));
          }
        }
      }
      skinIndex.needsUpdate = skinWeight.needsUpdate = true;
    },
    apply(weights: number[]) {
      mesh.geometry = geometry;
      mesh.morphTargetInfluences = weights;
    },
    reset() {
      mesh.geometry = source;
      mesh.morphTargetInfluences = original;
    },
    dispose() { geometry.dispose(); },
  };
}

/** Only the two bundled meshes use this fit. Leave optional wardrobe pieces,
 * hidden layers, other rigs and seated animation under their own controllers.
 */
export function createHubSkirt(root: Object3D) {
  if (root.userData.animationRigName !== "Vesper") return;
  const outer = root.getObjectByName("CLOTH_BOTTOM_SKIRT");
  const inner = root.getObjectByName("CLOTH_UNDER_UNDERSKIRT");
  if (!(outer instanceof SkinnedMesh) || !(inner instanceof SkinnedMesh) || !outer.visible || !inner.visible ||
      outer.skeleton !== inner.skeleton || outer.morphTargetInfluences || inner.morphTargetInfluences) return;
  // Prepared outfits own a separate material per piece. Reduce the baked
  // crease relief only while using the fitted mesh, never on a shared lining.
  const cloth = outer.material instanceof MeshStandardMaterial && outer.material !== inner.material
    ? outer.material : undefined;
  let restoreLighting: (() => void) | undefined;
  const { bones, boneInverses } = outer.skeleton;
  const pelvis = bones.findIndex(b => b.name === "pelvis");
  const [leftKnee, rightKnee, leftAnkle, rightAnkle] = ["calf_l", "calf_r", "foot_l", "foot_r"].map(name => bones.find(b => b.name === name));
  if (pelvis < 0 || !leftKnee || !rightKnee || !leftAnkle || !rightAnkle) return;
  const layers = [fitLayer(outer, pelvis, false), fitLayer(inner, pelvis, true)];
  const bind = boneInverses[pelvis].clone().invert();
  const relative = new Matrix4(), point = new Vector3();
  const forward = (joint: Object3D) => point.setFromMatrixPosition(joint.matrixWorld).applyMatrix4(relative).z;
  const weights = [0, 0, 0, 0, 0];
  let active = false, bracing = false;
  function reset() {
    if (!active) return;
    for (const layer of layers) layer.reset();
    restoreLighting?.();
    restoreLighting = undefined;
    weights.fill(0);
    active = false;
  }
  return {
    update(run: number, dt?: number, vault?: number, ledge?: number) {
      // A loaded hang and the first half of the press fold the waist
      // much like a rail brace. Keep the pleats attached until release.
      const brace = (vault !== undefined && vault < .30) || (ledge !== undefined && ledge < .59);
      if (bracing !== brace) {
        for (const layer of layers) layer.brace(brace);
        bracing = brace;
      }
      if (!active) {
        for (const layer of layers) layer.apply(weights);
        if (cloth) restoreLighting = lightPleats(cloth);
        active = true;
      }
      // Express the posed legs in the pelvis bind frame. Actor travel,
      // heading and the height of the floor cannot stretch the cloth.
      relative.copy(bones[pelvis].matrixWorld).invert().premultiply(bind);
      const knee = Math.max(forward(leftKnee), forward(rightKnee));
      const left = forward(leftAnkle), right = forward(rightAnkle);
      const front = Math.max(knee - .113, Math.max(left, right) - .09);
      // The flared hem already clears much of the trailing step. Let both
      // layers hang closer on walks and follow more of the heel on runs.
      const rear = (-Math.min(left, right) - .063) * MathUtils.lerp(.76, .93, run);
      // Give the step immediate clearance and let the fabric settle behind
      // it. Scrubbed previews omit dt so a seek never depends on prior poses.
      const retain = dt === undefined ? 0 : Math.exp(-7 * dt);
      const hold = ledge !== undefined ? (.24 + .25 * MathUtils.smoothstep(ledge, .05, .26))
        * (1 - MathUtils.smoothstep(ledge, .36, .56))
        : vault === undefined ? 0 : MathUtils.smoothstep(vault, 0, .10)
        * (1 - MathUtils.smoothstep(vault, .16, .27));
      weights[0] = Math.min(.45, Math.max(front * (1 - .63 * hold), weights[0] * retain));
      weights[4] = hold;
      weights[3] = ledge !== undefined ? MathUtils.smoothstep(ledge, .34, .62) *
        (1 - MathUtils.smoothstep(ledge, .64, .94))
        : vault === undefined ? 0 : MathUtils.smoothstep(vault, .12, .31)
        * (1 - MathUtils.smoothstep(vault, .54, .94));
      weights[1] = Math.min(.46, Math.max(rear, weights[1] * retain));
      weights[2] = run;
    },
    reset,
    dispose() {
      reset();
      for (const layer of layers) layer.dispose();
    },
  };
}
