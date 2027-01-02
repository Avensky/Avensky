import { Matrix4, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3, Vector4, type Object3D } from "three";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";

type Cloth = {
  mesh: Mesh;
  skirtLayer: number;
  uniforms: {
    garageLap: { value: number };
    garageSkirtLayer: { value: number };
    garageLiningTuck: { value: number };
    garageSill: { value: number };
    garageSleeve: { value: number };
    garageLeftElbow: { value: Vector3 };
    garageLeftWrist: { value: Vector3 };
    garageRightElbow: { value: Vector3 };
    garageRightWrist: { value: Vector3 };
    garageBindSide: { value: Vector4 };
    garageToCar: { value: Matrix4 };
    garageToCloth: { value: Matrix4 };
    garageRim: { value: Vector3 };
    garageRadius: { value: number };
  };
};

const wardrobes = new WeakMap<Object3D, Cloth[]>();

function visibleOuterSkirt({ mesh, skirtLayer }: Cloth) {
  if (skirtLayer !== 1 || !mesh.geometry.drawRange.count) return false;
  for (let part: Object3D | null = mesh; part; part = part.parent) {
    if (!part.visible) return false;
  }
  return true;
}

function sleeveSide(bone: Object3D) {
  for (let joint: Object3D | null = bone; joint; joint = joint.parent) {
    const side = /^(?:clavicle|upperarm|lowerarm|hand)_(l|r)$/.exec(joint.name)?.[1];
    if (side) return side === "l" ? 1 : -1;
  }
  return 0;
}

/** Keep each cuff attached to its authored arm even when the wrists cross.
 * Joint slots belong to this mesh's palette; no source vertex stream changes. */
function sleeveOwnership(mesh: Mesh) {
  const sides = mesh instanceof SkinnedMesh ? mesh.skeleton.bones.map(sleeveSide) : [];
  const matches = (side: number) => {
    const ranges: [number, number][] = [];
    sides.forEach((value, index) => {
      if (value !== side) return;
      const previous = ranges.at(-1);
      if (previous && previous[1] === index - 1) previous[1] = index;
      else ranges.push([index, index]);
    });
    return ranges.map(([from, to]) => from === to ? `joint == ${from}.0`
      : `(joint >= ${from}.0 && joint <= ${to}.0)`).join(" || ") || "false";
  };
  return `float garageArmSide(float joint) {
    if (${matches(1)}) return 1.0;
    if (${matches(-1)}) return -1.0;
    return 0.0;
  }`;
}

