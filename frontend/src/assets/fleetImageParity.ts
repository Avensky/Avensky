import { Mesh, Texture, type Group, type Object3D, type WebGLRenderer } from "three";
import type { Frame } from "./inspectFleetDriving.ts";

export class ImageFailure extends Error {}
export function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new ImageFailure(reason);
}

export function changedPixels(a: Frame, b: Frame, label: string) {
  check(a.calls === b.calls && a.triangles === b.triangles, label + " draw counts changed");
  check(a.pixels.length === b.pixels.length, label + " frame size changed");
  let changed = 0;
  for (let i = 0; i < a.pixels.length; i += 4) {
    for (let j = i; j < i + 4; j++) {
      if (a.pixels[j] === b.pixels[j]) continue;
      changed++;
      break;
    }
  }
  return changed;
}

// Keep every draw, including repeated groups. Record positions in the scene
// hierarchy so the comparison never depends on asynchronous Three.js IDs.
function trace(rig: Group, draw: () => Frame) {
  const order: string[] = [], ids = new Map<Object3D, number>();
  const saved = new Map<Mesh, Mesh["onBeforeRender"]>();
  const key = (object: Object3D, group: unknown) => {
    const offset = group && typeof group === "object" && "start" in group ? group.start : -1;
    return ids.get(object) + "/" + offset;
  };
  try {
    rig.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return;
      ids.set(mesh, ids.size);
      const previous = mesh.onBeforeRender;
      saved.set(mesh, previous);
      mesh.onBeforeRender = function (...args: Parameters<Mesh["onBeforeRender"]>) {
        order.push(key(mesh, args[5]));
        previous.apply(mesh, args);
      };
    });
    return { frame: draw(), order, key };
  } finally {
    saved.forEach((fn, mesh) => { mesh.onBeforeRender = fn; });
  }
}

type Images = Map<HTMLImageElement, HTMLImageElement>;

// Change just the image pixels in a fully prepared pose. A paint or window
// material can clone a wrapper while keeping the Source, so gather all
// wrappers before the first write. No second wheel split or camera update.
export function withOriginalImages(rig: Group, images: Images, draw: () => Frame) {
  const swaps = new Map<Texture, [HTMLImageElement, HTMLImageElement]>();
  rig.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      for (const texture of Object.values(material)) {
        if (!(texture instanceof Texture)) continue;
        const fresh = images.get(texture.image);
        if (fresh) swaps.set(texture, [texture.image, fresh]);
      }
    }
  });
  function apply(index: 0 | 1) {
    swaps.forEach((pair, texture) => {
      texture.image = pair[index];
      texture.needsUpdate = true;
    });
  }
  try {
    apply(1);
    return draw();
  } finally {
    apply(0);
  }
}

export function pairedViews(renderer: WebGLRenderer) {
  const controls: { frame: Frame; order: string[] }[] = [];
  let nativeChanges = 0, replays = 0;
  function compare(rig: Group, originals?: Images) {
    return (view: number, draw: () => Frame) => {
      const current = trace(rig, draw);
      if (!originals) {
        controls[view] = { frame: current.frame, order: current.order };
        return current.frame;
      }
      const label = ["Rear", "Side", "Front"][view], control = controls[view];
      const swapped = withOriginalImages(rig, originals, draw);
      check(!changedPixels(current.frame, swapped, label), label + " image substitution changed pixels");
      check(!changedPixels(current.frame, draw(), label), label + " image restore changed pixels");

      // Compare independent parses too. If their default draw sequences
      // differ, require exact reproduction of the control sequence AND its
      // pixels. Keep the raw discrepancy visible in the report.
      const changed = changedPixels(control.frame, current.frame, label);
      if (changed) {
        const rank = new Map(control.order.map((key, i) => [key, i]));
        const matches = (order: string[]) => order.length === control.order.length &&
          order.every((key, i) => control.order[i] === key);
        check(!matches(current.order), label + " independent loads changed " + changed + " pixels in the same order");
        function position(object: Object3D, group: unknown) {
          const offset = rank.get(current.key(object, group));
          check(offset !== undefined, label + " unexpected draw");
          return offset;
        }
        const sort = (a: { object: Object3D; group?: unknown }, b: { object: Object3D; group?: unknown }) =>
          position(a.object, a.group) - position(b.object, b.group);
        try {
          renderer.setOpaqueSort(sort);
          renderer.setTransparentSort(sort);
          const replay = trace(rig, draw);
          check(matches(replay.order), label + " could not reproduce draw order");
          const delta = changedPixels(control.frame, replay.frame, label);
          check(!delta, label + " replay changed " + delta + " pixels");
          nativeChanges += changed;
          replays++;
        } finally {
          renderer.setOpaqueSort(null!);
          renderer.setTransparentSort(null!);
        }
      }
      return current.frame;
    };
  }
  return { compare, summary: () => replays ?
    " · Native order differed in " + replays + " views (" + nativeChanges + " pixels), replay exact" : "" };
}
