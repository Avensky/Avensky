import {dishwasherPose,dishwasherUnloadPose,dishwasherHand} from "./dishwasher-motion.mjs";
import {rinseCupPose,rinseCupHand,rotateRinseGrip} from "./rinse-cup-motion.mjs";
import {washDishesPose,washDishesHand} from "./wash-dishes-motion.mjs";
import {carryDishesPose,carryDishesHand} from "./carry-dishes-motion.mjs";
import {scrapePose,scrapeHand} from "./scrape-scraps-motion.mjs";
import {clearTablePose,clearTableHand,clearTableTake,stackPlatesTake} from "./clear-table-motion.mjs";
import {packLeftoversPose} from "./pack-leftovers-motion.mjs";
import {thankCookPose,thankCookHand,thankCookTake} from "./thank-cook-motion.mjs";
import {lastPiecePose,lastPieceHand,lastPieceTake} from "./last-piece-motion.mjs";
import {raiseGlassPose,raiseGlassTake} from "./raise-glass-motion.mjs";
import {mealTalkPose,mealTalkHand,mealTalkTake} from "./meal-talk-motion.mjs";
import {napkinPose,napkinHand} from "./napkin-motion.mjs";
import { passDishPose,passDishHand } from "./pass-dish-motion.mjs";
import {bitePose,biteHand} from "./bite-motion.mjs";
import { portionPose,portionHand } from "./portion-motion.mjs";
import { dinnerCallPose,dinnerCallHand } from "./dinner-call-motion.mjs";
import { setPlacesPose,setPlacesHand } from "./set-places-motion.mjs";
import { cookTogetherPose } from "./cook-together-motion.mjs";
import { burntPose, burntHand } from "./burnt-motion.mjs";
import { reheatPose, reheatHand, reheatPoint } from "./reheat-motion.mjs";
import { hotDishPose, hotDishHand } from "./hot-dish-motion.mjs";
import { ovenPose, ovenHand, ovenCheckPose } from "./oven-motion.mjs";
import { platePose } from "./plate-motion.mjs";
import { drainPose, drainHand } from "./drain-motion.mjs";
import { boilPose, boilHand } from "./boil-motion.mjs";
import { flipPose, flipHand, tiltGrip } from "./flip-motion.mjs";
import { sealPose, sealHand } from "./seal-motion.mjs";
import { tastePose, tasteHand } from "./taste-motion.mjs";
import { seasonPose, seasonHand } from "./season-motion.mjs";
import { batterPose, batterHand } from "./batter-motion.mjs";
import { measurePose, measureHand } from "./measure-motion.mjs";
import { sandwichPose, sandwichHand } from "./sandwich-motion.mjs";
import { producePose, produceHand } from "./produce-motion.mjs";
import { fridgeTakes, fridgePose, fridgeHand } from "./fridge-motion.mjs";
import { wipeHand, wipeState } from "./wipe-motion.mjs";
import { refillState, pourState, pourTakes, tableTakes, stirState, stirHand } from "./pour-motion.mjs";
import { basinTakes, basinPose, basinHand, toothbrush } from "./basin-motion.mjs";
import { lateTakes, latePose, lateHand } from "./late-motion.mjs";
import { sofaTakes, sofaPose, sofaHand } from "./sofa-motion.mjs";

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

// These takes can be sampled backwards or entered at a cue. The plant and
// seat are stage anchors. No accumulated root motion or playback state.
// Cup centres and contact ownership are sampled in scene metres. Each hand
// follows the same prop path through contact, including a shared hold.
export const cupTakes = {
  sip: { title: "Morning coffee", solo: true, duration: 7.2,
    cues: [[1.2, "Grip"], [2.13, "Lift"], [3.55, "Sip"], [5.72, "Set down"], [6.9, "Return"]] },
  pass: { title: "Your coffee", duration: 7.8,
    cues: [[1.2, "Grip"], [2.6, "Offer"], [3.52, "Both hands"], [4.23, "Release"], [6.02, "Set down"]] },
  toast: { title: "Cheers", duration: 7.6,
    cues: [[1.42, "Grip"], [2.58, "Raise"], [3.42, "Clink"], [4.32, "Nod"], [6.22, "Set down"]] },
};
export const cupGap = .686;
const saucer = role => [role ? .164 : -.164, .843, role ? -.142 : .142, 0];
const liftArc = (a, b, u, height) => {
  const point = mix(a, b, u);
  point[1] += height * 4 * u * (1 - u);
  return point;
};

export function cupPhase(id, t) {
  if (t < 1.02) return "Reach";
  if (t < 1.5) return "Grip";
  if (id === "pass") return t < 3.27 ? "Offer" : t < 3.76 ? "Shared grip" : t < 5.16 ? "Receive" : t < 6.26 ? "Set down" : "Return";
  if (id === "toast") return t < 3.25 ? "Raise" : t < 3.59 ? "Clink" : t < 4.95 ? "Acknowledge" : t < 6.52 ? "Set down" : "Return";
  return t < 2.92 ? "Lift" : t < 4.13 ? "Sip" : t < 5.97 ? "Set down" : "Return";
}

// Vesper's face is pitched about the neck. Rotate the cup about the
// drinking edge so tilting the base does not send the rim through her lip.
function sipPose(t) {
  const drink = hold(t, 2.78, 3.55, 3.78, 4.31);
  const down = hold(t, .1, .96, 1.67, 2.96) + hold(t, 4.1, 5.35, 5.91, 6.94);
  const bow = .105 + .197 * down + .092 * hold(t, 1.95, 2.94, 4.08, 4.93);
  const pitch = .138 + .42 * down - .176 * drink;
  const tilt = .39 * drink;
  const lipX = .02086 - .04331 * cos(bow) + .46916 * sin(bow) + .128 * cos(pitch) + .0735 * sin(pitch);
  const lipY = .59936 + .04331 * sin(bow) + .46916 * cos(bow) - .128 * sin(pitch) + .0735 * cos(pitch);
  const rim = [cupGap - lipX - .041 * cos(tilt) - .046 * sin(tilt),
    lipY + .041 * sin(tilt) - .046 * cos(tilt), 0, -tilt];
  const u = hold(t, 1.31, 2.98, 4.11, 5.72);
  return { bow, pitch, pos: liftArc(saucer(1), rim, u, .05) };
}

