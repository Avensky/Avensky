import { useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useSocialStore } from "../../store/social/socialStore";
import { emptyBuild, type PointBuild } from "../../../../packages/dialogue-catalog/progression.mjs";
import { readPointBuild, savePointBuild } from "./pointBuildStorage";
import { PersonalityPoints } from "../welcome/PersonalityPoints";
import { CharacterBuildTiles, CharacterBuildBack, CharacterTalents, type BuildSection } from "./CharacterBuildTiles";
import type { WardrobeNavigation } from "./DressingRoom";

type EditorProps = {owner:string;slot:string;level:number;disabled:boolean;styleContent:ReactNode;navigation?:Ref<WardrobeNavigation>;onEmotes?:()=>void};
function BuildEditor({owner,slot,level,disabled,styleContent,navigation,onEmotes}:EditorProps) {
  const [build,setBuild]=useState(()=>readPointBuild(owner,slot,level)??emptyBuild());
  const [section,setSection]=useState<BuildSection|null>(null);
  const [issue,setIssue]=useState("");
  const root=useRef<HTMLElement>(null);
  const prior=useRef<BuildSection|null>(null);
  function open(next:BuildSection) {prior.current=next;setSection(next);}
  function back() {if(!section)return false;setSection(null);return true;}
  useImperativeHandle(navigation,()=>({back}),[section]);
  useLayoutEffect(()=>{
    if(section)root.current?.querySelector<HTMLElement>("[data-build-back]")?.focus({preventScroll:true});
    else if(prior.current){
      root.current?.querySelector<HTMLElement>('[data-build-tile="'+prior.current+'"]')?.focus({preventScroll:true});
      prior.current=null;
    }
  },[section]);
  function update(next:PointBuild) {
    const profile=useSocialStore.getState().view?.profile;
    if(disabled||profile?.id!==owner||profile.active_character_id!==slot||profile.characters?.find(item=>item.id===slot)?.level!==level) return;
    if(!savePointBuild(owner,slot,level,next)){setIssue("Unable to save dialogue points on this device.");return;}
    setIssue("");setBuild(next);
  }
  return <section ref={root} className="character-build-growth" aria-label="Self growth">
    {section ? <CharacterBuildBack section={section} onBack={back}/> : <h3>Self growth</h3>}
    {!section && <CharacterBuildTiles build={build} level={level} busy={disabled} onOpen={open}/>}
    {section && section!=="style" && section!=="talents" && <PersonalityPoints key={section} pool={section} build={build} level={level} onChange={update} busy={disabled}/>}
    {section==="style" && styleContent}
    {section==="talents" && <CharacterTalents build={build} level={level} onEmotes={onEmotes}/>}
    {issue&&<p role="alert">{issue}</p>}
  </section>;
}
export function CharacterProgression({disabled,styleContent,navigation,onEmotes}:{disabled:boolean;styleContent:ReactNode;navigation?:Ref<WardrobeNavigation>;onEmotes?:()=>void}) {
  const owner=useSocialStore(s=>s.view?.profile.id);
  const slot=useSocialStore(s=>s.view?.profile.active_character_id);
  const level=useSocialStore(s=>s.view?.profile.characters?.find(item=>item.id===s.view?.profile.active_character_id)?.level);
  if(!owner||!slot||!level)return <>{styleContent}<p>Connect a saved character to allocate progression points.</p></>;
  return <BuildEditor key={JSON.stringify([owner,slot,level])} owner={owner} slot={slot} level={level} disabled={disabled}
    styleContent={styleContent} navigation={navigation} onEmotes={onEmotes}/>;
}
