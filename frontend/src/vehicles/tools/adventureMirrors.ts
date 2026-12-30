import {
  CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshStandardMaterial,
  Shape, ShapeGeometry, TubeGeometry, Vector3, type BufferGeometry, type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { finishReflection } from "./fleetReflections.ts";

function mirrorPane() {
  // Rounded, nearly square insert. Its front normal initially faces +Z.
  const glass = new Shape();
  glass.moveTo(-.052, -.079);
  glass.lineTo(.052, -.079);
  glass.quadraticCurveTo(.073, -.079, .073, -.058);
  glass.lineTo(.073, .058);
  glass.quadraticCurveTo(.073, .079, .052, .079);
  glass.lineTo(-.052, .079);
  glass.quadraticCurveTo(-.073, .079, -.073, .058);
  glass.lineTo(-.073, -.058);
  glass.quadraticCurveTo(-.073, -.079, -.052, -.079);
  return new ShapeGeometry(glass, 4).rotateY(Math.PI).translate(0, 0, -.040);
}

// This open-sided Wrangler has no doors or factory mirror assemblies.
// Mount on the two solid windshield hinge pillars, in the vehicle frame.
// Both housings share one draw, with another for the two reflective panes.
export function fitAdventureMirrors(id: string, root: Object3D) {
  if (id !== "review-wrangler-adventure-rubicon" || root.getObjectByName("adventure-pillar-mirrors")) return;
  const post = root.getObjectByName("Object_354");
  if (!(post instanceof Mesh) || post.material.name !== "vehicle_generic_smallspecmap_PRIMARY.004" ||
      post.geometry.index?.count !== 57444) return;
  const p = post.geometry.attributes.position;
  if (p?.count !== 14734 || Math.abs(p.getX(0) + .52161) > .0001 ||
      Math.abs(p.getY(0) - 1.026808) > .0001 || Math.abs(p.getZ(0) - 1.812651) > .0001) return;

  const frames: BufferGeometry[] = [], panes: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    // Aim both faces rearward and toward the left-hand driving position.
    // The passenger side needs a larger angle to see across the cabin.
    const aim = (g: BufferGeometry) => g.rotateX(.055).rotateY(side === 1 ? .32 : -.47)
      .translate(side * .894, 1.403, .490);
    const path = new CatmullRomCurve3([
      new Vector3(side * .781, 1.244, .606), new Vector3(side * .821, 1.246, .588),
      new Vector3(side * .871, 1.266, .515), new Vector3(side * .882, 1.318, .496),
    ]);
    frames.push(
      new RoundedBoxGeometry(.034, .083, .062, 1, .009).translate(side * .781, 1.244, .606),
      new TubeGeometry(path, 9, .016, 10).toNonIndexed(),
      new CylinderGeometry(.030, .022, .033, 12).translate(side * .882, 1.301, .496).toNonIndexed(),
      aim(new RoundedBoxGeometry(.169, .183, .074, 1, .025)),
      aim(new RoundedBoxGeometry(.160, .173, .017, 1, .008).translate(0, 0, -.029)),
    );
    panes.push(aim(mirrorPane()));
  }
  const finish = new MeshStandardMaterial({ name: "Pillar mirror housing", color: 0x272c31, roughness: .48, metalness: .12 });
  const glass = new MeshStandardMaterial({ name: "Pillar mirror glass" });
  finishReflection(glass, "mirror");
  const frame = new Mesh(mergeGeometries(frames), finish);
  frame.castShadow = frame.receiveShadow = true;
  const faces = new Mesh(mergeGeometries(panes), glass);
  const pair = new Group();
  pair.name = "adventure-pillar-mirrors";
  pair.add(frame, faces);
  root.add(pair);
  return () => {
    if (!pair.children.length) return;
    pair.removeFromParent();
    pair.clear();
    frame.geometry.dispose();
    faces.geometry.dispose();
    finish.dispose();
    glass.dispose();
  };
}