export function coffee(id, time, service = false) {
  const t = Math.max(0, Math.min(time, cupTakes[id].duration));
  const cups = [], grip = [0, 0];
  if (id === "sip") {
    grip[1] = hold(t, .94, 1.22, 5.83, 6.12);
    cups.push({ pos: sipPose(t).pos, role: 1, owner: t < 1.31 || t >= 5.72 ? "table" : "Vesper" });
  } else if (id === "pass") {
    const meet = [.027, 1.022, 0, 0];
    const start = service ? trayCup(0) : saucer(0);
    const pos = t < 3.06 ? liftArc(start, meet, rise(t, 1.31, 3.06), .068)
      : t > 3.99 ? liftArc(meet, saucer(1), rise(t, 3.99, 6.02), .071) : meet;
    grip[0] = hold(t, .94, 1.22, 3.68, 3.93);
    grip[1] = hold(t, 3.08, 3.36, 6.11, 6.39);
    const owner = t < 1.31 || t >= 6.02 ? "table" : t < 3.36 ? "Dorian" : t <= 3.68 ? "both" : "Vesper";
    cups.push({ pos, role: 0, owner });
  } else {
    for (const i of [0, 1]) {
      const delay = .22 * i, s = t - delay, sign = i ? -1 : 1;
      const raised = [-.258 * sign, 1.084 - .042 * i, .11 * sign, 0];
      // Switch the resting mark at the clink while both cups are raised.
      // Vesper sets hers at her own place, even when she picked it up across the tray.
      const home = service && t < 3.42 ? trayCup(i) : saucer(i);
      const pos = liftArc(home, raised, hold(s, 1.31, 2.34, 4.77, 6), .04);
      const tap = hold(t, 2.45 + .16 * i, 3.42, 3.42, 4.34 + .11 * i);
      const hit = mix(pos, [-.005 * sign, 1.069, Math.sqrt(.042 ** 2 - .005 ** 2) * sign, 0], tap);
      grip[i] = hold(s, .94, 1.22, 6.09, 6.38);
      cups.push({ pos: hit, role: i, owner: s < 1.31 || s >= 6 ? "table" : players[i] });
    }
  }
  return { cups, grip };
}

function coffeePose(id, t, role, end, service = false) {
  const { cups, grip } = coffee(id, t, service);
  const toast = id === "toast", pass = id === "pass", sip = id === "sip";
  const state = sip && sipPose(t), s = toast ? t - .22 * role : t;
  const begin = pass && role ? 2.03 : .12;
  const stop = pass ? role ? 6.39 : 3.93 : sip ? 6.12 : 6.38;
  const reach = hold(s, begin, begin + .82, stop, stop + 1);
  const cross = pass ? hold(t, role ? 2.06 : 1.4, 3.08, 3.95, role ? 5.65 : 4.9)
    : toast ? hold(t, 2.36, 3.38, 3.55, 4.53) : 0;
  const lean = hold(s, begin - .1, begin + .74, stop, stop + .84);
  const look = pass ? hold(t, .31 + role, 1.27 + role, role ? 5.98 : 3.87, role ? 6.87 : 4.88)
    : hold(s, .14, .85, 1.54, 2.45) + hold(s, 4.68, 5.83, 6.11, 7.03);
  const nod = !sip ? .127 * hold(t, 4 + .31 * role, 4.35 + .31 * role, 4.4 + .31 * role, 4.83 + .31 * role) : 0;
  const trayReach = service && toast && role ? hold(s, .14, .9, 1.55, 2.31) : 0;
  const meetLean = role ? .308 : pass ? .303 : .193;
  const bow = state ? state.bow : .055 + .195 * lean + .378 * trayReach + meetLean * cross
    - (toast ? .12 * hold(s, 1.45, 2.17, 2.22, 2.99) : 0);
  const pitch = state ? state.pitch : (role ? -.105 : .09) + look * (pass ? .39 - .18 * cross : .47);
  return { id, t, end, role, dining: true, sit: 1, lean: 0, offer: 0, speech: 0, beat: 0, laugh: 0,
    start: cupGap - .435, gap: cupGap, offset: 0, feet: [[0, 0, 0], [0, 0, 0]], bow, pitch, nod,
    active: reach, tap: 0, shake: 0, embrace: 0, count: 0, throwSign: 0,
    cup: cups[toast ? role : 0].pos, grip: grip[role], reach };
}

function gripFrame(p) {
  const yaw = .17 + (p.id === "sip" ? 1.29 * hold(p.t, 1.47, 2.98, 4.11, 5.57)
    : p.id === "toast" ? .17 * hold(p.t, 1.56, 2.45, 4.54, 5.91) : 0);
  return { yaw, dx: -.036 * cos(yaw) + .054 * sin(yaw), dz: .036 * sin(yaw) + .054 * cos(yaw) };
}

export function fingerGrip(digit, segment, amount, role, pass=false) {
  if (digit === 4 && pass && !role) return [[.06,.47,.91],[.06,-.05,.98],[.83,-.12,.6]][segment];
  if (digit === 4) return role ? [[-.14, 1.26, .75], [.04, .13, .99], [.61, -.09, .72]][segment]
    : [[.20, .47, .91], [.24, -.05, .98], [.83, -.12, .6]][segment];
  const base = pass ? (role ? [.49,.635,.515,.045] : [.41,.51,.34,-.085])
    : (role ? [.49,.54,.44,0] : [.55,.64,.55,.14]);
  const angle = base[digit] + segment * (role ? .55 : .66) - (1 - amount) * (.37 + segment * .55);
  return [cos(angle), digit === 3 ? .31 : digit === 2 ? .06 : digit === 0 ? -.095 : -.025, sin(angle)];
}

