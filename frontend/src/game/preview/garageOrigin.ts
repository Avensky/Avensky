import { createScreenNotice } from "../../components/menus/useScreenNotice";

/** Acknowledge the actual start after the first painted frame, so loading
 * cannot consume the notice. Never display arbitrary socket text. */
export function announceGarageOrigin(origin?: string) {
  switch (origin) {
    case "last_location":
      createScreenNotice().show("Back where you left off", "status", "Free Drive");
      break;
    case "family_garage":
      createScreenNotice().show("Family garage", "status", "Barrio Logan");
      break;
    case "logan_home":
      createScreenNotice().show("Home garage", "status", "Barrio Logan");
      break;
    case "imperial_beach":
      createScreenNotice().show("Home garage", "status", "Imperial Beach");
      break;
    case "logan_street":
      createScreenNotice().show("Garage unavailable. Starting on the street by the house.", "status", "Barrio Logan");
      break;
    case "regional_start":
      createScreenNotice().show("Garage unavailable. You started at the public spawn.", "status", "Free Drive");
      break;
  }
}
