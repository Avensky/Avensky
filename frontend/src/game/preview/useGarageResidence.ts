import { useLayoutEffect } from "react";
import { requestResidence } from "../../net/residence";
import { useSocialStore } from "../../store/social/socialStore";
import { setGarageResidence } from "./liveGarageRuntime";

// Undefined follows the active career. Null is sign-in or a new character.
export function useGarageResidence(visible: boolean, preview?: string | null) {
  const owner = useSocialStore(s => s.available && !s.entryIssue && s.profileStatus === "ready" ? s.view?.profile.id : undefined);
  const career = useSocialStore(s => {
    const profile = s.view?.profile;
    if (!profile || !owner || !visible) return;
    if (preview === undefined) return profile.active_character_id ?? profile.id;
    return profile.characters?.find(slot => slot.id === preview)?.id;
  });
  useLayoutEffect(() => {
    // Clear synchronously when leaving a character, even if the next read fails.
    setGarageResidence("family");
    if (!owner || !career) return;
    let current = true;
    // Coalesce rapid roster changes without delaying character selection.
    const timer = window.setTimeout(() => {
      void requestResidence(career).then(id => {
        if (current) setGarageResidence(id === "logan_home" ? "logan" : id === "imperial_beach" ? "imperial-beach" : "family");
      }).catch(() => { /* An offline or older server still has the family workshop. */ });
    }, 100);
    return () => { current = false; window.clearTimeout(timer); };
  }, [owner, career]);
}