function cupHand(p, lap) {
  const { role, reach, grip, cup, gap } = p;
  const sign = role ? -1 : 1, [x, y, z, tilt] = cup, a = tilt * sign;
  const { yaw, dx, dz } = gripFrame(p);
  // Oppose the two grips at different heights on the tapered cup.
  // Keep the fingers on the surface as the palms rotate around it.
  const sideAngle = role ? -.43 : -.195, radius = role ? .06785 : .0676;
  const target = p.id==="pass" || p.id==="raiseGlass" || p.pouring ? [gap+x*sign+radius*sin(sideAngle), y+(role?-.0135:.0135),
    z*sign+radius*cos(sideAngle), role?.04:.105, role?.2:.17, role?-.125:-.285, .12+.24*grip, 0]
    : [gap + x * sign + dx * cos(a) - .006 * sin(a), y + dx * sin(a) + .006 * cos(a), z * sign + dz,
      Math.asin(sin(a) * cos(yaw)), Math.atan2(sin(yaw), cos(yaw) * cos(a)), Math.atan2(sin(yaw) * sin(a), cos(a)), .12 + .24 * grip, 0];
  // Slide the receiving grip up the straight cup axis after both hands
  // separate so the wrist stays clear of the table during set-down.
  if (p.id === "pass" && role) target[1] += .024 * rise(p.t, 4.25, 5.65);
  if (p.glassRaise && role) {
    // Vesper's little finger clears the coaster on pickup and release.
    // Refine only the glass grasp; the older sharing grips stay intact.
    target[1]+=.009;
    target[2]+=.0015;
  }
  if (p.pouring) {
    // Rotate the entire fitted grip about the jug axis, including wrist roll.
    const ox=radius*sin(sideAngle), oy=role?-.0135:.0135;
    target[0]=gap+x*sign+ox*cos(a)-oy*sin(a);
    target[1]=y+ox*sin(a)+oy*cos(a);
    const [, , ,pitch,yaw,roll]=target;
    const fx=cos(pitch)*cos(yaw),fy=sin(pitch),fz=-cos(pitch)*sin(yaw);
    const nx=sin(pitch)*cos(yaw)*sin(roll)-sin(yaw)*cos(roll),ny=-cos(pitch)*sin(roll);
    target[3]=Math.asin(fx*sin(a)+fy*cos(a));
    target[4]=Math.atan2(-fz,fx*cos(a)-fy*sin(a));
    target[5]=Math.asin(-(nx*sin(a)+ny*cos(a))/cos(target[3]));
  }
  // Get above the table before extending. Retract outside the ribcage.
  const bend = [.305, role ? .94 : .972, .286, .03, .23, .46, .14, 0];
  const hand = mix(lap, target, reach), arc = 4 * reach * (1 - reach);
  for (let k = 0; k < 3; k++) hand[k] += (bend[k] - (lap[k] + target[k]) * .5) * arc;
  hand[2] += .011 * (1 - grip) * reach;
  hand[0] -= .015 * (1 - grip) * reach;
  return hand;
}

export function expression(p) {
  if (p.id==="dinnerCall" || p.thankCook || p.lastPiece || p.glassRaise || p.mealTalk || p.passDish || p.napkin || p.bite || p.portion || p.setting || p.dishwasher || p.rinseCup || p.washDishes || p.carryDishes || p.scrape || p.burnt || p.reheat || p.ovenCheck || p.oven || p.drain || p.boil || p.plate || p.flip || p.seal || p.taste || p.season || p.batter || p.measure || p.sandwich || p.produce || p.fridge || p.basin || p.sofa || p.bed || p.id === "supper" || p.pouring || p.stir || p.wipe || p.invitation) return p.face;
  const { t, role } = p;
  const blink = (at) => hold(t, at - .082, at, at + .025, at + .157);
  const sip = p.id === "sip", react = p.id === "pass" || p.id === "toast";
  const enjoy = sip ? hold(t, 3.92, 4.85, 5.16, 6.58) : react ? hold(t, 3.13 + role * .26, 4.1 + role * .24, 4.87, 6.42) : 0;
  const urge = p.offer || p.speech || (react ? hold(t, 1.66 + role * .37, 2.34 + role * .31, 2.94, 3.65) : 0);
  const smile = p.cup ? .08 + .59 * enjoy : .13 + .35 * p.active + .15 * (p.tap + p.embrace) + .25 * (p.laugh || 0);
  const brow = .49 * urge + .18 * enjoy + .19 * (p.laugh || 0);
  const lids = Math.max(blink(.8 + .17 * role), blink(4.78 - .21 * role), sip ? .85 * hold(t, 3.16, 3.38, 3.72, 4.17) : 0);
  return { smile, brow, blink: lids };
}

// One order owns one tray. Decisions are available only while the batch
// is resting on the counter or the table. Replaying samples the same order.
// Stage every order on Dorian's half. The opposite side stays empty
// until Vesper sets down the single cup she receives.
export const servingSlots = [[-.164,.142],[-.046,-.062],[-.177,-.104],[-.17,.018]];
export const trayRestY = .797;
function trayCup(i) {
  const [x,z] = servingSlots[i];
  return [x, trayRestY + .046, z, 0];
}
export const stationZ = -1.16;
const counter = .936, readyAt = 3.6, seatedAt = 12.1;
const answerAt = 14.2, transferAt = 16.6;
const isInvitation = action => ["offer","accept","decline"].includes(action);
export function serviceTake(count = 2, action = "brew", drink = "coffee") {
  if (drink !== "coffee" && drink !== "water") throw RangeError("Unknown drink");
  const water = drink === "water";
  if (!Number.isInteger(count) || count < 1 || count > servingSlots.length) throw RangeError("Tray capacity");
  if ((!isInvitation(action) && !["brew","table","pass","toast"].includes(action)) || (action === "toast" && count < 2))
    throw RangeError("Invalid coffee choice");
  const transfer = action === "accept" ? "pass" : action === "pass" || action === "toast" ? action : null;
  const start = action === "accept" ? transferAt : seatedAt;
  const duration = action === "brew" ? readyAt : action === "offer" ? answerAt
    : action === "decline" ? transferAt : start + (transfer ? cupTakes[transfer].duration : 0);
  const cues = water ? [[.93,"Hold"], [1.74,"Fill"], [2.46,"Release"], [readyAt,"Ready"]]
    : [[.93,"Start"], [2.06,"Pour"], [readyAt,"Ready"]];
  if (duration > readyAt) cues.push([4.79,"Grip"], [6.93,"Carry"], [10.1,"Tray down"], [seatedAt,"Seated"]);
  if (isInvitation(action)) {
    cues.push([13.41,"Invite"],[answerAt,"Wait for Vesper"]);
    if (action !== "offer") cues.push([15.08,action==="accept"?"Yes":"No thanks"],[transferAt,"Hands clear"]);
  }
  if (transfer) for (const [t, label] of cupTakes[transfer].cues) cues.push([start + t, label]);
  return { title: water ? "Fill water glasses" : "Brew & serve", drink, count, action, duration, cues, transfer, start,
    returnFrom: (transfer || action==="decline") ? seatedAt : null };
}

