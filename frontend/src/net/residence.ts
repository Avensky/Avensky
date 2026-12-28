import { requestSocial } from "./socialClient";
import type { ResidenceId } from "./parking";

export function isResidence(value: unknown): value is ResidenceId {
  return value === "logan_home" || value === "imperial_beach";
}

type Housing = { career_id: string; residence_id: ResidenceId | null; owned: ResidenceId[] };

// A title gives access to a bay. Only an explicit move changes the character's home.
export async function requestResidence(careerId: string, moveTo?: ResidenceId | null) {
  const data = moveTo === undefined
    ? await requestSocial("residence_get", { career_id: careerId })
    : await requestSocial("residence_move", { career_id: careerId, residence_id: moveTo });
  const home = data.housing as Housing | undefined;
  if (!home || home.career_id !== careerId || !Array.isArray(home.owned) || !home.owned.every(isResidence)
    || (home.residence_id !== null && (!isResidence(home.residence_id) || !home.owned.includes(home.residence_id)))
    || (moveTo !== undefined && home.residence_id !== moveTo))
    throw Error("Could not confirm this character’s home. Refresh and try again.");
  return home.residence_id;
}
