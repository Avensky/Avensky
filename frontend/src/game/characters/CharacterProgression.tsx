import { useState } from "react";
import { GameButton } from "../../components/GameButton";
import { useSocialStore } from "../../store/social/socialStore";
import { emptyBuild, POINT_POOLS, type PointBuild, type PointPool } from "../../../../packages/dialogue-catalog/progression.mjs";
import { readPointBuild, savePointBuild } from "./pointBuildStorage";
import { PersonalityPoints, POINT_SECTIONS } from "../welcome/PersonalityPoints";

function BuildEditor({owner,slot,level,disabled}:{owner:string;slot:string;level:number;disabled:boolean}) {
  const [build,setBuild]=useState(()=>readPointBuild(owner,slot,level)??emptyBuild());
  const [pool,setPool]=useState<PointPool>("attributes");
  const [issue,setIssue]=useState("");
  function update(next:PointBuild) {
    const profile=useSocialStore.getState().view?.profile;
    if(disabled||profile?.id!==owner||profile.active_character_id!==slot||profile.characters?.find(item=>item.id===slot)?.level!==level) return;
    if(!savePointBuild(owner,slot,level,next)){setIssue("Unable to save dialogue points on this device.");return;}
    setIssue("");setBuild(next);
  }
  return <section aria-label="Dialogue progression">
    <h3>Character progression</h3>
    <div className="personality-build-tabs" data-controller-row data-controller-columns="3" role="group" aria-label="Point pools">
      {POINT_SECTIONS.map(id=><GameButton key={id} variant="custom" className="personality-build-tab chamfered-frame"
        aria-pressed={pool===id} selected={pool===id} disabled={disabled} onPress={()=>setPool(id)}>{POINT_POOLS[id].label}</GameButton>)}
    </div>
    <PersonalityPoints key={pool} pool={pool} build={build} level={level} onChange={update} busy={disabled}/>
    {issue&&<p role="alert">{issue}</p>}
  </section>;
}
export function CharacterProgression({disabled}:{disabled:boolean}) {
  const owner=useSocialStore(s=>s.view?.profile.id);
  const slot=useSocialStore(s=>s.view?.profile.active_character_id);
  const level=useSocialStore(s=>s.view?.profile.characters?.find(item=>item.id===s.view?.profile.active_character_id)?.level);
  if(!owner||!slot||!level)return null;
  return <BuildEditor key={JSON.stringify([owner,slot,level])} owner={owner} slot={slot} level={level} disabled={disabled}/>;
}
