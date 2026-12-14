import { POINT_POOLS } from "./progression.mjs";
// One rank rule for the director and read-only creator preview.
export function validRankRequirement(requirement) {
  if(!requirement||!Object.hasOwn(POINT_POOLS,requirement.pool)||!["self","A","B"].includes(requirement.speaker))return false;
  const p=POINT_POOLS[requirement.pool];
  return p.items.some(item=>item.id===requirement.id)&&Number.isSafeInteger(requirement.minimum)&&requirement.minimum>p.base&&requirement.minimum<=p.cap;
}

export function rankRequirementsMet(requirements,actors) {
  if(!Array.isArray(requirements)||!requirements.length)return false;
  return requirements.every(req=>{
    if(!validRankRequirement(req))return false;
    const p=POINT_POOLS[req.pool];
    const rank=actors?.[req.speaker]?.[req.pool]?.[req.id];
    return Number.isSafeInteger(rank)&&rank>=req.minimum&&rank<=p.cap;
  });
}

export function rankDialogueEntries(catalog) {
  // Preview only rank-gated local idle lines with no additional event predicates.
  // Context-sensitive, multiplayer, and multi-speaker dialogue is not auditioned.
  return catalog.entries.flatMap(entry=>{
    const eligibility=entry.eligibility;
    const requirements=eligibility?.speakerRanks;
    if(entry.type!=="line"||entry.triggerId!=="idle.solo"||entry.lines.length!==1||
      Object.keys(eligibility??{}).length!==1||!Array.isArray(requirements)||requirements.length!==1)return [];
    const req=requirements[0],line=entry.lines[0];
    if(!validRankRequirement(req)||req.speaker!=="self"||line.speaker!=="self"||typeof line.subtitle!=="string"||!line.subtitle.trim())return [];
    return [{pool:req.pool,id:req.id,minimum:req.minimum,entryId:entry.id,lineId:line.id,text:line.subtitle,requirement:req}];
  });
}

export function rankDialoguePreview(entries,build,pool,id) {
  const available=entries.filter(item=>rankRequirementsMet([item.requirement],{self:build}));
  const selected=entries.filter(item=>item.pool===pool&&item.id===id).sort((a,b)=>a.minimum-b.minimum||a.lineId.localeCompare(b.lineId));
  const unlocked=selected.filter(item=>rankRequirementsMet([item.requirement],{self:build}));
  const locked=selected.find(item=>!rankRequirementsMet([item.requirement],{self:build}))??null;
  return {totalAvailable:available.length,available:unlocked.length,total:selected.length,current:unlocked.at(-1)??null,next:locked};
}
