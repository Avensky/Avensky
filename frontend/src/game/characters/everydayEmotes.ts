import type { Emote } from "./garageEmotes";

const palmOut = [[0, 1, .05], [0, -.05, 1]] as const;
const palmUp = [[0, .08, 1], [0, 1, -.08]] as const;
const raised = {
  right: [[-.46, .75, .44], [-.03, 1, .17]], rightPalm: palmOut,
  fingers: [null, "open"], sway: -.022, head: [-.1, -.25, .06], face: [.48, .38],
} as const;
const thanks = {
  right: [[-.38, -.35, .7], [.14, .83, .48]], rightPalm: palmOut,
  fingers: [null, "open"], face: [.84, .24],
} as const;

// These two are also sampled once per pickup stage by the hub controller.
// Neither moves the root in the world or sends an interaction request.
export const HAIL_CAB: Emote = { id: "hail-cab", name: "Hail a cab", duration: 2.65, keys: [
  [0, {}], [.12, { head: [-.08, -.4, .04], torso: [.04, -.11, 0], rightHand: [-1.4, -.46, .48] }],
  [.29, raised],
  [.41, { ...raised, rightPalm: [[-.42, .91, 0], [0, 0, 1]], torso: [-.05, -.08, .04] }],
  [.53, { ...raised, right: [[-.29, .91, .21], [.19, 1, .15]], rightPalm: [[.32, .95, 0], [0, 0, 1]] }],
  [.68, { ...raised, head: [-.02, -.11, 0] }],
  [.83, { ...thanks, head: [.08, -.15, 0] }], [1, {}],
] };
export const PICKUP_THANKS: Emote = { id: "pickup-thanks", name: "Thank the driver", duration: 1.9, keys: [
  [0, {}], [.19, { head: [-.08, .18, 0], face: [.46, .24] }],
  [.34, { ...thanks, head: [-.04, .1, -.04] }],
  [.51, { ...thanks, head: [.19, .06, 0], torso: [.09, 0, 0], blink: .6, rise: -.02 }],
  [.67, { ...thanks, head: [-.04, .09, -.03], rightPalm: [[.33, .94, .1], [0, 0, 1]] }],
  [.84, { rightHand: [-1.09, -.52, .56], face: [.52, .16] }], [1, {}],
] };

const knock = { rightHand: [-.93, .09, .85], fingers: [null, "fist"], torso: [.06, .09, 0] } as const;
const tap = { rightHand: [-.82, -.18, .79], fingers: [null, "point"], rightPalm: [[0, .02, 1], [0, -1, .02]] } as const;
const shake = { rightHand: [-.45, -.43, .85], rightPalm: [[0, 0, 1], [1, 0, 0]], face: [.63, .15] } as const;
const invite = { rightHand: [-1.62, -.29, .64], rightPalm: [[-.81, 0, .57], [0, 1, 0]], fingers: [null, "open"] } as const;
const both = { leftHand: [1.27, -.06, .67], rightHand: [-1.27, -.06, .67], fingers: ["open", "open"] } as const;
const shrug = { ...both, leftPalm: palmUp, rightPalm: palmUp, face: [.22, .78] } as const;
const pump = { leftHand: [.94, -.01, .42], rightHand: [-.94, -.01, .42], fingers: ["fist", "fist"], face: [.95, .41] } as const;

