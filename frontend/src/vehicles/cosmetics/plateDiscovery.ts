import { Box3, Matrix4, Mesh, Raycaster, Vector3, type Object3D } from "three";
import { registrationFace } from "./plateFits.ts";

type Face = Parameters<typeof registrationFace>[0];
export type RegistrationMount = { host: Mesh; face: Face; toHost?: Matrix4 };

// A dedicated material is only a lead. A combined bumper, a bracket, a lamp
// or two ends merged into a single primitive must not become a plate.
const lettering = /^(?:(?:vehicle[_. -]?)?(?:licen[cs]e|lisence|registration|number)?[_. -]?plate(?:[_. -]?\d+)?|.*manufacturerplate(?:[a-z])?_(?:material\d*|[0-9a-f]{6,12}))$/i;
const hardware = /frame|screw|bolt|bracket|light|bulb|backing|background|holder|badge|emblem|logo|brake|steering|pedal/i;

export function discoverPlateMounts(root: Object3D) {
  const hosts: Mesh[] = [];
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || "isInstancedMesh" in mesh || "isSkinnedMesh" in mesh ||
        Array.isArray(mesh.material) || !mesh.material.visible || !mesh.geometry.attributes.position) return;
    const {name} = mesh.material;
    if (lettering.test(name) && !hardware.test(mesh.name + " " + name)) hosts.push(mesh);
  });
  const mounts: RegistrationMount[] = [];
  if (!hosts.length) return { mounts, candidates: 0 };
  root.updateWorldMatrix(true, true);
  const frame = root.parent?.matrixWorld.clone() ?? new Matrix4();
  const local = frame.clone().invert();
  const bounds = new Box3();
  const obstacles: {mesh: Mesh, box: Box3}[] = [];
  root.traverseVisible(mesh => {
    if (!(mesh instanceof Mesh) || !mesh.geometry.attributes.position) return;
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box: Box3 = geometry.boundingBox.clone().applyMatrix4(local.clone().multiply(mesh.matrixWorld));
    bounds.union(box);
    obstacles.push({mesh, box});
  });
  const center = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3());
  const point = new Vector3();
  for (const host of hosts) {
    const transform = local.clone().multiply(host.matrixWorld);
    if (Math.abs(transform.determinant()) < 1e-15) continue;
    const positions = host.geometry.attributes.position;
    if (positions.count < 4 || positions.count > 12000) continue;
    const box = new Box3();
    let y = 0, z = 0, yy = 0, yz = 0;
    for (let i=0; i<positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(transform);
      box.expandByPoint(point);
      y += point.y; z += point.z;
      yy += point.y * point.y; yz += point.y * point.z;
    }
    const at = box.getCenter(new Vector3()), span = box.getSize(new Vector3());
    const side = Math.sign(at.z - center.z);
    if (!side || Math.sign(at.z)!==side || Math.abs(at.x-center.x) > size.x*.22 ||
        Math.abs(at.z-center.z) < size.z*.38 || span.x < .21 || span.x > .57 ||
        span.y < .075 || span.y > .2 || span.x/span.y < 1.5 || span.x/span.y > 6) continue;
    const slope = (yz - y*z/positions.count) / (yy - y*y/positions.count);
    if (!Number.isFinite(slope) || Math.abs(slope) > .55) continue;
    let near = Infinity, far = -Infinity;
    for (let i=0; i<positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(transform);
      const depth = side*(point.z - slope*(point.y-at.y));
      near = Math.min(near, depth); far = Math.max(far, depth);
    }
    if (far-near > .009) continue;
    const face = { x: at.x*1000, y: at.y*1000, z: side*far*1000,
      width: span.x*1000+2, height: span.y*1000+2, slope };
    const fit = registrationFace(face);
    const w = Math.max(face.width, fit.width+4)/2000;
    const h = Math.max(face.height, fit.height+4)/2000;
    const range = new Box3().setFromCenterAndSize(at,
      new Vector3(2*w, 2*h, 2*(.02+h*Math.abs(slope))));
    if (side>0) range.max.z = bounds.max.z+.01; else range.min.z = bounds.min.z-.01;
    const nearby = obstacles.filter(o=>o.mesh!==host && range.intersectsBox(o.box)).map(o=>o.mesh);
    if (nearby.length) {
      const ray = new Raycaster();
      const direction = new Vector3(0,0,-side).transformDirection(frame);
      const origin = new Vector3(), end = new Vector3();
      let blocked = false;
      for (const dx of [-w,-w/2,0,w/2,w]) {
        for (const dy of [-h,0,h]) {
          origin.set(at.x+dx,at.y+dy,side>0?range.max.z:range.min.z).applyMatrix4(frame);
          end.set(at.x+dx,at.y+dy,side*(far+.0005)+slope*dy).applyMatrix4(frame);
          ray.set(origin,direction);
          ray.far = origin.distanceTo(end);
          if (ray.intersectObjects(nearby,false).length) { blocked=true; break; }
        }
        if (blocked) break;
      }
      if (blocked) continue;
    }
    mounts.push({host, face, toHost: transform.invert()});
  }
  // Duplicate candidates on the same end usually indicate decal layers.
  return {candidates:hosts.length, mounts:mounts.filter(m=>mounts.filter(n=>Math.sign(n.face.z)===Math.sign(m.face.z)).length===1)};
}
