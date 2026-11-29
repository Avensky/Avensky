import type { PointBuild, PointPool } from "./progression.mjs";
export type RankRequirement={speaker:"self"|"A"|"B";pool:PointPool;id:string;minimum:number};
export type RankDialogueEntry={pool:PointPool;id:string;minimum:number;entryId:string;lineId:string;text:string;requirement:RankRequirement};
export function validRankRequirement(requirement:unknown):boolean;
export function rankRequirementsMet(requirements:unknown,actors:unknown):boolean;
export function rankDialogueEntries(catalog:{entries:unknown[]}):RankDialogueEntry[];
export function rankDialoguePreview(entries:RankDialogueEntry[],build:PointBuild,pool:PointPool,id:string):{totalAvailable:number;available:number;total:number;current:RankDialogueEntry|null;next:RankDialogueEntry|null};