export function serviceChoices(take, t, {available=true,occupied=false}={}) {
  // Scrubbing a resolved order must never reopen the original decision.
  if (t !== take.duration) return [];
  if (take.action === "offer") return available && !occupied ? ["accept","decline"] : ["decline"];
  if (!available || (take.action !== "brew" && take.action !== "table")) return [];
  const actions = take.action === "brew" ? ["table"] : [];
  if (!occupied) {
    actions.push("pass");
    if (take.count > 1) actions.push("toast");
  }
  return actions;
}

export function chooseService(take, t, action, state) {
  // Keep direct pass playback for authored clips. The interactive pass
  // button requests an offer first and waits for the guest's decision.
  if (!serviceChoices(take, t, state).includes(action==="offer" ? "pass" : action))
    throw RangeError("Coffee is not ready");
  return serviceTake(take.count, action, take.drink);
}

function carryFeet(t) {
  return [0,1].map(i => {
    let z = stationZ, lift = 0, dx = -.13;
    for (let k = 0; k < 4; k++) {
      const a = 5.44 + .82 * k + .41 * i;
      const f = rise(t, a, a + .41);
      z += .29 * f;
      lift += .041 * sin(PI * f);
      // Leave space for the round edge while stepping between chair and table.
      if (k === 0) dx -= .19 * f;
      if (k === 3) dx += .224 * f;
    }
    return [dx, lift, z];
  });
}

export function coffeeService(take, time) {
  const { count, action, drink } = take;
  const water = drink === "water";
  const t = Math.min(take.duration, Math.max(0, time)), after = t - take.start;
  const live = after >= 0 && !!take.transfer, feet = carryFeet(t);
  const offset = (feet[0][2] + feet[1][2]) * .5;
  const up = rise(t, 4.9, 5.64), down = rise(t, 8.84, 10.08);
  const travel = hold(t, 5.55, 5.94, 8.33, 8.84);
  // Carry close to the body while clearing the table, then reach over the centre.
  const tuck = hold(t, 5.36, 6.26, 8.76, 10.1);
  const level = counter + .174 * up - (counter + .174 - trayRestY) * down;
  const tray = [.009 * up * (1-down) - .103 * tuck, level + .004 * travel * sin(15 * t),
    stationZ * (1 - rise(t, 5.31, 8.91))];
  const spout = 1.105, slide = .352 * rise(t, 2.87, 3.55);
  const cups = servingSlots.slice(0, count).map(([x,z], role) => {
    // Water flows from all selected outlets during the held press.
    const start = water ? .98 : 1.02 + role * .15;
    const fill = rise(t, start, water ? 2.42 : start + 1.33);
    return { role, pos: [x+tray[0], tray[1]+.046, z+tray[2], 0], fill, pouring: fill > 0 && fill < 1 };
  });
  if (live) for (const c of coffee(take.transfer, after, true).cups) cups[c.role].pos = c.pos;
  const phase = live ? cupPhase(take.transfer, after)
    : isInvitation(action) && t >= seatedAt ? t < answerAt ? "Offer coffee" : t === answerAt ? "Vesper’s choice"
      : action === "accept" ? "Yes, please" : "No, thanks"
    : water && t <= readyAt ? t < .98 ? "Press for water" : t < 2.42 ? "Filling" : t < 3.24 ? "Release" : "Water ready"
    : t < .98 ? "Start brewer" : t < 2.81 ? "Brewing"
    : t <= readyAt ? "Coffee ready" : t < 4.9 ? "Grip handles" : t < 5.65 ? "Lift"
    : t < 8.84 ? "Carry" : t < 10.1 ? "Set down" : t < 10.7 ? "Release" : t < seatedAt ? "Sit" : "At the table";
  return { t, drink, live, after, phase, tray, feet, offset, cups, spout, slide, tuck };
}

function servicePose(take, time, role) {
  const { t, live, after, tray, feet, offset, tuck } = coffeeService(take, time);
  if (live) {
    const seated = coffeePose(take.transfer, after, role, cupTakes[take.transfer].duration, true);
    if (!role) seated.feet = feet;
    return seated;
  }
  const p = coffeePose("pass", 0, role, take.duration);
  p.id = "service";
  p.t = t;
  if (t >= seatedAt && isInvitation(take.action)) {
    const decline = take.action === "decline";
    const invite = hold(t,12.31,13.48,14.56,16.24);
    const reply = hold(t,answerAt,14.89,15.36,16.35);
    const glance = hold(t,12.33+.43*role,12.86+.43*role,13.02+.43*role,13.61+.43*role);
    if (!role) p.feet = feet;
    p.invitation = true;
    p.gesture = role ? (decline ? reply : 0) : invite;
    p.pitch += .29*glance;
    p.turn = role && decline ? .21*reply*sin((t-answerAt)*6.4) : 0;
    p.nod = role ? (decline ? 0 : .19*hold(t,14.32,14.82,14.92,15.39))
      : .115*hold(t,15.13,15.52,15.59,16.03);
    p.face = {blink:hold(t,12.47+role,12.56+role,12.59+role,12.74+role),
      smile:.08+.24*invite+(decline?.08:.31)*reply,brow:(role?.15:.39)*invite};
    return p;
  }
  if (role) {
    p.pitch += .46 * hold(t, 7.42, 9.81, 10.51, seatedAt);
    p.turn = -.5 * (1 - rise(t, 5.36, 8.72));
    p.nod = .116 * hold(t, 10.61, 11.02, 11.12, 11.6);
    return p;
  }
  const water = take.drink === "water";
  const touch = water ? hold(t, .12, .88, 2.46, 3.24) : hold(t, .12, .88, 1.03, 1.86);
  const watch = water ? hold(t, .98, 1.46, 2.48, 3.28) : 0;
  const grip = hold(t, 4.49, 4.86, 10.17, 10.51);
  const reach = hold(t, 3.6, 4.52, 10.45, 11.32);
  const pick = hold(t, 3.65, 4.65, 4.92, 5.65);
  const set = hold(t, 8.78, 10.03, 10.55, 11.94);
  const sit = rise(t, 10.64, 12.04);
  const gap = .381 + .036 * (1 - rise(t, 2.75, 3.42)) + .226 * tuck
    + .203 * hold(t, 8.62, 9.9, 10.55, 11.94) + .305 * sit;
  return { ...p, cup: null, tray, touch, grip, reach, gap, offset, feet, sit: .15 * pick + .54 * set + sit,
    bow: .055 + .11 * touch + .38 * pick + .09 * reach + .44 * set,
    pitch: .09 + .25 * touch + .17 * watch + .36 * reach + .12 * pick + .13 * set, active: reach };
}

