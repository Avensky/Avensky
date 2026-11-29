import { useLayoutEffect, useRef, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon, type MenuIconName } from "../../components/menus/MenuIcon";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";
import { POINT_POOLS, adjustRank, budget, pointsLeft, type PointBuild, type PointPool } from "../../../../packages/dialogue-catalog/progression.mjs";
import { rankDialogueEntries, rankDialoguePreview } from "../../../../packages/dialogue-catalog/rankDialogue.mjs";
import "./personalityPoints.css";

export const POINT_SECTIONS = ["attributes", "traits", "specialties"] as const;
const rankEntries = rankDialogueEntries(catalog);
const rowIcons: Record<string, MenuIconName> = {
  strength: "dps", endurance: "tank", dexterity: "controller", intellect: "concepts",
  perception: "visualizers", charisma: "social", willpower: "missions", luck: "career",
  commander: "heroes", rebel: "missions", socialite: "social", guardian: "support",
  analyst: "concepts", joker: "other", lone_wolf: "profile", dreamer: "explore",
  automotive: "vehicles", fashion: "wardrobe", engineering: "garage", aviation: "air",
  tactics: "heroes", pop_culture: "display", history: "profile", philosophy: "concepts",
  music: "audio", city_exploration: "open_world",
};

export function PersonalityPoints({ build, pool, onChange, level = 1, busy = false, creator = false }: {
  build: PointBuild; pool: PointPool; onChange: (build: PointBuild) => void;
  level?: number; busy?: boolean; creator?: boolean;
}) {
  const config = POINT_POOLS[pool];
  const [focused, setFocused] = useState(config.items[0].id);
  const rows = useRef<HTMLDivElement>(null);
  const selected = config.items.find(item => item.id === focused) ?? config.items[0];
  const rank = build[pool][selected.id];
  const left = pointsLeft(build, pool, level);
  const preview = rankDialoguePreview(rankEntries, build, pool, selected.id);
  const sample = preview.current ?? preview.next;

  function change(id: string, delta: number) {
    setFocused(id);
    const result = adjustRank(build, pool, id, delta, level);
    if (result !== build) onChange(result);
  }
  // At a cap or zero budget, keep controller focus on the same row rather than
  // sending the player to a different section or leaving focus on a disabled button.
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && rows.current?.contains(active) && active.getAttribute("aria-disabled") === "true" && !busy) {
      active.closest("[data-point-row]")?.querySelector<HTMLElement>("[data-point-preview]")?.focus({ preventScroll: true });
    }
  }, [build, busy]);

  return <section className="personality-points" data-creator-points={creator || undefined} aria-label={config.label}>
    <div className="personality-points-summary menu-panel-frame">
      <span className="personality-budget"><strong>{left}</strong><span> / {budget(pool, level)} points available</span></span>
      <span className="personality-budget-meta">LVL {level} · +{config.perTen} / 10 levels</span>
    </div>
    <div className="personality-points-body">
      <div ref={rows} className="personality-point-rows" role="group" aria-label={config.label + " allocation"}>
        {config.items.map(item => {
          const value = build[pool][item.id];
          const active = selected.id === item.id;
          return <div key={item.id} className="personality-point-row" data-point-row={item.id}
            data-active={active || undefined} data-controller-row data-controller-columns="3">
            <GameButton variant="custom" className="personality-point-preview"
              data-point-preview data-creator-option={creator ? "preview-" + item.id : undefined}
              aria-label={`Preview ${item.label}, rank ${value} of ${config.cap}`}
              aria-pressed={active} selected={active} disabled={busy}
              onFocus={() => setFocused(item.id)} onPress={event => {
                setFocused(item.id); event.currentTarget.focus({ preventScroll: true });
              }}>
              <span className="personality-point-name"><MenuIcon name={rowIcons[item.id] ?? "profile"} /><span>{item.label}</span></span>
              <span className="personality-point-marks" aria-hidden="true">
                {Array.from({ length: config.cap }, (_, i) => <i key={i} data-filled={i < value || undefined} />)}
              </span>
              <span className="personality-point-number" aria-hidden="true">{value}/{config.cap}</span>
            </GameButton>
            <GameButton variant="custom" className="personality-point-control chamfered-frame" pressFeedback
              data-creator-option={creator ? "minus-" + item.id : undefined}
              aria-label={"Decrease " + item.label} disabled={busy || value <= config.base}
              onFocus={() => setFocused(item.id)} onPress={() => change(item.id, -1)}>−</GameButton>
            <GameButton variant="custom" className="personality-point-control chamfered-frame" pressFeedback
              data-creator-option={creator ? "plus-" + item.id : undefined}
              aria-label={"Increase " + item.label} disabled={busy || left <= 0 || value >= config.cap}
              onFocus={() => setFocused(item.id)} onPress={() => change(item.id, 1)}>+</GameButton>
          </div>;
        })}
      </div>
      <aside className="personality-unlock menu-panel-frame" aria-label="Dialogue preview" aria-live="polite" aria-atomic="true">
        <header>
          <strong><MenuIcon name={rowIcons[selected.id] ?? "profile"} />{selected.label}</strong>
          <small>Rank {rank}/{config.cap}</small>
        </header>
        <p className="personality-unlock-description">{selected.description}</p>
        <div className="personality-unlock-status">
          <small>{preview.available}/{preview.total} unlocked</small>
          <small>{preview.next ? "Next rank " + preview.next.minimum : preview.total ? "All tiers unlocked" : "No authored lines yet"}</small>
        </div>
        {sample && <div className="personality-unlock-sample" data-locked={!preview.current || undefined}>
          <small>{preview.current ? "Unlocked dialogue" : "Locked preview · rank " + sample.minimum}</small>
          <p className="personality-unlock-quote">“{sample.text}”</p>
        </div>}
        <div className="personality-unlock-footer">
          <small>{preview.totalAvailable} rank lines unlocked across build</small>
          <small>{creator ? "Dialogue only · saved on create, on this device" : "Dialogue only · saved on this device"}</small>
        </div>
      </aside>
    </div>
  </section>;
}
