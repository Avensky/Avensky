import { useState } from "react";
import { GameButton } from "../../components/GameButton";
import { MenuIcon, type MenuIconName } from "../../components/menus/MenuIcon";
import { POINT_POOLS, pointsLeft, budget, type PointBuild, type PointPool } from "../../../../packages/dialogue-catalog/progression.mjs";
import catalog from "../../../../packages/dialogue-catalog/catalog.v1.json";
import { rankDialogueEntries, rankRequirementsMet } from "../../../../packages/dialogue-catalog/rankDialogue.mjs";
import "../welcome/personalityPoints.css";

export const BUILD_SECTIONS = ["attributes", "traits", "specialties", "style", "talents"] as const;
export const CREATOR_BUILD_SECTIONS = [...BUILD_SECTIONS, "voice"] as const;
export type CreatorBuildSection = typeof CREATOR_BUILD_SECTIONS[number];
export type BuildSection = typeof BUILD_SECTIONS[number];
const BUILD_LABELS: Record<CreatorBuildSection,string> = {attributes:"Attributes",traits:"Personality",specialties:"Interests",style:"Style",talents:"Talents & skills",voice:"Voice"};
const icons: Record<CreatorBuildSection,MenuIconName> = {attributes:"dps",traits:"social",specialties:"explore",style:"appearance",talents:"career",voice:"audio"};
const entries = rankDialogueEntries(catalog);

// Original lightweight vector preview illustrations; no external assets, model
// renders, requests or extra canvases. The artwork inherits the active palette.
function BuildArt({section}:{section:CreatorBuildSection}) {
  return <svg className="build-tile-art" viewBox="0 0 160 90" aria-hidden="true" focusable="false">
    <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" opacity=".85">
      {section==="attributes" && <g transform="translate(82 45) rotate(-22)"><path d="M-47 -5H47V5H-47Z" fill="currentColor" opacity=".45"/>{[-46,-36,27,37].map(x=><rect key={x} x={x} y="-23" width="10" height="46" rx="1" fill="var(--app-raised)" />)}<path d="M-46 -15h10m63 0h10M-46 15h10m63 0h10"/></g>}
      {section==="traits" && <><path d="M64 69c-6-8-8-18-7-28 1-19 15-31 32-31 16 0 30 12 31 27l9 12-10 5v13H98l-2 17H66l5-13Z" fill="var(--app-raised)"/><path d="M73 39c0-13 17-17 24-7 8-4 17 1 17 9s-9 13-17 10l-10 8v-10c-9 0-14-4-14-10Z"/><circle cx="101" cy="39" r="1"/><circle cx="94" cy="39" r="1"/><circle cx="87" cy="39" r="1"/></>}
      {section==="specialties" && <><path d="M18 72 49 59 70 65 88 51 146 67M38 62V38l18-16 20 12v31M98 54V19l24-9 15 9v43M107 24h6m5-4h6m-17 13h6m5-4h6m-17 13h6m5-4h6"/><path d="M36 70h103l-6-16-20-8H68L53 57l-14 3Z" fill="var(--app-raised)"/><circle cx="60" cy="71" r="8" fill="var(--app-panel)"/><circle cx="119" cy="71" r="8" fill="var(--app-panel)"/><path d="m72 49-8 8h52l-15-8Z"/></>}
      {section==="style" && <><path d="M82 10c0-7 13-8 13 0 0 5-8 6-8 12l40 24H47l40-24"/><path d="M69 40 78 49 87 44 96 49 105 40 122 52 110 69 105 65v16H69V65l-5 4-12-17Z" fill="var(--app-raised)"/><path d="M78 49 87 61 96 49M87 61v20m-14-9h28"/></>}
      {section==="voice" && <path d="M24 45h13m6-10v20m10-29v38m10-29v20m10-36v52m10-37v22m10-30v38m10-26v14m10-20v26m7-13h16" strokeWidth="3" strokeLinecap="round"/>}
      {section==="talents" && <><path d="M34 70h29l19-25h31l20-23M63 70l19-12 37 16"/>{[[34,70],[63,70],[82,45],[113,45],[133,22],[82,58],[119,74]].map(([x,y],i)=><path key={i} d={`M${x} ${y-7}l7 7-7 7-7-7Z`} fill={i<4?"currentColor":"var(--app-raised)"}/>)}<path d="M25 15h38m-38 7h22"/></>}
    </g>
  </svg>;
}
type BuildTilesProps = { build: PointBuild; level?: number; busy?: boolean } & (
  { creator: true; voiceLabel: string; onOpen: (section: CreatorBuildSection) => void } |
  { creator?: false; onOpen: (section: BuildSection) => void }
);