function servingHand(p, right, rest) {
  const { t, tray, gap, offset, touch, reach, grip } = p;
  const ready = [.099, 1.047, .345, -.39, .15, .4, .12, 0];
  const lap = [.245, .731, .15, -.06, .22, 1.49, .05, 0];
  const free = mix([rest[0] - .065, ...rest.slice(1)], ready, hold(t, 3.44, 4.03, 10.98, 11.68));
  let hand = mix(free, lap, rise(t, 11.14, 11.96));
  if (right && touch) {
    const press = [.3962, 1.217, .309, .104, .01, .18, .5, 0];
    hand = mix(hand, press, touch);
    hand[0] -= .099 * 4 * touch * (1-touch);
    hand[1] += .137 * 4 * touch * (1-touch);
  }
  const z = .263 + (tray[2] - offset) * (right ? 1 : -1);
  const take = [gap + tray[0] - .036, tray[1] + .119, z, -.126, .02, 1.42, .09 + .62 * grip, 0];
  hand = mix(hand, take, reach);
  hand[0] -= .032 * (1-reach) * hold(t, 3.44, 3.86, 4.5, 4.72);
  const arc = 4 * reach * (1-reach);
  hand[2] += .094 * arc;
  hand[1] += .07 * arc + .061 * hold(t, 4.21, 4.38, 4.38, 4.6)
    + .063 * hold(t, 10.26, 10.56, 10.64, 10.9);
  return hand;
}

export function handleThumb(segment, grip, id) {
  // Oppose the fingers around the narrow shaft instead of a tray handle.
  if (id==="scrapeScraps" || id==="taste" || id==="brush" || id==="stir") return segment ? [.82,-.41,.42] : [.69,-.29,.72];
  return [[.22 + .068 * grip,-.16,.94], [.08 + .63 * grip,-.1,.94], [.27 + .61 * grip,.03,.72]][segment];
}

export const diningTakes = {
  chair: { title: "Take a seat", duration: 8.8, solo: true,
    cues: [[1.98, "Plant"], [2.81, "Lower"], [4.1, "Settle"], [5.69, "Stand"], [7.68, "Step out"]] },
  join: { title: "Join me", duration: 7.1,
    cues: [[1.15, "Invite"], [3.15, "Sit"], [4.85, "Nod"], [6.68, "Settle"]] },
  talk: { title: "Table talk", duration: 7.8,
    cues: [[1.34, "Ask"], [3.6, "Reply"], [5.42, "Laugh"], [7.45, "Return"]] },
};
export const seatDistance = .94;
// Allow for different trouser and pelvis depth at the same .455 m
// cushion height. Keep the shoes and the furniture fixed.
export const seatHip = [.57, .546];

export function diningPhase(id, t) {
  if (id === "talk") return t < 2.58 ? "Ask" : t < 4.96 ? "Reply" : t < 6.4 ? "Laugh" : "Settle";
  if (id === "join") return t < 1.94 ? "Invite" : t < 2.7 ? "Step in" : t < 4.1 ? "Sit" : t < 5.56 ? "Nod" : "Settle";
  return t < 1.92 ? "Step in" : t < 2.34 ? "Plant" : t < 3.56 ? "Sit" : t < 5.01 ? "Settle" : t < 6.61 ? "Stand" : "Step out";
}

function diningPose(id, t, role, end) {
  const solo = id === "chair", invite = id === "join", talk = id === "talk";
  const guest = solo || (invite && role === 1);
  const local = invite ? Math.min(t - .62, 4.1) : t;
  const sit = guest ? hold(local, 2.29, 3.46, 5.42, 6.48) : 1;
  const start = seatDistance - .445;
  // Enter sideways from the open aisle. The trailing foot gathers on
  // each step. On exit the other leg leads, with both feet down at the seat.
  const feet = [0, 1].map(i => {
    if (!guest) return [0, 0, 0];
    const s = i * .46;
    const a = hold(local, .10 + s, .56 + s, 7.94 - s, 8.40 - s);
    const b = hold(local, 1.02 + s, 1.48 + s, 7.02 - s, 7.48 - s);
    return [.032 * (1 - a), .044 * (sin(PI * a) + sin(PI * b)), -.56 + .28 * (a + b)];
  });
  const [stride, , offset] = mix(feet[0], feet[1], .5);
  const lean = guest ? hold(local, 1.89, 2.69, 2.85, 3.76) + hold(local, 4.98, 5.51, 5.73, 6.62) : 0;
  const gate = (...times) => hold(t, ...times);
  const offer = invite && !role ? gate(.22, 1.18, 1.48, 2.59) : 0;
  const speech = !talk ? 0 : !role ? gate(.27, 1.23, 1.48, 2.71) : gate(2.49, 3.39, 3.91, 5.02);
  const laugh = talk ? gate(4.87 + role * .26, 5.34 + role * .26, 5.85, 6.53) : 0;
  const beat = talk ? gate(1.35, 1.72, 1.84, 2.2) + gate(3.54, 3.92, 4.09, 4.42) : 0;
  const nod = .156 * (talk ? role ? gate(1.64, 1.98, 2.01, 2.39) : gate(3.5, 3.89, 3.92, 4.29)
    : invite ? role ? gate(4.46, 4.82, 4.89, 5.37) : gate(5.08, 5.43, 5.5, 6.06) : 0);
  const breath = .014 * sin(2.29 * t + role) * sit * gate(0, .6, end - .75, end);
  const bow = .046 * sit + .405 * lean + .10 * offer + .089 * speech + breath
    + laugh * (-.095 + .043 * sin(13 * t + role));
  const gaze = solo ? .156 + lean * .22 : invite && !role ? -.055 - .27 * (1 - rise(t, 2.93, 4.12))
    : invite ? -.055 + (1 - sit) * .36 : -.055 + .044 * speech - .118 * laugh;
  return { id, t, role, end, dining: true, sit, lean, offer, speech, beat, laugh, start, feet, offset,
    gap: start - stride + .435 * sit, bow, gaze, nod, active: Math.max(offer, speech, laugh),
    count: 0, throwSign: 0, embrace: 0, tap: 0, shake: 0 };
}

