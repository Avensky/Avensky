import { miataIndicators } from "./sportsOptics.ts";
import { driveLights } from "../lightbody/runtime.mjs";
import { bindSupra98Lights } from "./supra98Surfaces.ts";
import { hasFleetPopups } from "./popupWink.ts";
import { InstancedMesh, Vector2, type Matrix4, type Object3D } from "three";
import { VehicleFlags } from "../../store/input/protocol/inputMasks.ts";
import { prepareRoadLampSurface } from "./roadLampSurface.ts";
import { SERVICE_BRAKE_LAMP } from "./roadLensData.ts";
import { hideGr86LightMap } from "./gr86Lamps.ts";
import { measureReviewLamps } from "./reviewLamps.ts";

import { completeRoadLamps } from "./completeRoadLamps.ts";

// Match the one-second cadence and separate blink phases of ExteriorMarkers.
export function prepareReviewLampDraw(id: string, root: Object3D, semiHitch?: Matrix4) {
  const measured = completeRoadLamps(id, root, measureReviewLamps(id, root));
  if (!measured) return;
  const draw = prepareRoadLampSurface(measured.geometry, 1);
  if (!draw.geometry.hasAttribute("lensLocal")) {
    draw.dispose();
    return;
  }
  const popupPower = hasFleetPopups(id) ? new Vector2(1, 1) : undefined;
  if (popupPower) {
    draw.material.defines.POPUP_LAMPS = 1;
    draw.material.uniforms.popupPower = { value: popupPower };
  }
  const signals = miataIndicators(id, root);
  // With both front bulbs installed the halo must not double as a turn
  // signal. The dedicated amber chambers at the rear keep roles 6 and 7.
  if (signals) draw.geometry.attributes.turnEdge.array.fill(0);
  const restoreGr86 = hideGr86LightMap(id, root);
  const a80 = id === "stage-supra-1998" ? bindSupra98Lights(root, draw.geometry) : undefined;
  const backup = a80?.reversePower ?? draw.material.uniforms.reversePower;
  const mesh = new InstancedMesh(draw.geometry, draw.material, 1);
  if (semiHitch) {
    draw.material.defines.SEMI_HITCH = 1;
    draw.material.uniforms.semiHitch = { value: semiHitch };
    mesh.frustumCulled = false;
  }
  mesh.renderOrder = 2;
  mesh.visible = false;
  return {
    mesh, popupPower,
    update(mask: number, cluster: number, elapsed = 0, reversing = false, speed = 0) {
      const night = cluster & 8 ? 2 : mask & VehicleFlags.HEADLIGHTS ? 1 : 0;
      const brake = Number(measured.brakes > 0 && Boolean(cluster & SERVICE_BRAKE_LAMP));
      const phase = elapsed % 1 < .5 ? 2 : 1;
      const left = mask & (VehicleFlags.BLINKER_LEFT | VehicleFlags.HAZARDS) ? phase : 0;
      const right = mask & (VehicleFlags.BLINKER_RIGHT | VehicleFlags.HAZARDS) ? phase : 0;
      signals?.(left === 2, right === 2);
      if (id === "review-lightbody-85" && driveLights(root, {
        headlights: night > 0, high: night === 2, brake: !!brake,
        left: left === 2, right: right === 2, reverse: reversing, speed,
      })) {
        mesh.visible = false;
        return;
      }
      if (draw.state.getX(0) === night && draw.state.getY(0) === brake &&
          draw.state.getZ(0) === left && draw.state.getW(0) === right &&
          (!backup || backup.value === Number(reversing))) return;
      if (backup) backup.value = Number(reversing);
      mesh.visible = Boolean(night || brake || left === 2 || right === 2 || backup?.value);
      draw.state.setXYZW(0, night, brake, left, right);
      a80?.power.set(night, brake, left, right);
      draw.upload();
    },
    dispose() {
      signals?.(false, false);
      restoreGr86?.();
      a80?.dispose();
      mesh.dispose();
      draw.dispose();
    },
  };
}
