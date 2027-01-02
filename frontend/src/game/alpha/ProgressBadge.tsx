import { memo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useSocialStore } from "../../store/social/socialStore";
import "./alpha.css";
export const ProgressBadge = memo(function ProgressBadge({ compact = false }: { compact?: boolean }) {
  const p = useSocialStore(useShallow(state => {
    const progress = state.view?.profile.progression;
    if (!progress) return null;
    const { tier, prestige, level, color, credits, xp, required_xp } = progress;
    return { tier, prestige, level, color, credits,
      xp: compact ? undefined : xp, required_xp: compact ? undefined : required_xp };
  }));
  if (!p)
    return <span className="alpha-progress">ALPHA PROFILE · CONNECTING</span>;
  return (
    <div
      className="alpha-progress"
      data-tier={p.tier.toLowerCase()}
      aria-label="Driver progression"
      style={{ borderColor: p.color }}
    >
      <strong>{p.tier}</strong>
      <span>
        PRESTIGE {p.prestige} · LV {p.level}/100
      </span>
      {!compact && <progress aria-label="Level progress" value={p.xp} max={p.required_xp} />}
      <span>{p.credits} CREDITS</span>
    </div>
  );
});
