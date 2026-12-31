import { Mesh, type Object3D } from "three";

/** First person keeps the selected body/hands while hiding only head-mounted
 * surfaces around the camera. Restore exact authored visibility on exit. */
export function createDriverViewMask(root: Object3D, fittedHair?: Object3D) {
  const parts: Object3D[] = [];
  root.traverse(object => {
    const materials = object instanceof Mesh ? (Array.isArray(object.material) ? object.material : [object.material]) : [];
    if (object === fittedHair || /(?:HEAD_FACE|HAIR_|ACC_HAT|bonnet|scalp-cap|short-hair|glasses|tearline|face-focus|eye-focus)/i.test(object.name)
      || materials.some(material => /SkinFace|Hair|Lash|Cornea|Eye|Brow|Teeth|Tongue/.test(material.name)
        || ["hair", "iris", "teeth"].includes(String(material.userData.appearanceRole)))) parts.push(object);
  });
  const maskedParts = new Set(parts);
  let hidden: { object: Object3D; visible: boolean }[] | undefined;
  const restore = () => { hidden?.forEach(({ object, visible }) => { object.visible = visible; }); hidden = undefined; };
  return {
    /** Read the surfaces that the authored head mask would reveal. Do not
     * toggle visibility: a mirror may already be rendering this same rig. */
    meshes(): readonly Mesh[] {
      for (let parent = root.parent; parent; parent = parent.parent) if (!parent.visible) return [];
      const authored = new Map<Object3D, boolean>();
      hidden?.forEach(({ object, visible }) => { authored.set(object, visible); });
      const meshes: Mesh[] = [];
      const visit = (object: Object3D, selectedAncestor: boolean) => {
        if (!(authored.get(object) ?? object.visible)) return;
        const selected = selectedAncestor || maskedParts.has(object);
        if (selected && object instanceof Mesh) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          if (materials.some(material => material.visible)) meshes.push(object);
        }
        object.children.forEach(child => visit(child, selected));
      };
      visit(root, false);
      return meshes;
    },
    update(firstPerson: boolean) {
      if (!firstPerson) { restore(); return; }
      if (hidden) return;
      hidden = parts.map(object => ({ object, visible: object.visible }));
      parts.forEach(object => { object.visible = false; });
    },
    withHeadVisible<T>(render: () => T): T {
      if (!hidden) return render();
      const masked = hidden;
      masked.forEach(({ object, visible }) => { object.visible = visible; });
      try { return render(); }
      finally { masked.forEach(({ object }) => { object.visible = false; }); }
    },
    restore,
  };
}
