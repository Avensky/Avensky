import { useMotionView } from "../store/session/networkViews";
import { HEROES } from "../store/alpha/alphaStore";
import { useHeroLoadouts } from "../vehicles/cosmetics/heroLoadouts";
import { useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import { usePreferencesStore } from "../store/preferences";
import { applyUITheme, selectedGarageTheme } from "./catalog";
import { applyGaragePreferences } from "./garagePreferences";
import { useMatchTeamTheme } from "./useMatchTeamTheme";
import "./theme.css";
/** Mount once at the app/preview root. Accessibility follows the same persisted
 * owner on every screen; standalone previews do not invent their own palette. */
export function useAppTheme() {
  const { theme, garage, effects, motion, contrast, scale, matchCockpit } = usePreferencesStore(
    useShallow(s => ({
      theme: s.theme,
      garage: selectedGarageTheme(s),
      effects: s.garageEffects,
      motion: s.reducedMotion,
      contrast: s.highContrast,
      scale: s.menuTextScale,
      matchCockpit: s.vehicleCosmetics.matchCockpit,
    })),
  );
  const body = useMotionView(s => matchCockpit ? s.getMe()?.appearance?.body : undefined);
  const savedBody = useHeroLoadouts(s => {
    if (!matchCockpit || body != null) return undefined;
    const vehicle = HEROES.find(h => h.id === s.defaultHero)?.vehicle;
    return s.loadouts[vehicle ?? ""]?.body;
  });
  const chosen = body ?? savedBody;
  const accent = chosen && chosen !== "factory" && chosen !== "theme" ? chosen : "var(--app-accent)";

  // Keep slider updates independent of palette and cockpit changes.
  useEffect(() => {
    applyUITheme(theme, garage);
  }, [theme, garage]);
  useEffect(() => {
    applyGaragePreferences(document.documentElement, effects, motion, contrast);
  }, [effects, motion, contrast]);
  useEffect(() => {
    document.documentElement.style.setProperty("--menu-text-scale", String(scale));
  }, [scale]);
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--vehicle-accent", matchCockpit ? accent : "#a13c3d");
    root.dataset.matchCockpit = String(matchCockpit);
  }, [matchCockpit, accent]);
  useMatchTeamTheme();
}
