// Stage in metres. +X faces the partner, +Y is up, +Z is the actor's right.
// Both actors turn with the stage. The camera never contributes to a pose.
// Order is cyclic. Paper beats rock, scissors beat paper, rock beats scissors.
const signs = ["Rock", "Paper", "Scissors"];
const players = ["Dorian", "Vesper"];
const spacing = 2.31;

// Draw without replacement so that rerolls vary even in a tie streak.
// The nine pairs include three ties and three wins per player. The longest
// possible match has six throws. No random calls during rendering or seek.
export function createMatch(random = Math.random) {
  const deck = Array.from({ length: 9 }, (_, i) => i);
  const throws = [];
  const score = [0, 0];
  while (Math.max(...score) < 2) {
    const [pair] = deck.splice(Math.floor(random() * deck.length), 1);
    const a = Math.floor(pair / 3), b = pair % 3;
    const winner = a === b ? -1 : (a + 3 - b) % 3 === 1 ? 0 : 1;
    const round = score[0] + score[1] + 1;
    const offset = spacing * throws.length;
    const reveal = (251 + 231 * throws.length) / 100;
    if (winner >= 0) score[winner]++;
    throws.push({ moves: [a, b], winner, round, score: [...score], offset, reveal });
  }
  return {
    title: "Rock, paper, scissors", throws,
    duration: (660 + 231 * (throws.length - 2)) / 100,
    cues: throws.map((play, i) => [(270 + 231 * i) / 100, "Throw " + (i + 1)]),
  };
}

// Switch to the next throw only after the fingers have curled back in.
function throwIndex(match, time) {
  let i = 0;
  while (i + 1 < match.throws.length && time >= match.throws[i].offset + 3.46) i++;
  return i;
}

export function matchStatus(match, time) {
  const i = throwIndex(match, time);
  const play = match.throws[i], shown = time >= play.reveal;
  const score = shown ? play.score : match.throws[i - 1]?.score ?? [0, 0];
  const complete = shown && i === match.throws.length - 1;
  const names = players.map((name, role) => shown ? name + " · " + signs[play.moves[role]] : name);
  const result = !shown ? (i && match.throws[i - 1].winner < 0 ? "Throw again" : "Count in")
    : play.winner < 0 ? "Tie" : players[play.winner] + " wins";
  const phase = complete ? result + " the match" : "Round " + play.round + " · " + result;
  return { names, score, phase, complete };
}

