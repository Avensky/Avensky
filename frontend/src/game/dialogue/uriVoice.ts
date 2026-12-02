import type { UriLineId } from "../hub/uriPrologueModel";
import provenance from "../../../../packages/dialogue-catalog/uri-voice-provenance.v1.json";

const takes = import.meta.glob<string>("./takes/uri-workshop-v1-*.mp3", { eager: true, query: "?url", import: "default" });
export function uriVoiceUrl(line: UriLineId) { return takes[`./takes/uri-workshop-v1-${line}.mp3`]; }
export function uriLineDuration(line: UriLineId) {
  return provenance.takes.find(take => take.lineId === line)?.durationSeconds ?? 8;
}
