import { useEffect, useMemo, useRef, useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon, type MenuIconName } from "../../components/menus/MenuIcon";
import { radialIndexAt, radialSector } from "./radialGeometry";

export type CommsChoice = {
  id: string;
  label: string;
  icon: MenuIconName;
  disabled?: boolean;
  reason?: string;
  onSelect: () => void;
};

/** One accessible control per curved sector; the empty center never confirms a command. */
export function CommsRadialWheel({ title, choices, center, valid }: {
  title: string;
  choices: CommsChoice[];
  center: CommsChoice;
  valid: () => boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(() => choices.find(choice => !choice.disabled)?.id ?? center.id);
  const active = choices.find(choice => choice.id === selected);
  const count = choices.length;
  const sectors = useMemo(() => Array.from({ length: count }, (_, index) => radialSector(index, count)), [count]);

  function highlight(id: string) {
    setSelected(id);
    const target = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-tactical-id]") ?? [])
      .find(element => element.dataset.tacticalId === id);
    if (target && document.activeElement !== target) target.focus({ preventScroll: true });
  }

  useEffect(() => {
    // A new category must see neutral before a held stick can aim again.
    let armed = false, previous: number | null = null;
    function aim(event: Event) {
      if (!valid()) return;
      const vector = (event as CustomEvent<{ x: number; y: number }>).detail;
      if (!vector || !Number.isFinite(vector.x) || !Number.isFinite(vector.y)) return;
      event.preventDefault();
      const index = radialIndexAt(vector.x, vector.y, count);
      if (index === null) { armed = true; previous = null; return; }
      if (!armed || index === previous) return;
      if (previous !== null) {
        const angle = Math.atan2(vector.x, -vector.y);
        const difference = Math.atan2(Math.sin(angle - previous * 2 * Math.PI / count), Math.cos(angle - previous * 2 * Math.PI / count));
        // Small changes at a divider should not flicker between two choices.
        if (Math.abs(difference) < Math.PI / count + Math.PI / 30) return;
      }
      previous = index;
      const target = root.current?.querySelector<HTMLElement>(`[data-radial-index="${index}"]`);
      if (target) {
        // Focusing an unavailable sector keeps A from activating the old choice.
        setSelected(target.dataset.tacticalId!);
        target.focus({ preventScroll: true });
      }
    }
    window.addEventListener("avensky:tactical-aim", aim);
    return () => window.removeEventListener("avensky:tactical-aim", aim);
  }, [count, valid]);

  return <div ref={root} className="tactical-wheel" data-tactical-radial data-wheel-root={title === "Comms" || undefined}
    onPointerDownCapture={event => {
      const target = (event.target as Element).closest<HTMLElement>("[data-radial-index]");
      if (event.button === 0 && target?.getAttribute("aria-disabled") === "true") highlight(target.dataset.tacticalId!);
    }}
    onPointerMove={event => {
      // Disabled sectors still explain themselves; a hover never activates them.
      if (event.pointerType !== "mouse") return;
      const target = (event.target as Element).closest<HTMLElement>("[data-radial-index]");
      if (target?.getAttribute("aria-disabled") === "true") highlight(target.dataset.tacticalId!);
    }}>
    {choices.map((choice, index) => {
      const sector = sectors[index];
      return <GameButton key={choice.id} variant="custom" pressFeedback className="tactical-segment"
        style={{ clipPath: sector.clipPath }} selected={selected === choice.id}
        data-tactical-id={choice.id} data-radial-index={index} data-radial-x={sector.label.x} data-radial-y={sector.label.y}
        disabled={choice.disabled} aria-label={choice.label} aria-keyshortcuts={String(index + 1)}
        aria-describedby={choice.reason ? `comms-reason-${choice.id}` : undefined}
        onFocus={() => highlight(choice.id)} onPress={() => { if (valid()) choice.onSelect(); }}>
        <svg className="tactical-sector-art" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <path d={sector.path} />
        </svg>
        <span className="tactical-sector-label" style={{ left: `${sector.label.x}%`, top: `${sector.label.y}%` }} aria-hidden="true">
          <MenuIcon name={choice.icon} />
          <span className="tactical-sector-name">{choice.label}</span>
          <small className="tactical-sector-key">{index + 1}</small>
        </span>
        {choice.reason && <span className="sr-only" id={`comms-reason-${choice.id}`}>{choice.reason}</span>}
      </GameButton>;
    })}
    <div className="tactical-center-copy" aria-hidden="true">
      <small>{title}</small>
      <strong>{active?.label ?? center.label}</strong>
      {active?.disabled && <span>{active.reason}</span>}
    </div>
    <GameButton variant="custom" pressFeedback className="tactical-center" selected={selected === center.id}
      data-tactical-id={center.id} data-radial-x="50" data-radial-y="65" aria-label={center.label}
      onFocus={() => highlight(center.id)} onPress={() => { if (valid()) center.onSelect(); }}>
      <MenuIcon name={center.icon} /><span>{center.label}</span>
    </GameButton>
  </div>;
}
