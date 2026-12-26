// Advice for the practice pad. Only the server can score a maneuver.
export function drivingTips(handbrake: string, brake: string) {
  return [
    {
      name: "Clean drift",
      cue: "Catch the slide",
      text: "On the practice pad, keep all four tires on pavement above 20 mph. Hold 10–25° of slip and countersteer. Straighten for half a second to collect 50 points after a one-second hold or 100 after two seconds.",
    },
    {
      name: "E-brake tap",
      cue: "Start with the stock BRZ",
      text: `Try a dry bend at 42 mph with traction control off. Turn in, tap ${handbrake} on keyboard, B on controller or the released touch lever. Let go, steer into the slide and feed in power.`,
    },
    {
      name: "Lift-off",
      cue: "Practice weight transfer",
      text: "Enter a bend on steady throttle. Lift briefly as you turn to move load toward the front tires. If the rear starts to rotate, ease in power and countersteer.",
    },
    {
      name: "Flick",
      cue: "Practice a change of direction",
      text: "On a wide, clear practice pad, make a small steering input away from the bend, then turn in as the car rolls back. Catch the rear with a small opposite input.",
    },
    {
      name: "Trail braking",
      cue: "Practice a light brake entry",
      text: `Slow before the bend. Ease off the service brake (${brake}, LT or the brake pedal) as you turn in. Release it as the rear rotates, then balance the slide with the throttle.`,
    },
    {
      name: "Power oversteer",
      cue: "Balance the rear tires",
      text: "In a rear-wheel-drive car, add power as the rear starts to slip. Ease off if the angle grows. A stock BRZ can hold grip on throttle alone, so try a tap entry first.",
    },
    {
      name: "Slipstream",
      cue: "Follow the same car",
      text: "Keep both cars at 45 mph or more on the same paved road. Stay in the airflow behind the lead car for two continuous seconds to earn 25 points. No pass needed.",
    },
    {
      name: "Clean pass",
      cue: "Wait for Pass ready",
      text: "Leave the slipstream, pull alongside and clear the lead car within five seconds without contact for 100 more points. Each pair of cars can earn each drafting bonus once per session.",
    },
  ];
}
