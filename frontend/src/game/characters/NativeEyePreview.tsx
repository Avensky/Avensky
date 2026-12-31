import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { hasNativeIrisImage, nativeEyePreview, requestNativeEyePreview, subscribeNativeEyePreview } from "./nativeEyePreviewStore";
import { authoredEyeLoadStatus, subscribeAuthoredEyeLoads } from "./authoredEyeStatus";
import { assetAvailable } from "../../assets/runtimeAssets";
import { acquireRookIris } from "./authoredEyes";
import { ROOK_IRIS_MODEL } from "./rookIrisImage";
import "./authoredEyePreview.css";

/** Native iris pixels, including the artist's pupil, fibers, rim and catchlights. */
export function NativeEyePreview({ id, color, wardrobe = false, borrowed = false, fallback }: {
  id: string; color?: string; wardrobe?: boolean; borrowed?: boolean; fallback?: ReactNode;
}) {
  const source = useSyncExternalStore(subscribeNativeEyePreview, () => nativeEyePreview(id, color), () => "");
  useEffect(() => { requestNativeEyePreview(id, color); }, [id, color]);
  const tile = useRef<HTMLSpanElement>(null);
  const available = !borrowed || assetAvailable(ROOK_IRIS_MODEL);
  useEffect(() => {
    if (!borrowed || !available || hasNativeIrisImage() || typeof createImageBitmap !== "function") return;
    let lease: ReturnType<typeof acquireRookIris> | undefined;
    const load = () => {
      if (lease || hasNativeIrisImage()) return;
      lease = acquireRookIris();
      // The shared decoder publishes availability for the actor and visible cards.
      void lease.texture.catch(() => {});
    };
    const observer = typeof IntersectionObserver === "undefined" ? undefined : new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer?.disconnect(); load(); }
    });
    if (observer && tile.current) observer.observe(tile.current);
    else load();
    return () => { observer?.disconnect(); lease?.release(); };
  }, [borrowed, available]);
  const status = useSyncExternalStore(subscribeAuthoredEyeLoads, () => borrowed ? authoredEyeLoadStatus(ROOK_IRIS_MODEL) : "idle", () => "idle");
  const failed = !available || status === "unavailable";
  const description = failed ? "Rook’s eye texture is unavailable. Choose another type and return to retry."
    : !source && fallback ? "Rook’s original eye photograph" : id === "original" ? "Original character eye detail" : "Natural color using original character eye detail";
  const state = failed ? "unavailable" : source ? "loaded" : fallback && status === "idle" ? "reference" : "loading";
  return <span ref={tile} className={"authored-eye-preview native-eye-preview" + (wardrobe ? " wardrobe-feature-preview" : "")}
    data-body-preview="eyes" data-native-eye={id} data-eye-preview-state={state}
    role={failed ? "status" : "img"} aria-label={description} title={description}>
    {source ? <span className="authored-eye-disc"><img src={source} alt="" decoding="async" /></span> : fallback}
    {!failed && !source && fallback && (state === "loading" || id !== "original") &&
      <span className="native-eye-photo-caption">{state === "loading" ? "Loading iris…" : "Original photo"}</span>}
    {(failed || (!source && !fallback)) && <span className="authored-eye-status" aria-hidden="true">{failed ? "Eye texture unavailable" : "Original detail"}</span>}
  </span>;
}