// Staged solo gestures. World interactions must resolve the partner or prop
// separately before treating any key as a contact.
export const EVERYDAY_EMOTES: readonly Emote[] = [
  HAIL_CAB, PICKUP_THANKS,
  { id: "knock-twice", name: "Double knock", duration: 2.35, keys: [
    [.16, { head: [.09, -.07, 0], rightHand: [-1.22, -.34, .54] }],
    [.29, { ...knock, rightHand: [-.95, .18, .58] }], [.36, knock],
    [.44, { ...knock, rightHand: [-.95, .17, .62] }], [.51, knock],
    [.59, { ...knock, rightHand: [-.95, .14, .61] }],
    [.77, { head: [.01, .13, .13], torso: [.1, .12, 0], face: [.1, .49] }],
  ] },
  { id: "call-lift", name: "Press elevator button", duration: 2.45, keys: [
    [.15, { head: [.18, -.18, 0], torso: [.04, 0, 0] }],
    [.32, { ...tap, rightHand: [-.9, -.23, .55], head: [.18, -.12, 0] }],
    [.43, { ...tap, head: [.2, -.15, 0], torso: [.085, .1, 0] }],
    [.50, { ...tap, rightHand: [-.82, -.18, .72], head: [.05, -.08, 0] }],
    [.66, { rightHand: [-1.2, -.56, .46], head: [-.28, .12, 0], face: [.2, .41] }],
    [.84, { head: [-.2, .1, 0], blink: .75 }],
  ] },
  { id: "offer-hand", name: "Offer a handshake", duration: 2.8, keys: [
    [.16, { head: [.13, 0, .03], torso: [.07, 0, 0], face: [.37, .22] }],
    [.32, { ...shake, fingers: [null, "open"] }],
    [.46, { ...shake, torso: [.08, .1, 0], fingerCurls: { r: [.42, .29, .36, .42, .46] } }],
    [.55, { ...shake, rightHand: [-.45, -.54, .82], head: [.12, .01, 0], fingers: [null, "cup"] }],
    [.64, { ...shake, fingers: [null, "cup"] }], [.73, { ...shake, fingers: [null, "open"] }],
    [.87, { rightHand: [-.98, -.64, .55], face: [.41, .18] }],
  ] },
  { id: "high-five", name: "High five", duration: 1.95, keys: [
    [.17, { ...thanks, rise: -.046, torso: [-.1, -.15, 0] }],
    [.33, { ...raised, rightHand: [-1.11, .53, .44] }],
    [.46, { ...thanks, rightHand: [-.74, .31, .91], torso: [.14, .2, 0], head: [-.16, 0, 0] }],
    [.54, { ...thanks, rightHand: [-.88, .36, .75], head: [-.09, -.04, .12] }],
    [.7, { ...thanks, head: [.11, 0, 0], rise: -.03, fingers: [null, "fist"] }],
  ] },
  { id: "after-you", name: "After you", duration: 3.1, keys: [
    [.17, { rightHand: [-.22, -.36, .44], head: [-.05, .16, 0] }],
    [.31, { ...invite, rightHand: [-.55, -.27, .72], face: [.36, .21] }],
    [.52, { ...invite, torso: [.21, -.29, 0], head: [.14, -.27, 0], rise: -.041, face: [.72, .22] }],
    [.68, { ...invite, torso: [.1, -.18, 0], head: [-.02, .22, .06], face: [.67, .25] }],
    [.87, { rightHand: [-1.32, -.61, .36], head: [.08, .09, .01] }],
  ] },
  { id: "wait-up", name: "Wait for me", duration: 2.4, keys: [
    [.14, { torso: [.08, 0, 0], face: [-.12, .48] }],
    [.31, { ...both, rightPalm: palmOut, leftPalm: palmOut, torso: [.13, 0, 0], rise: -.052 }],
    [.45, { ...both, rightPalm: palmOut, leftPalm: palmOut, head: [-.11, 0, 0] }],
    [.57, { ...both, rightHand: [-1.19, -.22, .83], leftHand: [1.19, -.22, .83], rise: -.038, face: [.2, .49] }],
    [.76, { ...thanks, head: [.14, .11, 0] }],
  ] },
  { id: "quiet-please", name: "Keep it quiet", duration: 2.6, keys: [
    [.14, { head: [.02, .32, 0], face: [0, .45] }],
    [.28, { head: [.01, -.21, .03], rightHand: [-.47, -.1, .43], fingers: [null, "point"] }],
    ...[.42, .56, .71].map((time, i) => [time, { rightAtLips: true, fingers: [null, "point"],
      rightPalm: palmOut, head: [.045, i === 1 ? .085 : -.04, .06], face: [.14, .29] }] as const),
    [.84, { rightHand: [-.65, -.31, .45], face: [.43, .18] }],
  ] },
  { id: "no-idea", name: "No idea", duration: 2.65, keys: [
    [.18, { head: [.04, .23, .04], rightHand: [-1.4, -.42, .57] }],
    [.34, { ...shrug, head: [-.03, -.12, .07], rise: -.04 }],
    [.45, { ...shrug, head: [-.11, 0, .12], torso: [-.05, 0, 0] }],
    [.61, { ...shrug, head: [-.06, .06, .1], blink: .84 }],
    [.74, { ...shrug, head: [.06, 0, .06], face: [.52, .32] }],
    [.88, { leftHand: [1.31, -.48, .47], rightHand: [-1.31, -.48, .47] }],
  ] },
  { id: "double-pump", name: "Double fist pump", duration: 2.3, keys: [
    [.15, { ...pump, rise: -.07, torso: [.17, 0, 0] }],
    [.28, { ...pump, rightHand: [-.97, .68, .4], torso: [-.07, .17, 0], head: [-.16, 0, 0] }],
    [.41, { ...pump, rise: -.06, torso: [.12, .07, 0] }],
    [.55, { ...pump, leftHand: [.97, .68, .4], torso: [-.07, -.17, 0], head: [-.16, 0, 0] }],
    [.7, { ...pump, rise: -.032, head: [.09, 0, 0] }], [.86, { face: [.69, .29] }],
  ] },
  { id: "stretch-break", name: "Stretch break", duration: 4.1, keys: [
    [.14, { ...both, rise: -.036, head: [.13, 0, 0] }],
    [.31, { ...both, leftHand: [.77, .81, .16], rightHand: [-.77, .81, .16], head: [-.17, 0, 0] }],
    [.45, { ...both, leftHand: [.53, .88, .2], rightHand: [-.81, .84, .15], torso: [-.07, 0, .19], blink: .84 }],
    [.63, { ...both, leftHand: [.81, .84, .15], rightHand: [-.53, .88, .2], torso: [-.07, 0, -.19], head: [-.15, 0, .11] }],
    [.79, { ...both, leftHand: [1.77, .23, .22], rightHand: [-1.77, .23, .22], face: [.46, .12] }],
    [.91, { head: [.13, 0, 0], rise: -.028 }],
  ] },
];

