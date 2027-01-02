import { DoubleSide, Mesh, MeshStandardMaterial, type Object3D } from "three";

// Only for a newly decoded, privately owned scene. These flat, tinted panes
// have a single sheet of triangles and no transmission or inner glass shell.
// Keep both faces visible while submitting each pane just once.
export function preparePreviewGlazing(root: Object3D, slot: string) {
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const pane = node.material;
    if (pane instanceof MeshStandardMaterial && pane.name === slot &&
        pane.side === DoubleSide && pane.transparent && !pane.depthWrite &&
        pane.opacity > 0 && pane.opacity < 1 && !pane.alphaTest &&
        !("transmission" in pane && pane.transmission)) {
      pane.forceSinglePass = true;
    }
  });
}
