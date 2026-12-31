import {rinseCupThumb} from "./rinse-cup-motion.mjs";
import {napkinGrip} from "./napkin-motion.mjs";
import { portionGrip } from "./portion-motion.mjs";
import { prepareProbe, signedTwist } from "./joint-check.mjs";
import { bindOvenMitts } from "./oven-mitts.mjs";
import { Quaternion, Vector3 } from "three";
import { sofaDepth, sofaHeight } from "./sofa-motion.mjs";
import { aimDriverJoint, aimLimb, alignJointNormal, driverArm, driverHand } from "../../src/game/characters/garageEmotes.ts";
import { driverFaceTargets } from "../../src/game/characters/driverFaceRig.ts";
import { handTarget, partnerPose, seatHip, expression, fingerGrip, handleThumb } from "./motion.mjs";

const at = o => o.getWorldPosition(new Vector3());
const facing = o => o.getWorldQuaternion(new Quaternion());
const distance = (a, b) => at(a).distanceTo(at(b));

// The preview owns one identity-space stage per actor. Each seek starts
// from the prepared skeleton, even after pausing or jumping backwards.
export function bindPartner(stage, root, role) {
  const sign = role ? -1 : 1;
  let parallel = false, bed = false, together = false;
  const level = new Quaternion(), origin = new Vector3();
  const swivel = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -sign * Math.PI / 2);
  const sharedTurn = new Quaternion().setFromAxisAngle(new Vector3(0,1,0),role?Math.PI:0);
  const world = ([x,y,z]) => bed ? new Vector3(-z,y,x).applyQuaternion(level) : parallel ? new Vector3(-z,y,x) : together ? new Vector3(x,y,z) : new Vector3(x*sign,y,z*sign);
  const bone = name => {
    const joint = root.getObjectByName(name);
    if (!joint) throw new Error("Missing joint " + name);
    return joint;
  };
  const spine = bone("spine_01"), neck = bone("neck_01");
  const smile = driverFaceTargets(root, "smile"), blink = driverFaceTargets(root, "blink");
  const brow = driverFaceTargets(root, "brow");
  const head = bone("head");
  const rest = new Map();
  function remember(joint) {
    rest.set(joint, joint.quaternion.clone());
  }
  remember(spine);
  remember(neck);
  stage.rotation.y = sign * Math.PI / 2;
  stage.position.set(0, 0, 0);
  stage.updateMatrixWorld(true);

  const sides = ["r", "l"].map(side => {
    const arm = driverArm(root, side), hand = driverHand(root, side);
    if (!arm || !hand || hand.fingers.length !== 15) throw new Error("Missing hand controls on " + side);
    const thigh = bone("thigh_" + side), calf = bone("calf_" + side), foot = bone("foot_" + side);
    const { shoulder, elbow } = arm;
    for (const joint of [shoulder, elbow, hand.hand, thigh, calf, foot]) remember(joint);
    for (const digit of hand.fingers) remember(digit.joint);
    return {
      ...arm, ...hand, thigh, calf, foot, right: side === "r",
      armAxis: at(hand.hand).sub(at(elbow)).normalize().applyQuaternion(facing(elbow).invert()),
      wristAxis: at(hand.middle).sub(at(hand.hand)).normalize().applyQuaternion(facing(hand.hand).invert()),
      ankle: at(foot), sole: facing(foot), leg: distance(thigh, calf) + distance(calf, foot),
      reach: distance(shoulder, elbow) + distance(elbow, arm.hand),
      palmLength: distance(hand.hand, hand.middle) * .51,
    };
  });
  let mitts;
  const hipHeight = at(sides[0].thigh).y;
  function restore() {
    for (const [joint, q] of rest) joint.quaternion.copy(q);
  }
  function turn(joint, angle) {
    const axis = world([0, 0, -1]).applyQuaternion(facing(joint.parent).invert());
    joint.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis, angle));
  }
  function walk(p) {
    let drop = p.dining ? (hipHeight - seatHip[role]) * p.sit : p.squat ?? 0;
    if (parallel) drop += .455 - sofaHeight;
    const goals = sides.map((leg, i) => {
      const [x, y, z] = p.feet[i];
      const anchor = leg.ankle.clone();
      if (parallel) anchor.applyQuaternion(swivel).add(new Vector3(p.seatX,0,sofaDepth));
      if(together)anchor.applyQuaternion(sharedTurn).add(new Vector3(0,0,p.offset));
      const target = anchor.add(world([x - p.start, y, z]));
      const v = at(leg.thigh).sub(target);
      const height = Math.sqrt(Math.max(0, (leg.leg - .001) ** 2 - v.x ** 2 - v.z ** 2));
      drop = Math.max(drop, v.y - height);
      return target;
    });
    stage.position.y = -drop;
    stage.updateMatrixWorld(true);
    sides.forEach((leg, i) => {
      const { thigh, calf, foot } = leg;
      aimLimb(thigh, calf, foot, goals[i], world([1, 0, leg.right ? .16 : -.16]));
      foot.quaternion.copy(facing(foot.parent).invert().multiply(parallel ? swivel.clone().multiply(leg.sole) : together ? sharedTurn.clone().multiply(leg.sole) : leg.sole));
    });
  }
  // Pivot the whole body around the midpoint of the hips. The limb
  // targets stay in the level bed frame while the torso reclines.
  const pelvis = at(sides[0].thigh).lerp(at(sides[1].thigh),.5).applyQuaternion(swivel);
  const axisX = new Vector3(1,0,0), axisY = new Vector3(0,1,0);
  function recline(p) {
    level.setFromAxisAngle(axisY,p.yaw);
    stage.quaternion.copy(level).multiply(new Quaternion().setFromAxisAngle(axisX,p.roll));
    const height = hipHeight + (p.hip - hipHeight)*p.sit;
    origin.set(p.x,0,p.z);
    stage.position.copy(origin).setY(height).sub(pelvis.clone().applyQuaternion(stage.quaternion));
    stage.updateMatrixWorld(true);
    for (const [i,s] of sides.entries()) {
      const { thigh, calf, foot, leg }=s;
      const outward = s.right ? 1 : -1;
      const base=s.ankle.clone().applyQuaternion(swivel);
      const f=p.lift, v=p.stretch;
      const reach=leg-.018;
      const y=base.y+(.755-base.y)*f-.091*v+.028*(i?1:-1)*Math.sin(Math.PI*f);
      const x=base.z+.447*p.sit+.047*f+(reach-.494-base.z)*v;
      const goal=world([x,y,-base.x+.043*outward*f]).add(origin);
      const up=world([1-f,.19+.81*f,.17*outward]);
      aimLimb(thigh,calf,foot,goal,up);
      const rotation=level.clone().multiply(new Quaternion().setFromAxisAngle(axisX,-1.32*f))
        .multiply(swivel).multiply(s.sole);
      foot.quaternion.copy(facing(foot.parent).invert().multiply(rotation));
    }
  }
  function armPose(s, p) {
    const { shoulder, elbow, hand, middle, palm, fingers } = s;
    const key = handTarget(p, s.right, at(shoulder).y, s.reach, s.palmLength);
    const wrist = world(key.wrist);
    // During the transfer both hands follow room-space props as the hips move.
    if(!p.setting && !p.reheat && !p.oven && !p.drain && !p.plate && !p.flip && !p.seal && !p.season && !p.batter && !p.measure && !p.sandwich && !p.fridge?.food && !(p.produce && s.right))wrist.add(bed ? origin : stage.position);
    if(together)wrist.z+=p.offset;
    wrist.y = key.wrist[1];
    const forward = world(key.along), normal = world(key.normal);
    const pole=world(key.pole);
    if (bed) pole.lerp(world([.24,.04,s.right?1:-1]),p.lie);
    aimLimb(shoulder, elbow, hand, wrist.clone(), pole, new Vector3(0, 0, -1));

    // Roll the forearm about its long axis before orienting the palm. This
    // keeps both elbow and wrist centres fixed through pronation.
    const forearm = at(hand).sub(at(elbow)).normalize();
    const palmOnElbow = palm.clone().applyQuaternion(facing(hand)).applyQuaternion(facing(elbow).invert());
    alignJointNormal(elbow, forearm, palmOnElbow, normal.clone());
    const angle = forearm.angleTo(forward), cap = Math.PI / 3;
    if (angle > cap) {
      const turn = new Quaternion().setFromUnitVectors(forearm, forward);
      forward.copy(forearm).applyQuaternion(new Quaternion().slerp(turn, cap / angle));
    }
    aimDriverJoint(hand, middle, forward.clone());
    alignJointNormal(hand, forward, palm, normal.clone());
    // Share large rolls between wrist and forearm. Twisting the elbow
    // about its own shaft leaves the wrist position fixed. Reconstruct
    // the original hand frame to preserve every finger and prop contact.
    const armRoll=signedTwist(rest.get(elbow),elbow.quaternion,s.armAxis);
    const wristRoll=signedTwist(rest.get(hand),hand.quaternion,s.wristAxis);
    const lo=Math.max(-112-armRoll,wristRoll-45);
    const hi=Math.min(112-armRoll,wristRoll+45);
    const delta=lo>hi?(lo+hi)/2:Math.max(lo,Math.min(0,hi));
    if (Number.isFinite(delta) && Math.abs(delta)>.001) {
      const fixed=facing(hand);
      elbow.rotateOnAxis(s.armAxis,delta*Math.PI/180);
      hand.quaternion.copy(facing(hand.parent).invert().multiply(fixed));
    }
    // The imported rest hands are curved even at zero curl. Direct the
    // two moving phalanges of each finger down the plane of the palm.
    const across = (key.extend || key.wrap || key.hook) && forward.clone().cross(normal).normalize();
    for (const [i, { joint, axis, name, segment }] of fingers.entries()) {
      const open = name === "index" || name === "middle";
      const curl = key.curl * (1 - key.spread) + key.spread * (open ? 0 : .97);
      if (open && segment === 0 && key.spread > 0) {
        const local = normal.clone().applyQuaternion(facing(joint).invert());
        joint.rotateOnAxis(local, (name === "index" ? -.235 : .235) * key.spread);
      }
      const amount = name === "thumb" ? .34 : [1.09, 1.29, .83][segment];
      joint.rotateOnAxis(axis, curl * amount);
      const thumb = key.hook && name === "thumb";
      if ((key.wrap || thumb) && segment < 2) {
        const digit = ["index", "middle", "ring", "pinky", "thumb"].indexOf(name);
        const kitchen=p.oven ?? p.drain ?? p.boil ?? p.plate ?? p.flip ?? p.seal ?? p.season ?? p.batter ?? p.measure;
        const portion=kitchen && (s.right?kitchen.right:kitchen.left);
        const jar=!s.right && (p.fridge?.food || p.sandwich || portion);
        const [f, a, n] = (p.rinseCup||p.dishwasher) && s.right && digit===4 && p.role ? rinseCupThumb(segment) : p.napkin ? napkinGrip(digit,segment,p.role) : (p.bite||p.portion) ? portionGrip(digit,segment,p.role,(p.bite||p.portion).kind,!!p.lastPiece) : thumb ? handleThumb(segment, p.grip, p.id)
          : fingerGrip(digit, segment, portion?.grip ?? (jar ? jar.grip : p.grip), p.role, p.id==="pass" || p.id==="raiseGlass" || p.pouring || p.fridge || p.produce || p.sandwich || portion);
        const target = forward.clone().multiplyScalar(f).addScaledVector(across, jar ? -a : a).addScaledVector(normal, n);
        const before = joint.quaternion.clone();
        aimDriverJoint(joint, fingers[i + 1].joint, target);
        joint.quaternion.slerp(before, 1 - (thumb ? key.hook : key.wrap));
      }
      if (key.extend && ((!p.tray && !p.sofa && !p.phone && !p.reheat) || name === "index") && segment < 2) {
        const lateral = { index: .066, middle: .022, ring: -.022, pinky: -.066 };
        const target = name === "thumb"
          ? forward.clone().multiplyScalar(.6).addScaledVector(across, segment ? .5 : .86)
            .addScaledVector(normal, segment ? -.08 : -.62)
          : forward.clone().addScaledVector(across, lateral[name]);
        const before = joint.quaternion.clone();
        aimDriverJoint(joint, fingers[i + 1].joint, target);
        joint.quaternion.slerp(before, 1 - key.extend);
      }
    }
    return {
      error: at(hand).distanceTo(wrist), center: at(hand).lerp(at(middle), .51),
      normal: palm.clone().applyQuaternion(facing(hand)), wrist: at(hand), elbow: at(elbow),
    };
  }
  return {
    probe: prepareProbe({sides,spine,neck,stage}),
    seek(id, time, withVesper = false, take) {
      const p = partnerPose(id, time, role, withVesper, take);
      restore();
      bed = !!p.bed;
      parallel = !!p.sofa;
      together = !!p.together;
      stage.rotation.set(0, parallel ? 0 : (together?1:sign) * Math.PI / 2, 0);
      if (parallel) stage.position.set(p.seatX,0,sofaDepth);
      else stage.position.copy(world([-p.gap, 0, p.offset]));
      stage.updateMatrixWorld(true);
      if (bed) recline(p);
      else if (id === "dap" || p.dining || p.fridge?.food || p.produce || p.sandwich || p.measure || p.setting || p.dishwasher || p.rinseCup || p.washDishes || p.carryDishes || p.scrape || p.batter || p.season || p.taste || p.seal || p.plate || p.flip || p.boil || p.burnt || p.reheat || p.ovenCheck || p.oven || p.drain) walk(p);
      turn(spine, p.bow);
      const eyeLine = id === "dap" && !withVesper ? 0 : (role ? -.125 : .125) * (1 - .54 * p.active);
      turn(neck, (p.pitch ?? eyeLine + p.gaze) + p.nod - p.bow);
      if (p.turn) {
        const up = new Vector3(0, 1, 0).applyQuaternion(facing(neck.parent).invert());
        neck.quaternion.premultiply(new Quaternion().setFromAxisAngle(up, p.turn));
      }
      const face = expression(p);
      for (const { mesh, index } of blink) mesh.morphTargetInfluences[index] = face.blink;
      for (const { mesh, index } of smile) mesh.morphTargetInfluences[index] = face.smile;
      for (const { mesh, index } of brow) mesh.morphTargetInfluences[index] = face.brow;
      const [right, left] = sides.map(s => armPose(s, p));
      stage.updateMatrixWorld(true);
      if(id==="hotDish" && !mitts)mitts=bindOvenMitts(stage,sides);
      mitts?.update(id==="hotDish");
      return { right, left, feet: sides.map(s => at(s.foot)) };
    },
    inspectionPoint(part) {
      if(part==="Spine"||part==="Neck") return at(part==="Neck"?neck:spine);
      const s=sides[part.startsWith("Left")?1:0];
      if(part.endsWith("ankle")) return at(s.foot);
      if(part.endsWith("knee")) return at(s.calf);
      if(part.endsWith("hip")) return at(s.thigh);
      if(part.endsWith("shoulder")) return at(s.shoulder);
      return at(s.hand).lerp(at(s.elbow),part.endsWith("elbow")?.72:.23);
    },
    faceCenter: () => at(head),
    faceChannels: { blink: blink.length, smile: smile.length, brow: brow.length },
    restore,
  };
}