export const takes = {
  showdown: createMatch(),
  five: { title: "High five", duration: 3.7, cues: [[1.7, "Contact"]] },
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

// Uniform cubic B-spline. Interior controls guide the arc without
// forcing a stop at each pose. Repeated endpoints give a quiet rest.
function arc(t, step, points) {
  const x = Math.max(0, Math.min(points.length - 3, t / step));
  const j = Math.min(points.length - 4, Math.floor(x)), u = x - j;
  const u2 = u * u, u3 = u2 * u;
  const weights = [(1 - u) ** 3, 4 - 6 * u2 + 3 * u3, 1 + 3 * u + 3 * u2 - 3 * u3, u3];
  return points[0].map((_, i) =>
    weights.reduce((total, w, k) => total + w * points[j + k][i], 0) / 6);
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

export function partnerPose(id, time, role, withVesper = false, take = takes[id]) {
  const end = take.duration;
  const t = Math.max(0, Math.min(time, end));
  const gate = (...range) => hold(t, ...range);
  const dap = id === "dap", five = id === "five";
  const feet = dap ? [walk(t, true), walk(t, false)] : [[0, 0, 0], [0, 0, 0]];
  const [stride, , offset] = mix(feet[0], feet[1], .5);
  const start = dap ? .758 : five ? .395 : .459;
  const gap = start - stride;
  const embrace = dap ? gate(2.36, 3.53, 4.47, 5.56) : 0;
  const active = dap ? gate(.12, .9, 5.3, 6.48) : five ? gate(.12, 1.1, 2.32, 3.55) : gate(.16, .99, end - 1.08, end - .2);
  const tap = five ? gate(1.30, 1.7, 1.7, 2.12) : 0;
  const shake = dap ? gate(1.54, 1.82, 1.87, 2.13) - .48 * gate(1.9, 2.12, 2.16, 2.38) : 0;
  let move, throwSign = 0, count = 0;
  if (id === "showdown") {
    const i = throwIndex(take, t);
    const play = take.throws[i], last = i === take.throws.length - 1;
    move = play.moves[role];
    throwSign = hold(t - play.offset, 2.32, 2.51, last ? 3.07 : 3.13, last ? 3.40 : 3.42);
    for (const { offset } of take.throws) {
      for (const beat of [1.37, 1.93, 2.49]) {
        const c = offset + beat;
        count += gate(c - .278, c - .033, c + .033, c + .278);
      }
    }
  }
  const bow = dap ? .055 * active + .116 * embrace : five ? .008 * active + .018 * tap : .09 * active + .024 * count;
  const gaze = dap ? .12 * gate(.5, 1.35, 2.2, 2.85) + .1 * embrace
    : five ? -.065 * active + .05 * tap : .31 * active - .18 * throwSign;
  return { id, t, role, withVesper, start, feet, gap, offset, active, tap, shake, embrace,
    end, move, throwSign, count, bow, gaze, nod: dap ? .106 * gate(4.83, 5.18, 5.21, 5.6) : 0 };
}

// Key = [forward, height, lateral, finger elevation, inward angle,
//        forearm roll, finger closure, scissors spread] in the player's frame.
// Keys in contact use the same location in the shared pair frame.
export function handTarget(p, right, shoulderHeight, reach, palmLength) {
  const { id, t, end, move, role, gap, offset, embrace, active, shake, count, throwSign } = p;
  const side = right ? 1 : -1, h = shoulderHeight;
  const rest = [.107, h - .852 * reach - palmLength, .277, -1.29, .08, .1, .21, 0];
  const prep = [.281, h - .282, .194, -.25, .36, .06, .24, 0];
  let key;
  if (id === "showdown") {
    if (right) {
      const fist = [.30, 1.29 - .114 * count, .076, .54 - .56 * count, .45, .47, .98, 0];
      const sign = move === 0 ? [.31, 1.193, .068, .03, .38, .5, 1, 0]
        : [.322, 1.196, .068, .01, .36, 1.45, .01, move === 2 ? 1 : 0];
      const throwHand = mix(fist, sign, throwSign);
      key = track(t, [[.29, rest], [.72, prep], [1.06, throwHand], [end - 1.08, throwHand], [end - .58, prep], [end - .15, rest]]);
    } else {
      const support = [.315, 1.087 - .008 * count, .083, -.21, .63, -1.5, .06, 0];
      key = track(t, [[.21, rest], [.56, prep], [1, support], [end - 1.06, support], [end - .63, prep], [end - .22, rest]]);
    }
  } else if (id === "five" && right) {
    const lift = [.265, h - .245, .214, -.11, .32, .21, .24, 0];
    const arcUp = [.276, h + .021, .252, .96, .19, .52, .114, 0];
    const open = [.159, h + .124, .302, 1.54, .1, .68, .037, 0];
    const wind = [.08, h + .082, .329, 1.79, .045, .62, .016, 0];
    const recoil = [.245, h + .14, .225, 1.72, .038, 1.2, .086, 0];
    const drop = [.286, h - .074, .251, .58, .23, .47, .136, 0];
    const swing = arc(t - .075 - .13 * role * (1 - rise(t, .68, 1.32)), .29,
      [rest, rest, rest, lift, arcUp, open, wind, wind, recoil, open, drop, prep, rest, rest, rest]);
    // The palms meet once. Keep their planes vertical, then let the
    // hands spring apart while the elbows continue the return arc.
    key = mix(swing, [gap - .020, 1.53, .004, PI / 2, 0, PI / 2, 0, 0], p.tap);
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
    const shorter = p.withVesper && role === 1;
    const out = shorter ? [.16, h - .172, .46, -.18, -.7, .1, .06, 0] : [.16, h - .196, .535, -.22, -.72, .1, .06, 0];
    // Clear the partner’s upper arm before resting the hand behind the shoulder.
    const around = shorter ? [.317, 1.42, .454, .15, -.27, .2, .078, 0] : [.412, 1.555, .487, .18, -.2, .28, .078, 0];
    // Vesper rests her free hand on the outside of his upper arm.
    const back = shorter ? [gap + .046, 1.411, offset + .342, .325, .37, .03, .13, 0]
      : p.withVesper ? [gap + .29, 1.384, offset + .215, -.68, .78, .45, .13, 0]
      : [gap + .299, 1.51, offset + .238, -.72, .87, .57, .13, 0];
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
    pole.splice(0, 3, ...mix(pole, p.withVesper && role === 1 ? [.05, .32, -1.15] : [.05, .75, -1.08], wrap));
  }
  const extend = id === "five" && right ? hold(t, .67, 1.54, 1.84, 2.59) : 0;
  return { palm, wrist, along, normal, pole, curl, spread, extend };
}
