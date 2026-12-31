import { useEffect, useRef, type CSSProperties } from "react";

// Deliberately self-contained: this screen also has to work when the
// extracted game stylesheet or a lazy asset is unavailable.
const screen: CSSProperties = {
  position: "fixed", inset: 0, zIndex: 100001, display: "grid",
  placeItems: "center", overflow: "auto", boxSizing: "border-box",
  padding: "max(20px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(20px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left))",
  background: "radial-gradient(ellipse at 25% 10%, #282c2e 0%, #101416 56%, #080a0b 100%)",
  color: "#f5eee6", fontFamily: "system-ui, sans-serif", lineHeight: 1.5,
  touchAction: "pan-y",
};
const panel: CSSProperties = {
  boxSizing: "border-box", width: "100%", maxWidth: "420px", padding: "clamp(16px, 5vw, 32px)",
  border: "1px solid #66625a", borderTop: "2px solid #e0ab72",
  background: "#121719", boxShadow: "0 16px 56px #0009",
};
const action: CSSProperties = {
  display: "block", width: "100%", minHeight: "48px", boxSizing: "border-box",
  padding: "12px 16px", marginTop: "24px", border: "1px solid #e0ab72",
  background: "#e0ab72", color: "#171310", font: "700 16px/1.3 system-ui, sans-serif",
  cursor: "pointer", clipPath: "polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)",
};

export function StagingLoadError() {
  const retry = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    document.getElementById("startup-screen")?.remove();
    window.dispatchEvent(new CustomEvent("avensky:entry-view", { detail: "recovery" }));
    retry.current?.focus({ preventScroll: true });
  }, []);
  return <main role="alert" aria-label="Game recovery" style={screen}>
    <section style={panel}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 22 }}>
        <img src="/__alpha/entry/logo.svg" width={32} height={32} alt="" style={{ width: 32, height: 32, flex: "none", objectFit: "contain" }} />
        <span style={{ fontSize: 15, fontWeight: 800, letterSpacing: ".14em" }}>AVENSKY</span>
      </div>
      <h1 style={{ margin: "0 0 8px", fontSize: "clamp(22px, 5vw, 32px)", lineHeight: 1.15 }}>Couldn't load the game</h1>
      <p style={{ margin: 0, fontSize: 15, color: "#d3cdc6" }}>Your connection or game files may be out of date. Try loading the game again.</p>
      <button ref={retry} type="button" style={action} onClick={() => location.reload()}>Retry game</button>
      <p style={{ margin: "12px 0 0", fontSize: 12, color: "#bdbab6" }}>Retrying will not sign out your account or take over another tab.</p>
    </section>
  </main>;
}
