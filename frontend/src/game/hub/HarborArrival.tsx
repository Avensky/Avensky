import { useEffect } from "react";
import { createScreenNotice } from "../../components/menus/useScreenNotice";
import { useSocialStore } from "../../store/social/socialStore";
import { useWorldStore } from "../../store/world/worldStore";

const arrivals = new Set<string>();

/** Introduce the starting grid once per character on this device, after the garage reveal. */
export function HarborArrival() {
  const inHarbor = useWorldStore(s => s.map?.map_id === "harbor_gate");
  const profile = useSocialStore(s => s.view?.profile);
  const character = profile?.active_character_id ?? profile?.id;
  useEffect(() => {
    if (!inHarbor || !character || !profile?.id) return;
    const key = "avensky-harbor-arrival:" + JSON.stringify([profile.id, character]);
    if (arrivals.has(key)) return;
    try { if (localStorage.getItem(key)) return; } catch { /* Private browsing may disable storage. */ }
    const notice = createScreenNotice();
    notice.show("Follow the amber lights to the starting grid.", "status", "Harbor Gate");
    arrivals.add(key);
    try { localStorage.setItem(key, "1"); } catch { /* Keep the in-memory marker. */ }
  }, [inHarbor, profile?.id, character]);
  return null;
}
