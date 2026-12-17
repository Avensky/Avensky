import { useState } from "react";
import { useSocialStore } from "../../store/social/socialStore";
import { emptyBuild, type PointBuild, type PointPool } from "../../../../packages/dialogue-catalog/progression.mjs";
import { readPointBuild, savePointBuild } from "./pointBuildStorage";
import { PersonalityPoints } from "../welcome/PersonalityPoints";
import { CharacterTalents } from "./CharacterBuildTiles";

type ProgressionSection = PointPool | "talents";

function BuildEditor({ owner, slot, level, disabled, section }: {
  owner: string; slot: string; level: number; disabled: boolean; section: ProgressionSection;
}) {
  const [build, setBuild] = useState(() => readPointBuild(owner, slot, level) ?? emptyBuild());
  const [issue, setIssue] = useState("");

  function update(next: PointBuild) {
    const profile = useSocialStore.getState().view?.profile;
    if (disabled || profile?.id !== owner || profile.active_character_id !== slot ||
        profile.characters?.find(item => item.id === slot)?.level !== level) return;
    if (!savePointBuild(owner, slot, level, next)) {
      setIssue("Unable to save dialogue points on this device.");
      return;
    }
    setIssue("");
    setBuild(next);
  }

  return <>
    {section === "talents" ? <CharacterTalents build={build} level={level} /> :
      <PersonalityPoints key={section} pool={section} build={build} level={level} onChange={update} busy={disabled} />}
    {issue && <p role="alert">{issue}</p>}
  </>;
}

export function CharacterProgression({ disabled, section }: { disabled: boolean; section: ProgressionSection }) {
  const owner = useSocialStore(s => s.view?.profile.id);
  const slot = useSocialStore(s => s.view?.profile.active_character_id);
  const level = useSocialStore(s => s.view?.profile.characters?.find(item => item.id === s.view?.profile.active_character_id)?.level);
  if (!owner || !slot || !level) return <p>Connect a saved character to view progression.</p>;
  return <BuildEditor key={JSON.stringify([owner, slot, level])} owner={owner} slot={slot} level={level}
    disabled={disabled} section={section} />;
}
