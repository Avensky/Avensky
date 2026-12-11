import type { HubBalance } from "./hubBalance";
import { MathUtils, Quaternion, Vector3, type Object3D } from "three";
import { aimDriverJoint, aimLimb, alignJointNormal, driverArm, driverHand } from "../characters/garageEmotes";
import type { HubMotionActor } from "./hubMotionPresentation";
import type { LedgeTravel } from "./hubLedgeTravel";
import { VAULT_ASCEND_END, VAULT_DURATION, VAULT_MIN_FRONT, VAULT_MAX_FRONT, VAULT_MIN_HEIGHT, VAULT_MAX_HEIGHT } from "./hubVaultMotion";

function measureSide(root: Object3D, side: "l" | "r") {
  const arm = driverArm(root, side), palm = driverHand(root, side);
  const thigh = root.getObjectByName("thigh_" + side), calf = root.getObjectByName("calf_" + side);
  const foot = root.getObjectByName("foot_" + side);
  if (!arm || !palm || !thigh || !calf || !foot) return;
  const wrist = arm.hand.getWorldPosition(new Vector3());
  const elbow = arm.elbow.getWorldPosition(new Vector3());
  return { ...arm, ...palm, thigh, calf, foot, sign: side === "l" ? 1 : -1,
    reach: elbow.distanceTo(arm.shoulder.getWorldPosition(new Vector3())) + elbow.distanceTo(wrist),
    palmLength: wrist.distanceTo(palm.middle.getWorldPosition(new Vector3())),
    digits: palm.fingers.map(f => ({ ...f, rest: f.joint.quaternion.clone() })),
    ankle: new Vector3(), facing: new Quaternion(), gripOffset: 0 };
}

/** Constrain the rendered skeleton after clip blending. All targets are in
 * metres relative to the actor's feet, independent of world position and yaw. */
