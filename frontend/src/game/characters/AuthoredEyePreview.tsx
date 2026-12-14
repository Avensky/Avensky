import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { assetAvailable, assetUrl } from "../../assets/runtimeAssets";
import { authoredEye } from "./authoredEyes";
import { authoredEyeLoadStatus, subscribeAuthoredEyeLoads } from "./authoredEyeStatus";
import { authoredEyePreview, authoredEyePreviewStatus, publishAuthoredEyePreview, requestAuthoredEyePreview, subscribeAuthoredEyePreview } from "./authoredEyePreviewStore";
import "./authoredEyePreview.css";

/** Static crop of the actual chosen iris; no extra model or WebGL context. */
export function AuthoredEyePreview({ id, color, wardrobe = false }: { id: string; color?: string; wardrobe?: boolean }) {
  const option = authoredEye(id);
  if (!option) return null;
  return <EyeImage key={option.id} option={option} color={color} wardrobe={wardrobe} />;
}

function EyeImage({ option, color, wardrobe }: { option: NonNullable<ReturnType<typeof authoredEye>>; color?: string; wardrobe: boolean }) {
  const available = assetAvailable(option.url);
  const [imageStatus, setImageStatus] = useState<"loading" | "loaded" | "unavailable">(available ? "loading" : "unavailable");
  const original = useRef<HTMLImageElement>(null);
  const recolored = useSyncExternalStore(subscribeAuthoredEyePreview, () => authoredEyePreview(option.id, color), () => "");
  const colorStatus = useSyncExternalStore(subscribeAuthoredEyePreview,
    () => authoredEyePreviewStatus(option.id, color), () => color ? "pending" : "idle");
  useEffect(() => {
    if (!color) return;
    requestAuthoredEyePreview(option.id, color);
    if (original.current?.complete) publishAuthoredEyePreview(option.id, original.current);
  }, [option.id, color]);
  const runtimeStatus = useSyncExternalStore(subscribeAuthoredEyeLoads,
    () => authoredEyeLoadStatus(option.url), () => "idle");
  const failed = runtimeStatus === "unavailable";
  const colorFailed = colorStatus === "unavailable";
  const status = failed || colorFailed ? "unavailable"
    : imageStatus === "loaded" && colorStatus === "pending" ? "loading" : imageStatus;
  const description = failed ? `${option.label}: eye texture unavailable. Select another eye option, then return to retry.`
    : colorFailed ? `${option.label}: color preview unavailable; showing the original texture. Check the character preview for the selected color.`
    : status === "loaded" ? `${option.label}: ${color ? "selected color using original character detail" : "original character texture"}`
    : status === "loading" ? `Loading ${option.label}${color ? " color preview" : " original texture"}` : `${option.label}: original texture preview unavailable`;
  return <span className={"authored-eye-preview" + (recolored ? " native-eye-preview" : "") + (wardrobe ? " wardrobe-feature-preview" : "")}
    data-body-preview="eyes" data-eye-texture={option.id} data-eye-preview-state={status}
    data-eye-color={color}
    role={failed ? "status" : "img"} aria-live={failed ? "polite" : undefined} aria-label={description} title={description}>
    <span className="authored-eye-disc">
      {available && <img ref={original} src={recolored || assetUrl(option.url)} alt="" loading="lazy" decoding="async" crossOrigin="anonymous"
        onLoad={event => {
          setImageStatus("loaded");
          if (color && !recolored) publishAuthoredEyePreview(option.id, event.currentTarget);
        }} onError={() => setImageStatus("unavailable")} />}
    </span>
    {status !== "loaded" && <span className="authored-eye-status" aria-hidden={failed ? undefined : true}>
      {failed ? "Eye texture unavailable" : colorFailed ? "Color preview unavailable" : status === "loading" ? "Loading…" : "Preview unavailable"}
    </span>}
  </span>;
}