function diningHand(p, right, rest) {
  const { t, role, sit, lean, offer, speech, beat, laugh } = p;
  const lap = [.245, role ? .665 : .731, .15, -.06, .22, 1.49, .05, 0];
  if (p.thankCook) return thankCookHand(p,right,lap,track);
  if (p.lastPiece && !p.portion) return lastPieceHand(p,right,lap,track);
  if (p.mealTalk) return mealTalkHand(p,right,lap,track,mix);
  if (p.passDish) return passDishHand(p,right,lap,track,mix);
  if (p.napkin) return napkinHand(p,right,lap,track,mix);
  if (p.bite) return biteHand(p,right,lap,track,mix);
  if (p.portion) return right ? portionHand(p,lap,track) : mix(lap,[.248,lap[1],.29,-.06,.18,1.49,.05,0],hold(t,.02,.42,5.77,6.64));
  if (p.wipe && right) return wipeHand(p,lap,track);
  if (p.stir && right) return stirHand(p,lap,track);
  if (p.invitation && right) {
    // Clear the edge of the table before reaching over it, then retrace
    // the arc. Neither hand takes ownership while the guest decides.
    const clear=[.208,role?.862:.91,.26,.18,.21,.57,.14,0];
    const gesture=role ? [.271,1.01,.184,1.12,.13,1.32,.07,0]
      : [.381,1.005,.177,.14,.26,-1.17,.1,0];
    return track(p.gesture,[[0,lap],[.46,clear],[1,gesture]]);
  }
  if (p.cup) {
    if (right) return cupHand(p, lap);
    // The supporting palm follows the forearm while the other arm reaches.
    return mix(lap,[.25,lap[1],.18,-.415,.38,1.46,.056,0],rise(p.bow,.205,.48));
  }
  const swing = (p.feet[0][1] - p.feet[1][1]) * (right ? 1 : -1);
  const free = rest.slice();
  free[0] += .72 * swing;
  // Approach from outside each thigh. Raise the palm before drawing
  // it inward, and return by the same clear arc as the hips rise.
  const brace = [.21 + .057 * sit, rest[1] + .073 + .081 * sit, .29, -.62 + .42 * sit, .23, .83, .12, 0];
  let hand = mix(free, brace, Math.max(lean, sit));
  hand = mix(hand, lap, rise(sit, .54, 1) * (1 - .25 * lean));
  if (offer && right) {
    hand = mix(hand, [.405, .977, .19, .19, .24, -1.24, .09, 0], offer);
  }
  if (speech && right === !role) {
    const a = sin(4.8 * t);
    hand = mix(hand, [.374 + .038 * a, .97 + .043 * a - .04 * beat, .123 + .048 * a,
      .31 + .12 * a, .39, -.99 + .31 * a, .13 + .08 * beat, 0], speech);
  } else if (speech && role) {
    hand = mix(hand, [.302, .865, .227, .212, .44, -.7, .2, 0], speech * .85);
  }
  if (laugh && role && right) hand = mix(hand, [.21, 1.04, .119, .62, .80, .14, .33, 0], laugh);
  if (laugh && !role && !right) hand = mix(hand, [.298, .813, .21, .06, .4, .76, .15, 0], laugh);
  return hand;
}

