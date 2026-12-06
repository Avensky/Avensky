import { Suspense, useEffect, useRef, useState } from "react";
import { assetReleaseId } from "../../assets/runtimeAssets";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { shopAvailable, useShopObject } from "../../game/preview/useShopObject";
import type { ShopModel } from "../../game/preview/garageShop";

function Portrait({ model }: { model: ShopModel }) {
  const object = useShopObject(model);
  const [image, setImage] = useState("");
  useEffect(() => {
    let active = true;
    void import("../components/prefabPortraits").then(({ objectPortrait }) =>
      objectPortrait(`garage-shop-v1:${assetReleaseId ?? "local"}:${model.code}`,
        async () => ({ object, dispose: () => object.removeFromParent() }),
        { background: "#211c17", direction: [.95, .8, 1.5], warm: true }))
      .then(url => { if (active) setImage(url); }).catch(() => {});
    return () => { active = false; };
  }, [object, model]);
  return image ? <img src={image} alt="" draggable={false}/> : null;
}

export function GarageShopArtwork({ model }: { model: ShopModel }) {
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined" &&
    typeof window !== "undefined" && !!(window.WebGLRenderingContext || window.WebGL2RenderingContext) && shopAvailable(model));
  useEffect(() => {
    if (!host.current || !shopAvailable(model) || !(window.WebGLRenderingContext || window.WebGL2RenderingContext)) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); setVisible(true); }
    }, { rootMargin: "32px" });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [model]);
  return <span ref={host} className="garage-tile-artwork" aria-hidden="true">
    {visible && <AssetBoundary resetKey={model.url} fallback={null}>
      <Suspense fallback={null}><Portrait model={model}/></Suspense>
    </AssetBoundary>}
  </span>;
}

// Keep category browsing independent of the optional model download.
const categoryIcons = [
  "M6 22h52v10H6z M11 32v22h42V32 M6 27h52 M27 25v6h10v-6 M22 22v-8h20v8 M17 38h30 M17 45h30",
  "M54 32a22 22 0 1 0 0 .1 M46 32a14 14 0 1 0 0 .1 M36 32a4 4 0 1 0 0 .1 M32 18v10 M19 28l9 3 M24 43l6-8 M40 43l-6-8 M45 28l-9 3",
  "M8 17l24-9 24 9v28l-24 11-24-11z M8 17l24 10 24-10 M32 27v29 M20 13l24 10v11l-6 3V26L14 15 M14 37l10 4 M14 42l10 4",
  "M15 14h34v38H15z M12 14h40v-4H12z M12 27h40 M12 40h40 M12 52h40v4H12z M30 20h4",
  "M27 10h10l12 38H15z M21 30h22 M24 21h16 M18 39h28 M8 48h48v7H8z",
  "M10 22h36v14a14 14 0 0 1-14 14h-8a14 14 0 0 1-14-14z M46 25h4a8 8 0 0 1 0 16h-5 M6 55h50 M20 16q-4-5 0-10 M31 16q-4-5 0-10",
  "M10 9h37v40H10z M13 20h31 M13 31h31 M13 42h31 M23 15h12 M23 25h12 M23 36h12 M48 17h8v8 M14 49v5h7v-5 M36 49v5h7v-5",
  "M9 41h43l4 9H6z M14 41l17-16h14 M32 25l14-16 M12 50v5h8v-5 M44 50v5h8v-5 M24 34h14",
  "M49 11a13 13 0 0 0-16 15L12 47a4 4 0 0 0 6 6l21-21a13 13 0 0 0 15-16l-7 7-6-6z M12 27l13-13 M12 17l5 5",
  "M10 14v40 M54 14v40 M5 54h12 M48 54h12 M10 38h44 M20 26l5-10h15l5 10 3 3v5H17v-5z M21 34v4 M43 34v4 M22 26h21",
];
export function GarageCategoryArtwork({ index }: { index: number }) {
  return <span className="garage-tile-artwork" aria-hidden="true">
    <svg viewBox="0 0 100 64" fill="none" stroke="var(--garage-menu-accent, #e9b461)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
      <path transform="translate(18 0)" d={categoryIcons[index]}/>
    </svg>
  </span>;
}