/** Drape the seated skirt after skinning so its folds clear the real rim. */
export function cockpitWardrobe(driver: Object3D, vehicle?: VehicleModelId) {
  let cloth = wardrobes.get(driver);
  if (!cloth) {
    cloth = [];
    const prepared = new Set<MeshStandardMaterial>();
    driver.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return;
      const piece = mesh.userData.clothingPiece;
      // Vesper's shoes share the MAT_ClothLower name with both skirts.
      // Keep the boots on their bones when the left foot reaches the outer tread.
      if (piece === "shoes" || mesh.name.startsWith("CLOTH_FEET")) return;
      const sleeve = mesh.name === "CLOTH_ARMS_SLEEVES" || piece === "sleeves";
      const skirt = piece === "skirt" || piece === "underskirt";
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!(material instanceof MeshStandardMaterial) || (!skirt && !sleeve && material.name !== "MAT_ClothLower")
          || driver.name !== "garage-villager-female" || prepared.has(material)) continue;
        prepared.add(material);
        // Unweighted seam vertices use the original model-space side. The
        // skinned position cannot identify ownership after the arms cross.
        driver.updateWorldMatrix(true, false);
        mesh.updateWorldMatrix(true, false);
        const bind = new Matrix4().copy(driver.matrixWorld).invert().multiply(mesh.matrixWorld).elements;
        const ownership = sleeveOwnership(mesh);
        const uniforms = {
          garageSkirtLayer: { value: 0 }, garageLiningTuck: { value: 0 },
          garageLap: { value: 0 }, garageSill: { value: 0 },
          garageSleeve: { value: sleeve ? 1 : 0 },
          garageLeftElbow: { value: new Vector3() }, garageLeftWrist: { value: new Vector3() },
          garageRightElbow: { value: new Vector3() }, garageRightWrist: { value: new Vector3() },
          garageBindSide: { value: new Vector4(bind[0], bind[4], bind[8], bind[12]) },
          garageToCar: { value: new Matrix4() },
          garageToCloth: { value: new Matrix4() },
          garageRim: { value: new Vector3() },
          garageRadius: { value: 0 },
        };
        const previous = material.onBeforeCompile;
        const key = material.customProgramCacheKey();
        material.onBeforeCompile = (shader, renderer) => {
          previous.call(material, shader, renderer);
          Object.assign(shader.uniforms, uniforms);
          shader.vertexShader = `
            uniform float garageLap;
            uniform float garageSkirtLayer;
            uniform float garageLiningTuck;
            uniform float garageSill;
            uniform float garageSleeve;
            uniform vec3 garageLeftElbow;
            uniform vec3 garageLeftWrist;
            uniform vec3 garageRightElbow;
            uniform vec3 garageRightWrist;
            uniform vec4 garageBindSide;
            ${ownership}
            vec3 drapeCuff(vec3 p, vec3 elbow, vec3 wrist) {
              vec3 along = wrist - elbow;
              float t = clamp(dot(p - elbow, along) / max(dot(along, along), 0.00001), 0.0, 1.0);
              vec3 axis = elbow + along * t;
              vec3 offset = p - axis;
              float radius = mix(0.12, 0.045, smoothstep(0.30, 1.0, t));
              float envelope = 1.0 - smoothstep(0.25, 0.38, length(offset));
              float weight = smoothstep(0.15, 0.75, t) * envelope * garageLap;
              return mix(p, axis + offset * min(1.0, radius / max(length(offset), 0.0001)), weight);
            }
            uniform mat4 garageToCar;
            uniform mat4 garageToCloth;
            uniform vec3 garageRim;
            uniform float garageRadius;
          ` + shader.vertexShader.replace("#include <begin_vertex>", `
            #include <begin_vertex>
            float garageSleeveOwner = dot(garageBindSide, vec4(position, 1.0));
            #ifdef USE_SKINNING
              float armWeight = dot(skinWeight, vec4(garageArmSide(skinIndex.x), garageArmSide(skinIndex.y),
                garageArmSide(skinIndex.z), garageArmSide(skinIndex.w)));
              if (abs(armWeight) > 0.001) garageSleeveOwner = armWeight;
            #endif
          `).replace("#include <skinning_vertex>", `
            #include <skinning_vertex>
            if (garageLap > 0.0) {
              vec3 lap = (garageToCar * vec4(transformed, 1.0)).xyz;
              if (garageSleeve > 0.5) {
                lap = garageSleeveOwner >= 0.0 ? drapeCuff(lap, garageLeftElbow, garageLeftWrist)
                  : drapeCuff(lap, garageRightElbow, garageRightWrist);
                // Rest loose left cuffs on the BRZ's sloped window seal.
                // Leave the upper sleeve and steering hand free to move.
                if (garageSill > 0.0 && garageSleeveOwner >= 0.0) {
                  float contact = garageSill * smoothstep(0.655, 0.711, lap.x);
                  float ledge = 0.826 - 0.033 * lap.z;
                  lap.y += contact * max(0.0, ledge - lap.y);
                }
              } else {
                vec3 delta = lap - garageRim;
                // Pedal motion can carry the hem as far as the dashboard.
                // Keep it below the rim all the way into the footwell.
                float drape = garageLap * smoothstep(-0.43, -0.20, delta.z);
                float ceiling = garageRim.y - garageRadius - 0.035;
                float width = garageRadius + 0.025;
                float doorWidth = width;
                vec2 liningTuck = vec2(0.0);
                if (garageSkirtLayer > 0.0) {
                  // The brake and clutch lift the knees either side of the
                  // low rim. Keep the center low and leave the console clear.
                  float knees = smoothstep(-0.17, -0.075, delta.z) * (1.0 - smoothstep(0.105, 0.20, delta.z));
                  float height = 0.510 + 0.038 * smoothstep(0.022, 0.092, abs(delta.x))
                    + 0.018 * smoothstep(0.062, 0.137, delta.x);
                  ceiling += knees * max(0.0, height - ceiling);
                  // Make room on the door side as the left shoe clears the clutch.
                  doorWidth = mix(width, 0.237, knees);
                  // Keep the folds distinct. Under the Village skirt, lower the lining
                  // over the knees and draw the door-side fold in after the width clamp.
                  float fold = max(0.0, lap.y - ceiling);
                  ceiling += 0.006 * fold / (0.15 + fold) - (garageSkirtLayer - 1.0) * 0.006 - garageLiningTuck * 0.007 * knees;
                  liningTuck = vec2(0.018, 0.010) * garageLiningTuck * knees * smoothstep(0.195, 0.235, delta.x);
                }
                lap.y = mix(lap.y, min(lap.y, ceiling), drape);
                lap.x = mix(lap.x, garageRim.x + clamp(delta.x, -width, doorWidth), drape * 0.9);
                lap.xz -= drape * liningTuck;
              }
              transformed = (garageToCloth * vec4(lap, 1.0)).xyz;
            }
          `);
        };
        material.customProgramCacheKey = () => key + "|garage-seated-drape-v8|" + ownership;
        material.needsUpdate = true;
        const skirtLayer = mesh.name === "CLOTH_BOTTOM_SKIRT" ? 1 : mesh.name === "CLOTH_UNDER_UNDERSKIRT" ? 2 : 0;
        cloth!.push({ mesh, uniforms, skirtLayer });
      }
    });
    wardrobes.set(driver, cloth);
  }
  const inverse = new Matrix4();
  const leftElbow = driver.getObjectByName("lowerarm_l"), leftWrist = driver.getObjectByName("hand_l");
  const rightElbow = driver.getObjectByName("lowerarm_r"), rightWrist = driver.getObjectByName("hand_r");
  const seatedDress: { mesh: Mesh; index: number }[] = [];
  driver.getObjectByName("wardrobe-local-tennis-dress")?.traverse(part => {
    if (!(part instanceof Mesh)) return;
    const index = part.morphTargetDictionary?.Seated;
    if (index !== undefined && part.morphTargetInfluences) seatedDress.push({ mesh: part, index });
  });
  const setSeatedDress = (amount: number) => {
    for (const { mesh, index } of seatedDress) mesh.morphTargetInfluences![index] = amount;
  };
  return {
    sample(car: Object3D, rim: Vector3, radius: number, amount: number, windowRest = 0) {
      setSeatedDress(amount);
      car.updateWorldMatrix(true, false);
      inverse.copy(car.matrixWorld).invert();
      const layered = vehicle === "brz" && cloth.some(visibleOuterSkirt);
      for (const { mesh, uniforms, skirtLayer } of cloth) {
        mesh.updateWorldMatrix(true, false);
        uniforms.garageToCar.value.multiplyMatrices(inverse, mesh.matrixWorld);
        uniforms.garageToCloth.value.copy(uniforms.garageToCar.value).invert();
        uniforms.garageRim.value.copy(rim);
        uniforms.garageRadius.value = radius;
        uniforms.garageLap.value = amount;
        uniforms.garageSkirtLayer.value = vehicle === "brz" ? skirtLayer : 0;
        uniforms.garageLiningTuck.value = layered && skirtLayer === 2 ? 1 : 0;
        uniforms.garageSill.value = Math.min(1, windowRest * 2);
        if (uniforms.garageSleeve.value && leftElbow && leftWrist && rightElbow && rightWrist) {
          car.worldToLocal(leftElbow.getWorldPosition(uniforms.garageLeftElbow.value));
          car.worldToLocal(leftWrist.getWorldPosition(uniforms.garageLeftWrist.value));
          car.worldToLocal(rightElbow.getWorldPosition(uniforms.garageRightElbow.value));
          car.worldToLocal(rightWrist.getWorldPosition(uniforms.garageRightWrist.value));
        }
      }
    },
    stop() {
      setSeatedDress(0);
      for (const { uniforms } of cloth) uniforms.garageLap.value = 0;
    },
  };
}
