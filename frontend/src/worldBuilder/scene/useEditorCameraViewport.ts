import { useThree } from "@react-three/fiber";
import { useLayoutEffect, type RefObject } from "react";
import type { PerspectiveCamera } from "three";
import { applyEditorViewport, uncoveredEditorViewport, type EditorProjectionFraming, type EditorViewportRect } from "./editorViewport";

const chromeSelector = ".ww-header,.ww-breadcrumbs,.ww-view-controls,.ww-panel,.ww-map-dock,.ww-footer";

/** Observe the real layered editor chrome, including safe-area placement and
 * wrapped controls. No DOM measurements or React updates occur per frame. */
export function useEditorCameraViewport(cameraRef: RefObject<PerspectiveCamera | null>, framing: EditorProjectionFraming, preserveLens = false) {
  const canvas = useThree(state => state.gl.domElement), invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    let frame = 0, previous = "";
    let configuredCamera = cameraRef.current;
    const observed = new Set<Element>();
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    function measure() {
      frame = 0;
      const camera = cameraRef.current, root = document.querySelector<HTMLElement>('.world-workspace:not(.ww-projects)');
      if (!camera || !root) return;
      configuredCamera = camera;
      const canvasRect = canvas.getBoundingClientRect();
      if (!canvasRect.width || !canvasRect.height) return;
      const elements = [...root.querySelectorAll<HTMLElement>(chromeSelector)];
      const targets = new Set<Element>([canvas, root, ...elements]);
      for (const element of observed) if (!targets.has(element)) { resize?.unobserve(element); observed.delete(element); }
      for (const element of targets) if (!observed.has(element)) { resize?.observe(element); observed.add(element); }
      const localRect = (element: HTMLElement): EditorViewportRect => {
        const rect = element.getBoundingClientRect();
        return { x: rect.left - canvasRect.left, y: rect.top - canvasRect.top, width: rect.width, height: rect.height };
      };
      const visible = elements.filter(element => !element.hidden && element.getClientRects().length > 0);
      const crumbs = visible.find(element => element.classList.contains("ww-breadcrumbs"));
      const dock = visible.find(element => element.classList.contains("ww-map-dock"));
      const footer = visible.find(element => element.classList.contains("ww-footer"));
      // These chrome edges already include CSS env(safe-area-inset-*).
      const left = Math.max(8, crumbs ? localRect(crumbs).x : 8);
      const edgeRight = dock ? localRect(dock).x + localRect(dock).width : canvasRect.width - 8;
      const edgeBottom = footer ? localRect(footer).y + localRect(footer).height : canvasRect.height - 8;
      const bounds = { x: left, y: 8, width: Math.max(1, Math.min(canvasRect.width - 8, edgeRight) - left),
        height: Math.max(1, Math.min(canvasRect.height - 8, edgeBottom) - 8) };
      const viewport = uncoveredEditorViewport(bounds, visible.map(localRect));
      const signature = [canvasRect.width, canvasRect.height, viewport.x, viewport.y, viewport.width, viewport.height].join(":");
      if (signature === previous) return;
      previous = signature;
      applyEditorViewport(camera, canvasRect.width, canvasRect.height, viewport, framing, preserveLens);
      invalidate();
    }
    const mutation = new MutationObserver(schedule);
    mutation.observe(document.body, { childList: true, subtree: true, attributes: true,
      attributeFilter: ["class", "style", "hidden", "data-panel-hidden", "data-expanded"] });
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    measure(); schedule();
    return () => {
      cancelAnimationFrame(frame); resize?.disconnect(); mutation.disconnect();
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      if (configuredCamera) { configuredCamera.clearViewOffset(); configuredCamera.zoom = 1; configuredCamera.updateProjectionMatrix(); }
    };
  }, [cameraRef, canvas, framing, preserveLens, invalidate]);
}
