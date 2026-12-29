import type { PerspectiveCamera } from "three";

/** Carry the displayed lens through the two camera controllers, including a manually zoomed exit. */
export function copyGarageView(source: PerspectiveCamera, destination: PerspectiveCamera) {
  destination.position.copy(source.position);
  destination.quaternion.copy(source.quaternion);
  destination.fov = source.getEffectiveFOV();
  destination.zoom = 1;
  destination.aspect = source.aspect;
  destination.view = source.view ? { ...source.view } : null;
  destination.updateProjectionMatrix();
  destination.updateMatrixWorld();
}

export type ShowroomBounds = { radius: number; halfHeight: number; centerY: number };

// The camera belongs to the bay. Use the same fit during loading, in the
// reduced preview and after the selected vehicle has finished decoding.
export const bayFrame: ShowroomBounds = {radius:3.45, halfHeight:1.38, centerY:1.38};
// An exterior orbit can pass behind the garage rack even when the eye is
// clamped inside the room. Start drawing inside the clear space around the
// pad. Its 3.89 m radius and the tallest vehicle fit within 4.2 m of the aim.
// The nearest face of the left rack is 5.39 m from the bay center.
export function inspectionNear(near: number, eyeDistance: number) {
  return Math.max(near, eyeDistance - 4.6);
}

export function trialDisplayScale(diameter:number,height:number){
  return Math.min(1.32, 2*bayFrame.radius/diameter, 2*bayFrame.halfHeight/height);
}

/** Fit a turning vehicle's horizontal footprint and projected height inside the open part of the screen. */
export function showroomZoom(bounds: ShowroomBounds, distance: number, elevation: number, fov: number,
  frameHeight: number, availableWidth: number, availableHeight: number) {
  const tan = Math.tan(fov * Math.PI / 360);
  const rise = Math.abs(Math.sin(elevation)), run = Math.cos(elevation);
  const depth = Math.max(.1, distance - bounds.radius * run - bounds.halfHeight * rise);
  const halfHeight = Math.max(.1, bounds.halfHeight * run + bounds.radius * rise);
  // The horizontal projection of a bounding circle has its extremum at the tangent to the eye.
  const sphere = Math.max(.1, Math.hypot(bounds.radius, bounds.halfHeight));
  const horizontal = Math.sqrt(Math.max(.01, distance ** 2 - sphere ** 2)) / sphere;
  return .90 * tan / frameHeight * Math.min(availableWidth * horizontal, availableHeight * depth / halfHeight);
}

type Opening = {left:number;top:number;width:number;height:number};

// A longer vehicle name, loading badge or inspection tools must never move
// the lens. Adopt a new opening only for a resize or explicit catalog swap.
export function createBayOpening() {
  let saved: Opening | null = null, w=0, h=0;
  return (area: Opening | null, width:number, height:number, picking:boolean) => {
    if (width!==w || height!==h) { saved=null; w=width; h=height; }
    if (area?.width && area.height && (!saved || (picking &&
        (Math.abs(area.left-saved.left)>width*.2 || Math.abs(area.top-saved.top)>height*.24)))) {
      saved={...area};
    }
    return saved;
  };
}

// One low three-quarter shot for the entire roster. Use the canvas, never the
// size of a title, a filter drawer or the bounds of an intermediate LOD.
export const vehicleEye = [5.3, 2.02, 6.8] as const;
export const vehicleAimHeight = 1.22;
export function vehicleLens(width:number,height:number) {
  const focal = Math.min(width * (width>height ? .82 : 1.07), height * (height < 460 ? 1.17 : 1.24));
  return 360 / Math.PI * Math.atan(height / (2*focal));
}
// Match the 28vw catalog. The perspective projects the long nose farther
// right than the rear, so leave additional clearance on the mirrored side.
export function vehiclePanelShift(width:number,height:number,left:boolean) {
  return width>height ? width*(left?-.12:height>=460 && width/height>1.52 ? .176 : .15) : 0;
}
export function vehicleFocusY(width:number,height:number,inspecting=false) {
  if(width<=height && !inspecting)return height*.295;
  return height * (width < height ? .43 : .445);
}
