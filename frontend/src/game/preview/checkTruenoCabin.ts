import { FrontSide, Mesh, MeshStandardMaterial, Raycaster, Vector3, type Group } from "three";
import { ensure } from "../../assets/fleetGeometryProof.ts";

// Run on the prepared road model before the renderer offsets it for display.
// The two exports share fixed glass, but Pandem splits each door over two draws.
export function checkTruenoCabin(scene: Group, id: string) {
  const pandem = id === "review-trueno-ae86-pandem-v1";
  if (!pandem && id !== "review-trueno-ae86-1985") return;
  const panes: Mesh[] = [];
  let cabin = 0, trim = 0;
  scene.updateMatrixWorld(true);
  scene.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
    const m = mesh.material;
    if (m.userData.cabinWindow) {
      ensure(mesh.visible && m.visible && m.side === FrontSide && m.transparent && m.depthTest &&
        !m.depthWrite && m.opacity > 0 && m.opacity < 1, "Invalid Trueno glass");
      panes.push(mesh);
    }
    const masked = m.name.startsWith("AE86:MI_Cabin");
    if (!masked && m.name !== "AE86:MI_Dashboard1" && m.name !== "AE86:MI_Exhaust1") return;
    ensure(mesh.visible && m.visible && m.depthTest && m.depthWrite && !m.transparent &&
      m.opacity === 1 && m.map && m.alphaTest === (masked ? .5 : 0), "Invalid depth or mask on " + m.name);
    if (m.name === "AE86:MI_Exhaust1") trim++;
    else cabin++;
  });
  ensure(panes.length === (pandem ? 8 : 6) && cabin === 24 && trim === (pandem ? 14 : 11),
    "Trueno glass " + panes.length + " · interior " + cabin + " · trim " + trim);
  // Stop at the centerline when looking in. A ray crossing two surfaces
  // of the same window tints twice, and a missed ray leaves a bare opening.
  const ray = new Raycaster();
  function probe(origin: Vector3, end: Vector3, pane: string) {
    ray.far = origin.distanceTo(end);
    ray.set(origin, end.clone().sub(origin).normalize());
    const hits = ray.intersectObjects(panes, false);
    ensure(hits.length === 1, "Trueno " + pane + " · " + hits.length + " glass layers");
  }
  for (const sign of [-1, 1]) {
    const windows: [string, Vector3, Vector3][] = [
      ["quarter", new Vector3(0, 1.08, -.9), new Vector3(sign * 1.25, 1.08, -.9)],
      ["door", new Vector3(0, 1.075, 0), new Vector3(sign * 1.25, 1.075, 0)],
      [sign < 0 ? "hatch" : "windshield", new Vector3(.2, 1.08, 0), new Vector3(.2, 1.08, sign * 2.6)],
    ];
    for (const [name, inside, outside] of windows) {
      probe(inside, outside, name + " from inside");
      probe(outside, inside, name + " from outside");
    }
  }
}
