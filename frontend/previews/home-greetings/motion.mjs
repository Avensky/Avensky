// Stage in metres. +X faces the partner, +Y is up, +Z is the actor's right.
// Both actors turn with the stage. The camera never contributes to a pose.
export const takes = {
  showdown: { title: "Rock, paper, scissors", duration: 6.6, cues: [[2.7, "Tie"], [5, "Rematch"]] },
  five: { title: "Double high five", duration: 5.6, cues: [[1.9, "First palm"], [3.25, "Second palm"]] },
  dap: { title: "Dap and hug", duration: 7, cues: [[1.45, "Clasp"], [2.04, "Shake"], [3.86, "Hug"]] },
};

export function crossedClasp(from, to) {
  const impact = takes.dap.cues[0][0];
  return from < impact && to >= impact;
}

const { sin, cos, PI } = Math;
function ease(value) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}
const rise = (t, start, end) => ease((t - start) / (end - start));
const hold = (t, a, b, c, d) => rise(t, a, b) * (1 - rise(t, c, d));
const mix = (p, q, f) => p.map((x, i) => x + (q[i] - x) * f);
function track(t, keys) {
  for (let i = 1; i < keys.length; i++) {
    const [a, p] = keys[i - 1], [b, q] = keys[i];
    if (t <= b) return mix(p, q, rise(t, a, b));
  }
  return keys.at(-1)[1];
}

// A supporting shoe has constant stage coordinates. Move the pelvis between
// foot plants and let the dressed rig solve the knee and ankle below it.
function walk(t, right) {
  const frames = right
    ? [[.82, 1.38, 5.58, 6.19, .255, .02], [2.81, 3.43, 4.58, 5.13, .187, .09]]
    : [[.18, .86, 6.13, 6.84, .338, .02], [2.28, 2.87, 5.08, 5.67, .264, .09]];
  let x = 0, y = 0, z = 0;
  for (const [a, b, c, d, f, r] of frames) {
    const phase = hold(t, a, b, c, d);
    x += f * phase;
    y += .062 * sin(PI * phase);
    z += r * phase;
  }
  return [x, y, z];
}

export function partnerPose(id, time, role) {
  const t = Math.max(0, Math.min(time, takes[id].duration));
  const gate = (...range) => hold(t, ...range);
  const dap = id === "dap", five = id === "five";
  const feet = dap ? [walk(t, true), walk(t, false)] : [[0, 0, 0], [0, 0, 0]];
  const [stride, , offset] = mix(feet[0], feet[1], .5);
  const start = dap ? .758 : five ? .395 : .459;
  const gap = start - stride;
  const embrace = dap ? gate(2.36, 3.53, 4.47, 5.56) : 0;
  const active = dap ? gate(.12, .9, 5.3, 6.48) : five ? gate(.2, 1.1, 3.88, 5.12) : gate(.16, .99, 5.52, 6.4);
  const tap = five ? gate(1.6, 1.875, 1.925, 2.14) + gate(2.97, 3.225, 3.275, 3.51) : 0;
  const shake = dap ? gate(1.54, 1.82, 1.87, 2.13) - .48 * gate(1.9, 2.12, 2.16, 2.38) : 0;
  const throwSign = gate(2.32, 2.51, 3.13, 3.42) + gate(4.63, 4.83, 5.38, 5.71);
  const count = [1.37, 1.93, 2.49, 3.68, 4.24, 4.8].reduce(
    (n, c) => n + gate(c - .278, c - .033, c + .033, c + .278), 0);
  const bow = dap ? .055 * active + .116 * embrace : five ? .008 * active + .018 * tap : .09 * active + .024 * count;
  const gaze = dap ? .12 * gate(.5, 1.35, 2.2, 2.85) + .1 * embrace
    : five ? -.065 * active + .05 * tap : .31 * active - .18 * throwSign;
  return { id, t, role, start, feet, gap, offset, active, tap, shake, embrace,
    throwSign, count, bow, gaze, nod: dap ? .106 * gate(4.83, 5.18, 5.21, 5.6) : 0 };
}

