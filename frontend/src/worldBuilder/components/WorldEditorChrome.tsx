import { useEffect, useRef, type ReactNode } from "react";
import { GameButton } from "../../components/GameButton";
import { ControlGlyph } from "../../components/controller/ControlGlyph";
import { AngledHeaderLeft } from "../../components/menus/AngledHeaderLeft";
import { AngledGameTab } from "../../components/menus/MenuTabButton";
import { GarageBrandTab } from "../../game/welcome/GarageBrandTab";
import { drawWorldPortrait, worldPreviewShapes } from "../../game/preview/worldPreviewGeometry";
import type { LayoutObject } from "../document/layoutDocument";
import { Icon } from "./EditorArtwork";
import { worldTabId } from "./worldEditorIds";
import "../../components/menus/sceneTabHeader.css";
import "../../game/characters/characters.css";
import "../../game/welcome/welcomeScreen.css";

export const HARBOR_LOOP_COVER = "/images/world-builder/harbor-loop-concept.webp";
export type WorldHeaderAction = { id: string; label: string; icon?: string; disabled?: boolean; press: () => void };

export function WorldEditorHeader({ tabs, active, change, back, backLabel = "Back", actions }: {
  tabs: readonly string[]; active: string; change: (tab: string) => void;
  back: () => void; backLabel?: string; actions: WorldHeaderAction[];
}) {
  return <header className="garage-entry-header angled-tab-header ww-header">
    <AngledHeaderLeft leading={<GarageBrandTab onPress={back} aria-label={backLabel} />}>
      <nav className="angled-header-tabs ww-tabs" role="tablist" aria-label="World editor sections">
        {tabs.map(tab => <AngledGameTab key={tab} id={worldTabId(tab)} aria-controls="world-work-panel"
          selected={active === tab} onPress={() => change(tab)}>{tab}</AngledGameTab>)}
      </nav>
    </AngledHeaderLeft>
    <nav className="garage-entry-actions ww-actions" aria-label="World editor actions">
      {actions.map(action => <GameButton key={action.id} variant="custom" pressFeedback
        className="garage-entry-action joined-header-action" aria-label={action.label} title={action.label}
        disabled={action.disabled} onPress={action.press}>
        {action.icon ? <Icon name={action.icon}/> : <span aria-hidden="true">{action.id === "new" ? "+" : "↗"}</span>}
        <span className="ww-action-label">{action.label}</span>
      </GameButton>)}
    </nav>
  </header>;
}

export function WorldButton({ children, onPress, label, disabled, selected, expanded, controls, describedBy, id, className = "" }: {
  children: ReactNode; onPress: () => void; label?: string; disabled?: boolean; selected?: boolean;
  expanded?: boolean; controls?: string; describedBy?: string; id?: string; className?: string;
}) {
  return <GameButton id={id} variant="custom" pressFeedback className={"ww-button chamfered-frame " + className}
    aria-label={label} aria-pressed={selected} aria-expanded={expanded} aria-controls={controls} aria-describedby={describedBy}
    disabled={disabled} selected={selected} onPress={onPress}>{children}</GameButton>;
}

export function WorldTile({ title, detail, children, onPress, selected, label, id }: {
  title: string; detail?: string; children: ReactNode; onPress: () => void; selected?: boolean; label?: string; id?: string;
}) {
  return <GameButton id={id} variant="custom" pressFeedback className="ww-tile chamfered-frame" selected={selected}
    aria-label={label ?? title} onPress={onPress}>
    <span className="ww-tile-art">{children}</span>
    <span className="ww-tile-caption"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
  </GameButton>;
}

export function WorldGeometryPicture({ objects, label }: { objects: LayoutObject[]; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (canvas.current) drawWorldPortrait(canvas.current, worldPreviewShapes({ authored_layout: { objects } })); }, [objects]);
  return <canvas ref={canvas} width={480} height={280} role="img" aria-label={label} className="ww-geometry-picture" />;
}

export function WorldInputHints() {
  return <div className="ww-input-hints" aria-hidden="true">
    <span><ControlGlyph controller={["LB", "RB"]} keyboard="Q / E"/> Tabs</span>
    <span><ControlGlyph controller="A"/> Select</span><span><ControlGlyph controller="B"/> Back</span>
  </div>;
}