export function CharacterBuildTiles(props: BuildTilesProps) {
  const { build, level = 1, busy = false, creator } = props;
  const acquired=entries.filter(item=>rankRequirementsMet([item.requirement],{self:build})).length;
  return <div className="character-build-tiles" role="group" aria-label="Character build sections" data-controller-row data-controller-columns="2" data-creator-build={creator || undefined}>
    {(creator ? CREATOR_BUILD_SECTIONS : BUILD_SECTIONS).map(section=>{
      const pool=section==="style"||section==="talents"||section==="voice"?null:section;
      return <GameButton key={section} variant="custom" className="character-build-tile chamfered-frame" pressFeedback
        data-build-tile={section} data-creator-option={creator?"build-"+section:undefined} disabled={busy}
        aria-label={BUILD_LABELS[section]} onPress={() => { if (props.creator) props.onOpen(section); else if (section !== "voice") props.onOpen(section); }}>
        <BuildArt section={section}/>
        <span className="build-tile-copy"><strong><MenuIcon name={icons[section]}/>{BUILD_LABELS[section]}</strong>
          <small>{pool!==null?pointsLeft(build,pool,level)+" / "+budget(pool,level)+" points available":section==="talents"?acquired+" dialogue talents acquired":section==="voice" && props.creator ? props.voiceLabel : "Identity & signature emotes"}</small>
        </span>
      </GameButton>;
    })}
  </div>;
}
export function CharacterBuildBack({section,creator=false,busy=false,onBack}:{section:CreatorBuildSection;creator?:boolean;busy?:boolean;onBack:()=>void}) {
  return <div className="character-build-heading" data-controller-row>
    <GameButton variant="custom" className="chamfered-frame build-layer-back" data-creator-option={creator?"build-parent":undefined} data-build-back
      aria-label="Back to character build" disabled={busy} onPress={onBack}><MenuIcon name="back"/><span>Character</span></GameButton>
    {creator ? <h1 className="creator-panel-title">{BUILD_LABELS[section]}</h1> : <strong>{BUILD_LABELS[section]}</strong>}
  </div>;
}
const TALENT_TRACKS = [
  { id: "attributes", label: "Stats" }, { id: "traits", label: "Traits" }, { id: "specialties", label: "Interests" },
] as const;

export function CharacterTalents({ build, level = 1, creator = false }: {
  build: PointBuild; level?: number; creator?: boolean;
}) {
  const [track, setTrack] = useState<PointPool>("attributes");
  const acquired = entries.filter(item => rankRequirementsMet([item.requirement], { self: build }));
  if (!creator) {
    const milestones = entries.filter(entry => entry.pool === track);
    const unlocked = acquired.filter(entry => entry.pool === track);
    return <section className="character-talent-tree" aria-label="Dialogue talent trees">
      <div className="character-talent-toolbar">
        <div className="personality-build-tabs" role="group" aria-label="Talent tracks" data-controller-row data-controller-columns="3">
          {TALENT_TRACKS.map(({ id, label }) => <GameButton key={id} variant="custom"
            className="personality-build-tab chamfered-frame" aria-pressed={track === id} onPress={() => setTrack(id)}>
            {label}
          </GameButton>)}
        </div>
        <span className="character-talent-count">{unlocked.length}/{milestones.length} unlocked</span>
      </div>
      <ul className="character-talent-branches">
        {POINT_POOLS[track].items.map(item => {
          const ranks = [...new Set(milestones.filter(entry => entry.id === item.id).map(entry => entry.minimum))].sort((a, b) => a - b);
          if (!ranks.length) return null;
          return <li key={item.id} className="character-talent-branch">
            <strong>{item.label}</strong>
            <ol aria-label={item.label + " dialogue ranks"}>
              {ranks.map(rank => {
                const reached = build[track][item.id] >= rank;
                return <li key={rank} data-unlocked={reached || undefined}
                  aria-label={`Rank ${rank}, ${reached ? "unlocked" : "locked"}`}>{rank}</li>;
              })}
            </ol>
          </li>;
        })}
      </ul>
    </section>;
  }
  return <section className="character-talents" aria-label="Talents and skills">
    <div className="personality-points-summary menu-panel-frame"><span><strong>{acquired.length} / {entries.length}</strong> dialogue talents acquired</span><small>Level {level}</small></div>
    <div className="character-talent-list">
      {(["attributes","traits","specialties"] as const).map(pool=><section key={pool}>
        <h3>{POINT_POOLS[pool].label}</h3>
        {POINT_POOLS[pool].items.map(item=>{
          const relevant=entries.filter(e=>e.pool===pool&&e.id===item.id);
          const count=acquired.filter(e=>e.pool===pool&&e.id===item.id).length;
          const next=relevant.find(e=>!rankRequirementsMet([e.requirement],{self:build}));
          return <div className="character-talent-row" key={item.id}><span>{item.label}</span><small>{count}/{relevant.length} · {next?"Next rank "+next.minimum:"Acquired"}</small></div>;
        })}
      </section>)}
    </div>
    <small>Rank-based dialogue unlocks only. Skill training and additional rewards are planned.</small>
  </section>;
}
