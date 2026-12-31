import type { ComponentProps, ReactNode } from "react";
import { GameButton } from "../../components/GameButton";
import "./kitCards.css";

type Face = { label: string; picture: ReactNode; badge?: string; fitted?: boolean };

// Share the roster's art and caption slots, including on native claim buttons.
// Only the studio owns a live preview.
export const kitCardClass = "hero-portrait-card vehicle-choice kit-card";

export function KitFace({label, picture, badge, fitted}: Face) {
  return <>
    <span className="vehicle-choice-art" aria-hidden="true">{picture}</span>
    <span className="vehicle-choice-name">{label}</span>
    {badge && <small className="kit-badge">{badge}</small>}
    {fitted && <svg className="kit-fitted" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="10"/><path d="m5 10 3 3 7-7" strokeWidth="2.5" fill="none"/>
    </svg>}
  </>;
}

type Props = Face & Omit<ComponentProps<typeof GameButton>, "children" | "variant" | "className">;
export function KitCard({label, picture, badge, fitted, ...button}: Props) {
  return <GameButton variant="custom" className={kitCardClass} pressFeedback
    aria-label={[label, badge, fitted && "Installed"].filter(Boolean).join(", ")} {...button}>
    <KitFace label={label} picture={picture} badge={badge} fitted={fitted}/>
  </GameButton>;
}

export function KitGrid({label, children, busy}: {label:string; children:ReactNode; busy?:boolean}) {
  return <div className="kit-grid" role="group" aria-label={label} aria-busy={busy}
    data-controller-row data-controller-columns="2">{children}</div>;
}
