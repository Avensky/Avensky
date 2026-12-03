import { assetAvailable, assetUrl } from "../../assets/runtimeAssets";
import { authoredEye } from "./authoredEyes";
import "./authoredEyePreview.css";

/** Static crop of the actual chosen iris; no extra model or WebGL context. */
export function AuthoredEyePreview({ id, wardrobe = false }: { id: string; wardrobe?: boolean }) {
  const option = authoredEye(id);
  if (!option) return null;
  return <span className={"authored-eye-preview" + (wardrobe ? " wardrobe-feature-preview" : "")}
    data-body-preview="eyes" data-eye-texture={id} aria-hidden="true">
    <span className="authored-eye-disc" style={{ backgroundColor: option.color }}>
      {assetAvailable(option.url) && <img src={assetUrl(option.url)} alt="" loading="lazy" decoding="async" />}
    </span>
  </span>;
}