export function createHubHandContacts(root: Object3D) {
  const pelvis = root.getObjectByName("pelvis"), spine = root.getObjectByName("spine_01");
  const neck = root.getObjectByName("neck_01");
  const left = measureSide(root, "l"), right = measureSide(root, "r");
  if (!pelvis || !spine || !neck || !left || !right) return;
  const sides = [left, right];
  // The longer-legged Dorian rig needs more knee flexion at the bottom
  // of the vault range. The ankle targets stay at their sampled positions.
  const maxDrop = root.userData.animationRigName === "Dorian" ? .47 : .35;
  const joints = [spine, neck, ...sides.flatMap(s => [s.shoulder, s.elbow, s.hand, s.thigh,
    s.calf, s.foot, ...s.digits.map(f => f.joint)])].map(bone => ({
      bone, original: new Quaternion(), previous: new Quaternion(),
    }));
  const originalHip = new Vector3(), previousHip = new Vector3();
  const origin = new Vector3(), rotation = new Quaternion(), inverse = new Quaternion();
  const goal = new Vector3(), pole = new Vector3(), axis = new Vector3(), normal = new Vector3();
  const pivot = new Vector3(), shoulder = new Vector3(), other = new Vector3();
  const parent = new Quaternion(), turn = new Quaternion();
  let applied = false, weight = 0, held = 0, release = 0;
  const bumpArm = [right.shoulder, right.elbow, right.hand].map(bone => ({
    bone, last: new Quaternion(), original: new Quaternion(),
  }));
  const knuckle = root.getObjectByName("middle_02_r");

  // A paused Three action can leave unchanged tracks untouched on the next
  // sample. Always put the original mixer result back before sampling again.
  function restore() {
    if (release > 0 && !applied) for (const j of bumpArm) j.bone.quaternion.copy(j.original);
    if (!applied) return;
    for (const j of joints) j.bone.quaternion.copy(j.original);
    pelvis!.position.copy(originalHip);
    applied = false;
  }
  function rotate(joint: Object3D, angle: number, x = 1, y = 0, z = 0) {
    joint.parent!.getWorldQuaternion(parent).invert();
    axis.set(x, y, z).applyQuaternion(rotation).applyQuaternion(parent);
    joint.quaternion.premultiply(turn.setFromAxisAngle(axis, angle));
  }
  function lowerHips(drop: number, kneeSpread = .22) {
    for (const s of sides) {
      s.foot.getWorldPosition(s.ankle);
      s.foot.getWorldQuaternion(s.facing);
    }
    pelvis!.parent!.getWorldPosition(goal);
    goal.add(axis.set(0, -drop, 0).applyQuaternion(rotation));
    pelvis!.position.add(pelvis!.parent!.worldToLocal(goal));
    for (const s of sides) {
      aimLimb(s.thigh, s.calf, s.foot, s.ankle, pole.set(s.sign * kneeSpread, 0, 1).applyQuaternion(rotation));
      s.foot.quaternion.copy(s.calf.getWorldQuaternion(parent).invert()).multiply(s.facing);
    }
  }
  function local(joint: Object3D, out: Vector3) {
    return joint.getWorldPosition(out).sub(origin).applyQuaternion(inverse);
  }
  return {
    restore,
    reset() { restore(); weight = held = release = left.gripOffset = right.gripOffset = 0; },
    apply(actor: HubMotionActor, dt: number, time: number, displayedProgress: number, load?: HubBalance,
      travel?: LedgeTravel, airPhase = 0, greetingPhase?: number) {
      const run = actor.parkour?.kind === "wall_run" && !actor.dead && !actor.climbing &&
        !actor.grounded && !actor.swimming && !actor.vaulting ? actor.parkour : undefined;
      const pull = actor.grounded && !actor.climbing && !actor.swimming && !actor.dead &&
        !actor.vaulting ? actor.presentation?.pullUp : undefined;
      const contact = actor.climbing ? actor.climb_contact : pull && pull.progress < .53 ? pull : undefined;
      const hanging = actor.climbing && actor.climb_mode === "hanging" && contact?.height !== undefined;
      held = hanging ? held + dt : 0;
      const vault = actor.vaulting === true;
      const pair = greetingPhase !== undefined && !weight && !contact && !vault && actor.feet ? actor.partner : undefined;
      // A cancellation removes the target immediately. Relax the last arm
      // pose into the current mixer pose, even when the other actor vanished.
      if (release > 0) {
        release = !pair && !contact && !vault && !load && !run && actor.grounded && !actor.dead
          ? Math.max(0, release - dt / .16) : 0;
        if (release > 0) {
          for (const j of bumpArm) {
            j.original.copy(j.bone.quaternion);
            j.bone.quaternion.slerp(j.last, MathUtils.smoothstep(release, 0, 1));
          }
          pelvis.updateWorldMatrix(true, true);
          return;
        }
      }
      if (!contact && !vault && !weight && !load && !run && !pair) return;
      const progress = actor.vault_progress ?? 0;
      const tick = displayedProgress * VAULT_DURATION * 60;
      const distance = vault ? actor.vault_front : contact?.front;
      const top = vault && actor.vault_height
        ? actor.vault_height - (actor.vault_height + .17) * Math.min(1, progress / VAULT_ASCEND_END)
        : contact?.height;
      // HubAvatars eases the visible feet toward the latest snapshot. Keep
      // the surface fixed in world space while the avatar catches up.
      let forwardOffset = 0, riseOffset = 0;
      if (!pull && distance !== undefined && actor.feet && actor.presentation) {
        const { feet, yaw } = actor.presentation;
        const dx = actor.feet[0] - feet[0], dy = actor.feet[1] - feet[1], dz = actor.feet[2] - feet[2];
        if (dx * dx + dy * dy + dz * dz < .25 && Number.isFinite(yaw)) {
          forwardOffset = dx * Math.sin(yaw) + dz * Math.cos(yaw);
          riseOffset = dy;
        }
      }
      const front = (distance ?? 0) + forwardOffset;
      const height = top === undefined ? undefined : top + riseOffset;
      const brace = vault && height !== undefined && tick < 16;
      const active = !actor.dead && front > .1 && (brace || !!contact);
      const prior = weight;
      weight = active ? (brace ? MathUtils.smoothstep(tick + 1, 0, 6) * (1 - MathUtils.smoothstep(tick, 7, 16))
        : pull ? 1 - MathUtils.smoothstep(pull.progress, .39, .53)
        : Math.min(1, prior + dt * (hanging ? 10 : 7.5))) : Math.max(0, prior - dt * 8);
      if (weight === 0 && !load && !run && !pair) return;
      originalHip.copy(pelvis.position);
      for (const j of joints) {
        j.original.copy(j.bone.quaternion);
        if (!prior) j.previous.copy(j.original);
      }
      applied = true;
      if (active || load || run || pair) {
        if (root.parent) {
          root.parent.getWorldPosition(origin);
          root.parent.getWorldQuaternion(rotation);
        } else { origin.set(0, 0, 0); rotation.identity(); }
        inverse.copy(rotation).invert();
        if (pair && actor.feet && greetingPhase !== undefined) {
          const p = greetingPhase, high = pair.kind === "high_five";
          const bump = pair.kind === "fist_bump";
          const lock = bump
            ? MathUtils.smootherstep(p, .12, .385) * (1 - MathUtils.smootherstep(p, .605, .86))
            : high
            ? MathUtils.smoothstep(p, .29, .46) * (1 - MathUtils.smoothstep(p, .53, .68))
            : MathUtils.smoothstep(p, .13, .33) * (1 - MathUtils.smoothstep(p, .69, .88));
          if (!lock) return;
          const feet = actor.feet, displayed = actor.presentation?.feet ?? feet;
          const dx = pair.other[0] - feet[0], dz = pair.other[2] - feet[2];
          const length = Math.hypot(dx, dz);
          if (length < .69 || length > .91) return;
          // Both partners derive the same plane from the two server positions.
          // The wrist stays half a measured palm behind the contact surface.
          const touch = MathUtils.smootherstep(p, .29, .46) * (1 - MathUtils.smootherstep(p, .525, .69));
          const lift = bump ? 1.29 - .032 * (1 - touch)
            : high ? 1.55 : 1.23 + .045 * Math.cos(2 * Math.PI * (p - .35) / .30);
          goal.set((feet[0] + pair.other[0]) * .5 - displayed[0],
            (feet[1] + pair.other[1]) * .5 - displayed[1] + lift,
            (feet[2] + pair.other[2]) * .5 - displayed[2]).add(origin);
          if (bump) {
            // Meet at the middle knuckles. Leave room for the curled digits
            // and start withdrawing before blending back to the authored arm.
            axis.set(dx / length, 0, dz / length);
            normal.set(0, -1, 0);
            // Project the curled middle finger along the wrist axis. Different
            // rigs have different overhangs beyond the base of the finger.
            right.middle.getWorldPosition(pivot);
            other.copy(pivot).sub(right.hand.getWorldPosition(shoulder)).normalize();
            const overhang = knuckle ? Math.max(0, knuckle.getWorldPosition(shoulder).sub(pivot).dot(other)) : .016;
            goal.addScaledVector(axis, -right.palmLength - overhang - .009 - .068 * (1 - touch));
          } else if (high) {
            axis.set(0, 1, 0);
            normal.set(dx / length, 0, dz / length);
          } else {
            axis.set(dx / length, .08, dz / length).normalize();
            normal.set(dz / length, 0, -dx / length);
          }
          if (!bump) goal.addScaledVector(normal, -.021).addScaledVector(axis, -right.palmLength * .5);
          // Advance the shoulder for a shorter arm without scaling the bones
          // or translating the actor. Counter-rotate the head to keep eye contact.
          const extra = right.shoulder.getWorldPosition(shoulder).distanceTo(goal) - right.reach * .95;
          const lean = MathUtils.clamp(extra * 3.3, 0, .30) * lock;
          other.copy(axis);
          rotate(spine, lean);
          rotate(neck, -.8 * lean);
          axis.copy(other);
          pole.set(-.66, -.94, -.26).applyQuaternion(rotation);
          aimLimb(right.shoulder, right.elbow, right.hand, goal, pole);
          aimDriverJoint(right.hand, right.middle, axis);
          alignJointNormal(right.hand, axis, right.palm, normal);
          if (lock < 1) for (const j of joints) {
            if (j.bone === right.shoulder || j.bone === right.elbow || j.bone === right.hand)
              j.bone.quaternion.slerp(j.original, 1 - lock);
          }
            if (bump) {
              for (const j of bumpArm) j.last.copy(j.bone.quaternion);
              release = 1;
            }
          pelvis.updateWorldMatrix(true, true);
          return;
        }
        if (run && run.distance !== undefined && !weight) {
          // Keep the inside shoe on one patch of wall through the push.
          // Use the displayed displacement relative to the latest packet,
          // including its vertical lag. The actor transform remains untouched.
          const s = run.side === 1 ? left : right;
          const phase = run.progress;
          let across = run.distance * s.sign, up = 0, along = 0;
          if (actor.feet && actor.presentation) {
            const { feet, yaw } = actor.presentation;
            const dx = actor.feet[0] - feet[0], dz = actor.feet[2] - feet[2];
            up = actor.feet[1] - feet[1];
            if (Math.hypot(dx, up, dz) > .65) return;
            across += dx * Math.cos(yaw) - dz * Math.sin(yaw);
            along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
          }
          const shown = phase - along / 2.575;
          const plant = MathUtils.smoothstep(shown, .06, .21) * (1 - MathUtils.smoothstep(shown, .39, .56));
          const t = phase * .5;
          const height = t * (5.15 - 4.75 * (t + 1 / 60));
          s.foot.getWorldPosition(s.ankle);
          s.foot.getWorldQuaternion(s.facing);
          goal.set(across - .088 * s.sign, 1.14 - height + up, (.30 - phase) * 2.575 + along)
            .applyQuaternion(rotation).add(origin);
          const tuck = MathUtils.smoothstep(airPhase, .5, .85);
          s.ankle.lerp(goal, plant);
          aimLimb(s.thigh, s.calf, s.foot, s.ankle, pole.set(-s.sign * (.29 - .12 * tuck), 0, 1).applyQuaternion(rotation));
          s.foot.quaternion.copy(s.calf.getWorldQuaternion(parent).invert()).multiply(s.facing);
          pelvis.updateWorldMatrix(true, true);
          return;
        }
        if (load && !weight) {
          // Bank toward the turn and look through it. Counter-rotate the
          // neck to keep the horizon steady as the knees absorb a landing.
          const { brake, turn, land } = load;
          const bend = (pull ? .27 : .14) * land - .15 * brake;
          rotate(spine, bend);
          rotate(spine, -.22 * turn, 0, 0, 1);
          rotate(neck, -.78 * bend);
          rotate(neck, .15 * turn, 0, 0, 1);
          rotate(neck, .23 * turn, 0, 1, 0);
          const drop = .13 * land + .065 * brake;
          // A wide knee can catch the lining when braking on the lead
          // leg. Narrow the bend inside a long skirt, keeping the ankle fixed.
          if (drop > .0005) lowerHips(drop, root.userData.skirtHandRoom > 0 ? .10 : .22);
          pelvis.updateWorldMatrix(true, true);
          return;
        }
      }
      if (active) {
        const wide = hanging && travel ? Math.max(Math.abs(travel.left), Math.abs(travel.right)) : 0;
        // Settle into the catch, then transfer a little weight between
        // shoulders. Solve the wrists *after* this movement to pin both hands.
        if (hanging) {
          const settle = MathUtils.smoothstep(held, 0, .16) * (1 - MathUtils.smoothstep(held, .16, .47));
          const sway = .028 * Math.sin(held * 4.1) * MathUtils.smoothstep(held, .12, .4)
            - .036 * (travel?.lift ?? 0);
          // Give back vertical travel when the smoothed avatar is still
          // approaching the wall. A long reach limits the hanging dip.
          const load = .065 + .115 * settle;
          const drop = load * (1 - .73 * MathUtils.smoothstep(front, .64, .81));
          pelvis.parent!.getWorldPosition(goal);
          // Recover a little reach at the widest part of a long shimmy.
          const toward = .06 * MathUtils.smoothstep(front, .67, .80) +
            wide * (.11 * MathUtils.smoothstep(front, .58, .69) + .18 * MathUtils.smoothstep(front, .78, .85));
          goal.add(axis.set(sway, -drop, toward).applyQuaternion(rotation));
          pelvis.position.add(pelvis.parent!.worldToLocal(goal));
          rotate(spine, 1.6 * sway, 0, 0, 1);
          rotate(neck, -sway, 0, 0, 1);
        }
        local(spine, pivot);
        local(left.shoulder, shoulder).lerp(local(right.shoulder, other), .5).sub(pivot);
        const reach = Math.min(left.reach, right.reach);
        const wall = height === undefined;
        // Lean at the waist until the target is inside the arm's reach.
        // Keep some elbow flex and let the limb solver cap impossible reaches.
        // The bent skirt moves forward when the knees tuck. Give close
        // braces lateral clearance and reclaim reach on distant rails.
        const skirt = root.userData.skirtHandRoom ?? 0;
        const braceWidth = .265 + Math.min(.115, skirt * 1.65) * (1 - MathUtils.smoothstep(front, .59, VAULT_MAX_FRONT));
        // Keep the loaded elbow slightly bent at full spread. Near full
        // extension a tiny target change can demand a fast elbow rotation.
        const depth = front + .24 * wide - (wall ? .025 : .055) - reach * .84 - pivot.z;
        let lean = Math.asin(MathUtils.clamp(depth / shoulder.length(), -.15, .79));
        if (brace && actor.vault_height !== undefined) {
          // On high, close obstacles the shoulders must stay behind the
          // wrists. Low, distant rails call for a deeper forward fold.
          const high = MathUtils.smoothstep(actor.vault_height, .84, VAULT_MAX_HEIGHT);
          const low = 1 - MathUtils.smoothstep(actor.vault_height, VAULT_MIN_HEIGHT, .83);
          lean = 1.26 - .81 * high * (1 - MathUtils.smoothstep(front, VAULT_MIN_FRONT, .56))
            + .29 * low * MathUtils.smoothstep(front, .59, VAULT_MAX_FRONT);
        }
        if (pull) {
          lean = MathUtils.lerp(lean, 1.24, MathUtils.smoothstep(pull.progress, 0, .46));
        }
        const bend = lean - Math.atan2(shoulder.z, shoulder.y);
        rotate(spine, bend);
        rotate(neck, -.68 * bend);
        if (brace) {
          // Flex the knees on low rails without dragging the shoes with the hips.
          local(left.shoulder, shoulder);
          const across = Math.hypot(shoulder.x - braceWidth, front + .032 - left.palmLength - shoulder.z);
          const vertical = Math.sqrt(Math.max(0, (.97 * reach) ** 2 - across ** 2));
          const drop = MathUtils.clamp(shoulder.y - height - .04 - Math.min(.84 * reach, vertical), 0, maxDrop);
          lowerHips(drop);
        }
        const phase = time * 2 * Math.PI / 1.55;
        for (const s of sides) {
          local(s.shoulder, shoulder);
          const lift = wall ? Math.max(0, s.sign * Math.cos(phase)) : 0;
          // Preserve the last grip spacing through the press. Cornering
          // has no measured top and never enters this solve.
          if (!pull) s.gripOffset = hanging && travel ? (s.sign > 0 ? travel.left : travel.right) : 0;
          const swing = hanging && travel ? Math.max(0, s.sign * travel.lift) : 0;
          const y = height === undefined ? shoulder.y + .17 * s.sign * Math.sin(phase) : height + .032 + .055 * swing;
          const z = wall ? front - .036 - .085 * lift : front + .032 - s.palmLength - .032 * swing;
          goal.set(s.sign * (brace ? braceWidth : .205) + s.gripOffset, y, z).applyQuaternion(rotation).add(origin);
          pole.set(s.sign * .75, -.8, -.6).applyQuaternion(rotation);
          aimLimb(s.shoulder, s.elbow, s.hand, goal, pole);
          axis.set(0, wall ? 1 : .14 * swing, wall ? -.025 : 1).normalize().applyQuaternion(rotation);
          aimDriverJoint(s.hand, s.middle, axis);
          normal.set(0, wall ? 0 : -1, wall ? 1 : 0).applyQuaternion(rotation);
          alignJointNormal(s.hand, axis, s.palm, normal);
          for (const f of s.digits) {
            const curl = f.name === "thumb" ? .17 - .08 * swing :
              (wall ? .035 : .06 - .045 * swing) * (f.segment === 1 ? 1.3 : 1);
            f.joint.quaternion.copy(f.rest).multiply(turn.setFromAxisAngle(f.axis, curl));
          }
          // Keep the opposed thumb beside the palm, clear of the solid face.
          if (s.thumb) aimDriverJoint(s.thumb[0], s.thumb[1],
            axis.set(-s.sign, wall ? .65 : .15, wall ? -.15 : .65).applyQuaternion(rotation));
        }
        pelvis.position.lerp(originalHip, 1 - weight);
        for (const j of joints) {
          j.bone.quaternion.slerp(j.original, 1 - weight);
          j.bone.quaternion.copy(j.previous.rotateTowards(j.bone.quaternion, dt * 27));
        }
      } else {
        // Release from the last displayed pose if the grip ends abruptly.
        const remaining = weight / prior;
        pelvis.position.lerp(previousHip, remaining);
        for (const j of joints) j.bone.quaternion.slerp(j.previous, remaining);
      }
      previousHip.copy(pelvis.position);
      for (const j of joints) j.previous.copy(j.bone.quaternion);
      pelvis.updateWorldMatrix(true, true);
    },
  };
}
