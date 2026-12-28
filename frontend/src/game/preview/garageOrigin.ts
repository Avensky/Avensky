import { createScreenNotice } from "../../components/menus/useScreenNotice";

/** Acknowledge the actual start after the first painted frame, so loading
 * cannot consume the notice. Never display arbitrary socket text. */
export function announceGarageOrigin(origin?: string) {
  switch (origin) {
    case "family_garage":
      createScreenNotice().show("Family garage", "status", "Barrio Logan");
      break;
    case "logan_home":
      createScreenNotice().show("Home garage", "status", "Barrio Logan");
      break;
    case "imperial_beach":
      createScreenNotice().show("Home garage", "status", "Imperial Beach");
      break;
    case "regional_start":
      createScreenNotice().show("Garage unavailable. You started at the public spawn.", "status", "Free Drive");
      break;
  }
}