type Pose = Emote["keys"][number][1];

/** Keep the same saved ID and tempo. The left hand carries the bag, so
 * preserve its knuckle anchor even at the first and last sample. */
function carryingPose(id: string, time: number, pose: Pose): Pose {
  const carry: Pose = {
    ...pose, left: undefined, leftHand: undefined, leftPalm: undefined,
    fingers: ["pole-grip", pose.fingers?.[1] ?? null],
    fingerCurls: { ...pose.fingerCurls, l: [.65, .73, .79, .81, .78] },
  };
  // Both beats now land on the free hand. Keep the shoulder above its
  // supporting hip when reaching overhead with a weight on the other side.
  if (id === "double-pump" && time === .55)
    return { ...carry, rightHand: [-.82, .73, .36], torso: [-.055, .11, .04] };
  if (id === "stretch-break" && (time === .45 || time === .63))
    return { ...carry, rightHand: time === .45 ? [-.77, .84, .15] : [-.36, .92, .22],
      torso: [-.045, .06, time === .45 ? -.06 : -.12] };
  if (id === "no-idea" && time === .45)
    return { ...carry, rightHand: [-1.45, .06, .58], head: [-.06, -.17, .1] };
  if (id === "wait-up" && time === .57)
    return { ...carry, rightPalm: palmOut, rightHand: [-1.04, .04, .88] };
  return carry;
}

export const EVERYDAY_WITH_BAG: readonly Emote[] = EVERYDAY_EMOTES.map(emote => {
  const keys: Emote["keys"] = [
    [0, carryingPose(emote.id, 0, {})],
    ...emote.keys.filter(([time]) => time > 0 && time < 1)
      .map(([time, pose]) => [time, carryingPose(emote.id, time, pose)] as const),
    [1, carryingPose(emote.id, 1, {})],
  ];
  return { ...emote, keys };
});
