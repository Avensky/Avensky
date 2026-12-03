import { useState, useSyncExternalStore } from "react";
import { assetAvailable, assetUrl } from "../../assets/runtimeAssets";
import { authoredEye } from "./authoredEyes";
import { authoredEyeLoadStatus, subscribeAuthoredEyeLoads } from "./authoredEyeStatus";
import "./authoredEyePreview.css";

/** Static crop of the actual chosen iris; no extra model or WebGL context. */
export function AuthoredEyePreview({ id, wardrobe = false }: { id: string; wardrobe?: boolean }) {
  const option = authoredEye(id);
  if (!option) return null;
  return <EyeImage key={option.id} option={option} wardrobe={wardrobe} />;
}

function EyeImage({ option, wardrobe }: { option: NonNullable<ReturnType<typeof authoredEye>>; wardrobe: boolean }) {
  const available = assetAvailable(option.url);
  const [imageStatus, setImageStatus] = useState<"loading" | "loaded" | "unavailable">(available ? "loading" : "unavailable");
  const runtimeStatus = useSyncExternalStore(subscribeAuthoredEyeLoads,
    () => authoredEyeLoadStatus(option.url), () => "idle");
  const failed = runtimeStatus === "unavailable";
  const status = failed ? "unavailable" : imageStatus;
  const description = failed ? `${option.label}: eye texture unavailable. Select another eye option, then return to retry.`
    : status === "loaded" ? `${option.label}: original character texture`
    : status === "loading" ? `Loading ${option.label} original texture` : `${option.label}: original texture preview unavailable`;
  return <span className={"authored-eye-preview" + (wardrobe ? " wardrobe-feature-preview" : "")}
    data-body-preview="eyes" data-eye-texture={option.id} data-eye-preview-state={status}
    role={failed ? "status" : "img"} aria-live={failed ? "polite" : undefined} aria-label={description} title={description}>
    <span className="authored-eye-disc">
      {available && <img src={assetUrl(option.url)} alt="" loading="lazy" decoding="async"
        onLoad={() => setImageStatus("loaded")} onError={() => setImageStatus("unavailable")} />}
    </span>
    {status !== "loaded" && <span className="authored-eye-status" aria-hidden={failed ? undefined : true}>
      {failed ? "Eye texture unavailable" : status === "loading" ? "Loading…" : "Preview unavailable"}
    </span>}
  </span>;
}