export function partnerPose(id, time, role, withVesper = false, take = takes[id] ?? diningTakes[id] ?? cupTakes[id] ?? tableTakes[id]) {
  if (id==="thankCook") return thankCookPose(coffeePose("pass",0,role,(take??thankCookTake()).duration),time,take??thankCookTake());
  if (id==="lastPiece") return lastPiecePose(coffeePose("pass",0,role,(take??lastPieceTake()).duration),time,take??lastPieceTake());
  if (id==="raiseGlass") return raiseGlassPose(coffeePose("pass",0,role,(take??raiseGlassTake()).duration),time,take??raiseGlassTake());
  if (id==="mealTalk") return mealTalkPose(coffeePose("pass",0,role,(take??mealTalkTake()).duration),time,take??mealTalkTake());
  if (id==="dishPass") return passDishPose(coffeePose("pass",0,role,take.duration),time,take);
  if (id==="napkin") return napkinPose(coffeePose("pass",0,role,take.duration),time,take);
  if (id==="bite") return bitePose(coffeePose("pass",0,role,take.duration),time,take);
  if (id==="packLeftovers") return packLeftoversPose(coffeePose("pass",0,role,take.duration),time,take);
  if (id==="portion") return portionPose(coffeePose("pass",0,role,take.duration),time,take);
  if (id==="dinnerCall") return dinnerCallPose(time,role,take);
  if (id==="loadDishwasher") return dishwasherPose(time,role);
  if (id==="unloadDishwasher") return dishwasherUnloadPose(time,role);
  if (id==="rinseCup") return rinseCupPose(time,role);
  if (id==="washDishes") return washDishesPose(time,role);
  if (id==="carryDishes") return carryDishesPose(time,role,take);
  if (id==="scrapeScraps") return scrapePose(time,role);
  if (id==="clearTable"||id==="stackPlates") return clearTablePose(time,role,take??(id==="stackPlates"?stackPlatesTake():clearTableTake()));
  if (id==="setPlaces") return setPlacesPose(time,role,take);
  if (id==="cookTogether") return cookTogetherPose(time,role,take);
  if (id==="drain") return drainPose(time,role);
  if (id==="boil") return boilPose(time,role);
  if (id==="burnt") return burntPose(time,role);
  if (id==="reheat") return reheatPose(time,role);
  if (id==="hotDish") return hotDishPose(time,role);
  if (id==="ovenCheck") return ovenCheckPose(time,role);
  if (id==="oven") return ovenPose(time,role);
  if (id==="plate") return platePose(time,role);
  if (id==="flip") return flipPose(time,role);
  if (id==="seal") return sealPose(time,role);
  if (id==="taste") return tastePose(time,role);
  if (id==="season") return seasonPose(time,role);
  if (id==="batter") return batterPose(time,role);
  if (id==="measure") return measurePose(time,role);
  if (id==="sandwich") return sandwichPose(time,role);
  if (id==="produce") return producePose(time,role);
  if (Object.hasOwn(fridgeTakes,id)) return fridgePose(id,time,role);
  if (id==="wipe") {
    const q=wipeState(time), active=rise(q.elapsed,.04,1.19);
    const lean=(.193-q.x)/.144;
    return {...coffeePose("pass",0,role,take.duration),id,t:q.t,wipe:q,active,
      bow:.055+.32*active+.19*lean,pitch:(role?-.105:.09)+.52*active-.16*lean,
      turn:.12*active*(.14+q.z)/.08,
      face:{smile:.07+.18*hold(q.t,4.22,4.94,5.43,6.55),brow:.26*hold(q.t,0,.34,.51,1.07),
        blink:hold(q.t,.52,.61,.64,.77)+hold(q.t,4.6,4.69,4.73,4.87)}};
  }
  if (id==="stir") {
    const q=stirState(time), active=rise(q.elapsed,.04,.91);
    return {...coffeePose("pass",0,role,take.duration),id,t:q.t,stir:q,grip:q.grip,active,
      bow:.055+.235*active,pitch:(role?-.105:.09)+.46*active,
      nod:.07*hold(q.t,4.75,5.13,5.2,5.58),
      face:{smile:.11+.17*q.progress*active,brow:.09*q.lift,
        blink:hold(q.t,1.3,1.39,1.41,1.56)+hold(q.t,4.71,4.8,4.83,4.96)}};
  }
  const refill=id==="refill" ? refillState(take,time) : null;
  if (refill && (role || !refill.pouring)) {
    const p=coffeePose("pass",0,role,take.duration), t=refill.elapsed;
    const invite=hold(t,.01,1.18,2.26,3.94), answer=hold(t,1.9,2.59,3.06,4.05);
    const decline=take.reply==="decline";
    const watch=role && refill.pouring ? hold(refill.t,.3,1.65,5.09,6.2) : 0;
    const glance=hold(t,.03+.43*role,.56+.43*role,.72+.43*role,1.31+.43*role);
    return {...p,id,t,invitation:true,gesture:role ? (decline?answer:0) : invite,
      pitch:p.pitch+.32*glance+.43*watch,
      turn:role && decline ? .21*answer*sin((t-1.9)*6.4) : 0,
      nod:role ? (decline?0:.19*hold(t,2.02,2.52,2.62,3.09)+.104*hold(t,10.6,11,11.12,11.65))
        : .115*hold(t,2.83,3.22,3.29,3.73),
      face:{blink:hold(t,.17+role,.26+role,.29+role,.44+role)+hold(t,9.5,9.6,9.63,9.8),
        smile:.11+.21*invite+(decline?.08:.31)*answer+.19*watch,brow:(role?.15:.39)*invite}};
  }
  if (pourTakes[id] || refill) {
    const q=refill ?? pourState(id,time), sign=role?1:-1;
    const end=refill ? pourTakes.tea.duration : take.duration;
    const [x,y,z,angle]=q.jug;
    const p=coffeePose("pass",0,role,take.duration);
    const watch=hold(q.t,.13,.86,end-1.27,end-.14);
    return {...p,id,t:q.t,pouring:true,cup:[sign*x,y,sign*z,sign*angle],
      reach:q.reach,active:q.reach,tip:q.tip,grip:q.grip,bow:.055+.22*q.lean+(refill?.215:.054)*q.lift,
      pitch:(role?-.105:.09)+.43*watch-.13*q.lift,
      face:{smile:.11+.14*q.progress*watch,brow:.16*q.tip,
        blink:hold(q.t,1.42,1.52,1.55,1.7)+hold(q.t,end-1.4,end-1.31,end-1.28,end-1.12)}};
  }
  if (Object.hasOwn(basinTakes,id)) return basinPose(id,time,role);
  if (Object.hasOwn(lateTakes, id)) return latePose(id,time,role,take);
  if (Object.hasOwn(sofaTakes, id)) return sofaPose(id, time, role);
  if (id === "service") return servicePose(take ?? serviceTake(), time, role);
  const end = take.duration;
  const t = Math.max(0, Math.min(time, end));
  if (cupTakes[id]) return coffeePose(id, t, role, end);
  if (diningTakes[id]) return diningPose(id, t, role, end);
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
// Outside the grip interval the prop stays in its stand regardless of arm length.
export function brushProp(t,role) {
  const {held,center,shaft,bristles,tip}=toothbrush(basinPose("brush",t,role),[],track);
  return {held,center,shaft,bristles,tip};
}

// The pool rides the joined hands. Sample the same track as the IK targets.
// Its centre shifts toward the lips as the palms tip up.
export function rinseWater(p) {
  const {role,t,pool,leading=0,trailing=0}=p;
  const tip=rise(t,2.61,3.29);
  const [x,y]=pool ? basinHand(p,true,[],track) : [0,0];
  return {
    pool, center:[x+.017-.048*tip,y+.032,0],
    leading,trailing,lip:role?[.334,1.343,0]:[.343,1.447,0],
  };
}

export function handTarget(p, right, shoulderHeight, reach, palmLength) {
  const { id, t, end, move, role, gap, offset, embrace, active, shake, count, throwSign } = p;
  const side = right ? 1 : -1, h = shoulderHeight;
  const rest = [.107, h - .852 * reach - palmLength, .277, -1.29, .08, .1, .21, 0];
  const prep = [.281, h - .282, .194, -.25, .36, .06, .24, 0];
  let key;
  if (id==="brush") key = right ? toothbrush(p,rest,track).hand : rest;
  else if (p.ovenCheck) key=mix(rest,[.209,rest[1]-.035,.30,-1.16,.04,.09,.19,0],active);
  else if (id==="dinnerCall") key=dinnerCallHand(p,right,rest,track,h);
  else if (p.dishwasher) key=dishwasherHand(p,right,rest,track);
  else if (id==="rinseCup") key=rinseCupHand(p,right,rest,track);
  else if (id==="washDishes") key=washDishesHand(p,right,rest,track);
  else if (id==="carryDishes") key=carryDishesHand(p,right,rest,track);
  else if (id==="scrapeScraps") key=scrapeHand(p,right,rest,track);
  else if (id==="clearTable"||id==="stackPlates") key=clearTableHand(p,right,rest,track);
  else if (id==="setPlaces") key=setPlacesHand(p,right,rest,track);
  else if (id==="burnt") key=burntHand(p,right,rest,track,h);
  else if (id==="reheat") key=reheatHand(p,right,rest,track);
  else if (id==="hotDish") key=hotDishHand(p,right,rest,track);
  else if (p.oven) key=ovenHand(p,right,rest,track);
  else if (p.drain) key=drainHand(p,right,rest,track);
  else if (p.boil) key=boilHand(p,right,rest,track);
  else if (p.plate || p.flip) key=flipHand(p,right,rest,track);
  else if (p.seal) key=sealHand(p,right,rest,track);
  else if (p.taste) key=tasteHand(p,right,rest,track);
  else if (p.season) key=seasonHand(p,right,rest,track);
  else if (p.batter) key=batterHand(p,right,rest,track);
  else if (p.measure) key=measureHand(p,right,rest,track);
  else if (p.sandwich) key=sandwichHand(p,right,rest,track);
  else if (p.produce) key=produceHand(p,right,rest,track);
  else if (p.fridge) key = fridgeHand(p,right,rest,track);
  else if (p.basin) key = basinHand(p,right,rest,track);
  else if (p.bed || id === "supper") key = lateHand(p,right,rest,p.bed ? null : diningHand(p,right,rest));
  else if (p.sofa) key = sofaHand(p, right);
  else if (p.tray) key = servingHand(p, right, rest);
  else if (p.dining) key = diningHand(p, right, rest);
  else if (id === "showdown") {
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
  const pan=p.drain?.gripFrame ?? p.plate?.pan ?? p.flip?.pan;
  if (pan?.tilt) tiltGrip(pan,palm,along,normal);
  if (p.rinseCup && right) rotateRinseGrip(p.rinseCup,palm,along,normal);
  const wrist = palm.map((n, i) => n - palmLength * along[i]);
  const pole = [-.82 + .58 * active, -1, side * (.7 + (id === "showdown" ? .92 : .06) * active)];
  if (p.burnt && !right) pole.splice(0,3,-.82,-1,-.7);
  if (p.reheat && right) {pole[0]-=.2*active;pole[2]-=.13*active;}
  if (((p.dishwasher || p.rinseCup) && right) || p.washDishes || p.carryDishes || p.scrape || p.setting || p.oven || p.drain || (p.boil && right) || p.plate || p.flip || p.seal || p.sandwich || p.measure || p.batter || p.season) {
    pole[0]-=.86*active;
    pole[1]+=.84*active;
    pole[2]-=.4*side*active;
  }
  if (p.dishwasher && right) {
    const k=hold(p.dishwasher.motionTime??t,2.6,3.4,5.5,6.55);
    // Rotate the elbow down and outside the torso while the cup inverts.
    pole[1]-=.5*k;pole[2]+=k;
  }
  if (p.produce && right) {
    pole[0]-=.86*active;
    pole[1]+=.84*active;
    pole[2]-=.4*active;
  }
  if (p.fridge?.food) {
    const reachShelf=hold(p.phase,2.53,3.59,4.59,5.45);
    pole[0]-=(right?1.35:.52)*reachShelf;
    pole[1]+=(right?.32:.21)*reachShelf;
  }
  if (p.fridge?.food && !right) {
    const place=hold(p.phase,5.15,6.81,7.65,8.42);
    pole[0]-=.85*place;
    pole[1]+=.93*place;
    pole[2]+=.39*place;
  }
  if (p.basin) pole[2] -= side * (role ? .18 : .39) * active;
  if (id==="collar") {
    pole.splice(0,3,...mix(pole,[.35,-1,side*(role?.9:1.18)],hold(t,.95,1.96,3.82,4.9)));
  }
  if (id==="makeup" && right) {
    // Carry the elbow forward around the chest before approaching the cheek.
    pole.splice(0,3,...mix(pole,[.62,-1,.86],hold(t,1.42,2.4,3.8,4.86)));
  }
  if (id==="rinse" || id==="facewash") {
    const until=id==="facewash"?5.1:3.8;
    pole.splice(0,3,...mix(pole,[-.32+.48*rise(t,2.61,3.32),-1,side*.65],hold(t,1.84,2.53,until,until+.77)));
  }
  if ((p.napkin||p.bite) && right) pole.splice(0,3,...mix(pole,[.71,-1,.84],(p.napkin||p.bite).mouth));
  if (p.taste && right) {
    pole.splice(0,3,...mix(pole,[.71,-1,.84],p.taste.raise));
  }
  if (id==="brush" && right) {
    pole.splice(0,3,...mix(pole,[.71,-1,.84],p.brushing));
  }
  if (p.dining) pole[2] += side * p.sit * (role ? .84 : .18);
  if (p.pouring && right) pole[1]+=.75*p.tip;
  if (p.sofa && !role && !right) {
    pole.splice(0,3,...mix(pole,p.sofa.book?[-.12,-1,.17]:[-.77,-.53,.52],p.sofa.point));
  }
  if (id === "dap" && right) {
    const pull = hold(t, 2.0, 3.18, 4.82, 5.82);
    pole.splice(0, 3, ...mix(pole, [1.25, -.45, .6], pull));
  }
  if (id === "dap" && !right) {
    const wrap = hold(t, 2.47, 3.15, 4.79, 5.48);
    pole.splice(0, 3, ...mix(pole, p.withVesper && role === 1 ? [.05, .32, -1.15] : [.05, .75, -1.08], wrap));
  }
  const point = p.phone && right === (p.side > 0) ? p.phone.phone.tap : p.sofa && !right ? role ? p.sofa.tap : p.sofa.point : 0;
  const extend = p.burnt && right ? .85*p.burnt.waft : id==="reheat" && right ? reheatPoint(t) : p.wipe && right ? .72*rise(p.wipe.elapsed,.57,1.13) : point || (p.tray && right ? p.touch : id === "five" && right ? hold(t, .67, 1.54, 1.84, 2.59) : 0);
  const kitchen=p.oven ?? p.drain ?? p.plate ?? p.flip ?? p.season ?? p.batter ?? p.measure;
  const wrap = (p.napkin||p.bite||p.portion) && right ? (p.napkin||p.bite||p.portion).grip : p.boil ? (right?p.boil.right.wrap:0) : p.seal ? (right?0:p.seal.left.wrap) : kitchen ? (right?kitchen.right:kitchen.left).wrap : p.sandwich ? p.sandwich.wrap : p.produce && right ? p.produce.wrap : p.fridge?.food && !right ? p.fridge.food.wrap : p.fridge && right ? rise(p.fridge.elapsed,.58,.98) : !p.stir && p.cup && !p.tray && right ? rise(p.reach, .33, .95) : 0;
  const hook = p.scrape && right ? p.grip*(p.role?1:1-p.scrape.working) : (id==="taste" || id==="brush" || id==="stir") && right ? p.grip : p.tray ? rise(p.reach, .24, .81) : 0;
  return { palm, wrist, along, normal, pole, curl, spread, extend, wrap, hook };
}