// Key = [forward, height, lateral, finger elevation, inward angle,
//        forearm roll, finger closure, scissors spread] in the player's frame.
// Keys in contact use the same location in the shared pair frame.
export function handTarget(p, right, shoulderHeight, reach, palmLength) {
  const { id, t, role, gap, offset, embrace, active, shake, count, throwSign } = p;
  const side = right ? 1 : -1, h = shoulderHeight;
  const rest = [.107, h - .852 * reach - palmLength, .277, -1.29, .08, .1, .21, 0];
  const prep = [.281, h - .282, .194, -.25, .36, .06, .24, 0];
  let key;
  if (id === "showdown") {
    if (right) {
      const fist = [.30, 1.29 - .114 * count, .076, .54 - .56 * count, .45, .47, .98, 0];
      const sign = !role && t > 3.45 ? [.31, 1.193, .068, .03, .38, .5, 1, 0]
        : [.322, 1.196, .068, .01, .36, 1.45, .01, t < 3.45 ? 1 : 0];
      const throwHand = mix(fist, sign, throwSign);
      key = track(t, [[.29, rest], [.72, prep], [1.06, throwHand], [5.52, throwHand], [6.02, prep], [6.45, rest]]);
    } else {
      const support = [.315, 1.087 - .008 * count, .083, -.21, .63, -1.5, .06, 0];
      key = track(t, [[.21, rest], [.56, prep], [1, support], [5.54, support], [5.97, prep], [6.38, rest]]);
    }
  } else if (id === "five" && right) {
    const raise = [.254, h - .118, .239, .51, .2, .55, .17, 0];
    const ready = [.164, h + .094, .292, 1.33, .13, .78, .046, 0];
    const wind = [.092, h + .112, .324, 1.78, .05, .66, .025, 0];
    const flat = [gap - .019, 1.53, .012, 1.45, 0, PI / 2, .005, 0];
    const spring = [.276, h + .116, .172, 1.69, .06, 1.36, .085, 0];
    const lower = [.236, h - .102, .267, .47, .25, .58, .18, 0];
    key = track(t, [[.19 + role * .2, rest], [.71 + role * .16, raise], [1.16 + role * .14, ready],
      [1.52, wind], [1.875, flat], [1.925, flat], [2.13, spring], [2.48, ready], [2.9, wind],
      [3.225, flat], [3.275, flat], [3.49, spring], [3.83, ready], [4.36, lower], [5.09, rest]]);
  } else if (id === "dap" && right) {
    const open = [.142, h - .222, .524, .13, -.41, .04, .004, 0];
    const sweep = [.345, 1.227, .403, .28, .06, .12, .012, 0];
    // Bring the webs of the thumbs together first. Close only after the hit.
    const inward = .096 + 1.134 * ease(1.16 * Math.sqrt(embrace));
    // Keep 40 mm between palm centres along their rotating common normal.
    const meet = [gap + .020 * sin(inward), 1.249 + .073 * shake - .083 * embrace,
      .020 * cos(inward) - offset, .12 - .43 * embrace, inward, 0, .01, 0];
    const clasp = meet.slice();
    clasp[6] = .42;
    const clear = [.28, 1.197, .188, .12, .3, .12, .1, 0];
    key = track(t, [[.09 + role * .09, rest], [.53, prep], [.99, open], [1.21, sweep],
      [1.45, meet], [1.568, clasp], [5.25, clasp], [5.49, meet], [5.9, clear], [6.59, rest]]);
    // Accelerate into the audible slap, then stop at contact.
    if (t > 1.21 && t < 1.45) key = mix(sweep, meet, ((t - 1.21) / .24) ** 1.46);
  } else if (id === "dap") {
    const out = [.16, h - .196, .535, -.22, -.72, .1, .06, 0];
    // Clear the partner’s upper arm before resting the hand behind the shoulder.
    const around = [.412, 1.555, .487, .18, -.2, .28, .078, 0];
    const back = [gap + .299, 1.51, offset + .238, -.72, .87, .57, .13, 0];
    key = track(t, [[0, rest], [2.07, rest], [2.71, out], [3.15, around], [3.62, back],
      [4.42, back], [4.79, around], [5.23, out], [5.92, prep], [6.43, rest]]);
  } else {
    key = mix(rest, [.145, h - .86 * reach, .278, -1.13, .1, .03, .3, 0], active);
  }
  const [x, y, z, a, b, r, curl, spread] = key;
  const along = [cos(a) * cos(b), sin(a), -side * cos(a) * sin(b)];
  const normal = [sin(a) * cos(b) * sin(r) - sin(b) * cos(r), -cos(a) * sin(r),
    -side * (sin(a) * sin(b) * sin(r) + cos(b) * cos(r))];
  const palm = [x, y, side * z];
  const wrist = palm.map((n, i) => n - palmLength * along[i]);
  const pole = [-.82 + .58 * active, -1, side * (.7 + (id === "showdown" ? .92 : .06) * active)];
  if (id === "dap" && right) {
    const pull = hold(t, 2.0, 3.18, 4.82, 5.82);
    pole.splice(0, 3, ...mix(pole, [1.25, -.45, .6], pull));
  }
  if (id === "dap" && !right) {
    const wrap = hold(t, 2.47, 3.15, 4.79, 5.48);
    pole.splice(0, 3, ...mix(pole, [.05, .75, -1.08], wrap));
  }
  return { palm, wrist, along, normal, pole, curl, spread };
}
