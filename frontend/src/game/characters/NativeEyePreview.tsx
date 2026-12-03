import { useEffect, useSyncExternalStore } from "react";
import { nativeEyePreview, requestNativeEyePreview, subscribeNativeEyePreview } from "./nativeEyePreviewStore";
import "./authoredEyePreview.css";

/** Native iris pixels, including the artist's pupil, fibers, rim and catchlights. */
export function NativeEyePreview({ id, color, wardrobe = false }: { id: string; color?: string; wardrobe?: boolean }) {
  const source = useSyncExternalStore(subscribeNativeEyePreview, () => nativeEyePreview(id, color), () => "");
  useEffect(() => { requestNativeEyePreview(id, color); }, [id, color]);
  const description = id === "original" ? "Original character eye detail" : "Natural color using original character eye detail";
  return <span className={"authored-eye-preview native-eye-preview" + (wardrobe ? " wardrobe-feature-preview" : "")}
    data-body-preview="eyes" data-native-eye={id} data-eye-preview-state={source ? "loaded" : "loading"}
    role="img" aria-label={description} title={description}>
    <span className="authored-eye-disc">{source && <img src={source} alt="" decoding="async" />}</span>
    {!source && <span className="authored-eye-status" aria-hidden="true">Original detail</span>}
  </span>;
}
