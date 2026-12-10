import { MathUtils } from "three";
import type { CockpitTake } from "../characters/cockpitEmotes";

/** Fitted garage playback only. Phase is normalized and seekable. All takes
 * return the limbs to the wheel and release the pedals at both endpoints. */
export function sampleCityDriving(id: CockpitTake["id"] | null, phase: number, steeringSide = 1) {
  const ramp = (a: number, b: number) => MathUtils.smoothstep(phase, a, b);
  const hold = (a: number, b: number, c: number, d: number) => ramp(a, b) - ramp(c, d);
  let lookYaw = 0, lookPitch = 0, bodyYaw = 0, bodyPitch = 0, gesture = 0;
  let brake = 0, brakeFoot = 0, clutch = 0, throttle = 0, steering = 0;
  switch (id) {
    case "drive-check-left":
    case "drive-check-right": {
      const side = id === "drive-check-left" ? 1 : -1;
      const mirror = hold(.04, .16, .24, .37);
      const shoulder = hold(.22, .44, .57, .79);
      bodyYaw = side * .23 * hold(.27, .47, .61, .84);
      lookYaw = side * (.39 * mirror + .93 * shoulder);
      lookPitch = .065 * mirror - .11 * shoulder;
      steering = side * .12 * hold(.68, .81, .86, .99);
      break;
    }
    case "drive-passenger": {
      const toward = -steeringSide;
      bodyYaw = toward * .14 * hold(.13, .31, .65, .9);
      lookYaw = toward * .69 * hold(.07, .26, .61, .84);
      lookPitch = .18 * hold(.3, .39, .4, .49) - .055 * hold(.48, .56, .59, .71);
      break;
    }
    case "drive-yield":
      brakeFoot = hold(.03, .14, .87, .99);
      brake = .58 * hold(.14, .23, .78, .87);
      bodyPitch = .085 * brake;
      gesture = hold(.28, .42, .58, .74);
      lookYaw = .32 * hold(.12, .29, .39, .55) - .28 * hold(.52, .67, .74, .86);
      lookPitch = .15 * hold(.38, .46, .47, .54);
      break;
    case "drive-hill-start":
      brakeFoot = hold(.015, .10, .50, .61);
      brake = hold(.10, .17, .40, .50);
      clutch = hold(.07, .19, .36, .54) * .48 + hold(.07, .19, .65, .85) * .52;
      throttle = .32 * hold(.61, .73, .81, .93) + .21 * hold(.73, .82, .86, .99);
      lookPitch = .16 * hold(.13, .22, .27, .38) - .065 * throttle;
      bodyPitch = .065 * brake - .15 * throttle;
      break;
    case "drive-stop":
      brakeFoot = hold(.03, .14, .79, .88);
      brake = .75 * hold(.14, .27, .69, .79);
      bodyPitch = .14 * brake - .065 * hold(.27, .34, .59, .78);
      lookPitch = .08 * hold(.19, .27, .3, .37);
      lookYaw = .68 * hold(.29, .38, .42, .52) - .66 * hold(.50, .59, .63, .73);
      throttle = .28 * hold(.88, .93, .95, 1);
      break;
    default: return;
  }
  return { lookYaw, lookPitch, bodyYaw, bodyPitch, gesture, brake, brakeFoot, clutch, throttle, steering };
}
