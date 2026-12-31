import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { MathUtils, MOUSE, PerspectiveCamera, Quaternion, TOUCH, Vector3 } from "three";
import type { OrbitControls as Orbit } from "three-stdlib";
import { useVehiclePhysicsInterpolator } from "../../hooks/usePhysicsInterpolator";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { snapshotEntity } from "../../store/session/networkStore";
import { useMotionView } from "../../store/session/networkViews";
import { usePerformanceOverlayStore } from "../../performance/performanceOverlayStore";
import { recordAppliedPlayerCamera } from "../../game/modes/tools/worldEntryReadiness";
import { applyCameraFraming } from "./cameraPlacement";
import { canControlRecoveryCamera, recoveryOrbitIntent, releaseRecoveryOrbitInput,
  useRecoveryCameraStore } from "./recoveryCamera";

/** Observe the existing wreck; the world, vehicle and windshield stay mounted. */
export function RecoveryCameraControls({ playerId, offset }: {
  playerId: string; offset: [number, number, number];
}) {
  const { camera, gl } = useThree();
  const { getInterpolated } = useVehiclePhysicsInterpolator(playerId);
  const centerRevision = useRecoveryCameraStore(state => state.centerRevision);
  const attached = useRecoveryCameraStore(state => state.attached);
  const overlay = useUIStore(state => state.overlay);
  const loading = useUIStore(state => state.isModeLoading);
  const typing = useTextKeyboardStore(state => Boolean(state.session));
  const inspector = usePerformanceOverlayStore(state => state.focused);
  const confirmedDefeat = useMotionView(state =>
    snapshotEntity(state.snapshot, playerId)?.health?.defeated === true && state.snapshot?.match_state?.phase !== "ended");
  const sensitivity = usePreferencesStore(state => state.cameraSensitivity);
  const controls = useRef<Orbit | null>(null);
  const state = useRef({ initialized: false, revision: -1, frame: -1, vehicle: "",
    orbit: null as Orbit | null,
    last: new Vector3(), body: new Vector3(), delta: new Vector3(), eye: new Vector3(),
    heading: new Vector3(), rotation: new Quaternion() });
  const radius = Math.max(4, Math.hypot(...offset));
  const inputBlocked = !attached || Boolean(overlay) || loading || typing || inspector;
  const interactive = !inputBlocked && confirmedDefeat && canControlRecoveryCamera();
  useEffect(() => {
    const release = () => { releaseRecoveryOrbitInput(); if (controls.current) controls.current.enabled = false; };
    const focus = () => { if (controls.current) controls.current.enabled = canControlRecoveryCamera(); };
    const visibility = () => document.visibilityState === "hidden" ? release() : focus();
    window.addEventListener("blur", release); window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("blur", release); window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", visibility); releaseRecoveryOrbitInput();
      if (camera instanceof PerspectiveCamera) applyCameraFraming(camera);
    };
  }, [camera]);
  useFrame(({ clock }, delta) => {
    const pose = getInterpolated(playerId), orbit = controls.current, current = state.current;
    if (!pose || !orbit) return;
    current.body.fromArray(pose.position);
    if (orbit !== current.orbit) {
      current.orbit = orbit;
      orbit.target.copy(current.body); orbit.target.y += Math.max(.4, radius * .06);
      orbit.update();
    }
    if (!current.initialized || current.revision !== centerRevision) {
      const damping = orbit.enableDamping;
      orbit.enableDamping = false; orbit.update(); orbit.enableDamping = damping;
      // Keep the orbit level through a rollover while using the wreck's heading.
      current.rotation.fromArray(pose.rotation);
      current.heading.set(0, 0, 1).applyQuaternion(current.rotation); current.heading.y = 0;
      const yaw = current.heading.lengthSq() > .00001 ? Math.atan2(current.heading.x, current.heading.z) : 0;
      current.eye.fromArray(offset).applyAxisAngle(camera.up, yaw);
      camera.position.copy(current.body).add(current.eye);
      orbit.target.copy(current.body); orbit.target.y += Math.max(.4, radius * .06);
      camera.lookAt(orbit.target); orbit.update();
      current.initialized = true; current.revision = centerRevision;
    } else {
      current.delta.copy(current.body).sub(current.last);
      camera.position.add(current.delta); orbit.target.add(current.delta);
    }
    current.last.copy(current.body);
    if (camera instanceof PerspectiveCamera) applyCameraFraming(camera);
    if (interactive && orbit.enabled && canControlRecoveryCamera()) {
      const dt = Math.max(0, Math.min(.05, delta)), speed = 2.3 * sensitivity * dt;
      if (recoveryOrbitIntent.yaw || recoveryOrbitIntent.pitch || recoveryOrbitIntent.zoom) {
        // A stick is an angular velocity, not one damped pointer delta per
        // frame. Apply it directly so pointer damping cannot scale its velocity.
        const damping = orbit.enableDamping; orbit.enableDamping = false;
        if (recoveryOrbitIntent.yaw) orbit.setAzimuthalAngle(orbit.getAzimuthalAngle() - recoveryOrbitIntent.yaw * speed);
        if (recoveryOrbitIntent.pitch) orbit.setPolarAngle(MathUtils.clamp(orbit.getPolarAngle() + recoveryOrbitIntent.pitch * speed, .15, Math.PI / 2 - .03));
        if (recoveryOrbitIntent.zoom) {
          const distance = orbit.getDistance();
          const next = MathUtils.clamp(distance * Math.exp(-recoveryOrbitIntent.zoom * dt * 1.5), orbit.minDistance, orbit.maxDistance);
          camera.position.sub(orbit.target).multiplyScalar(next / Math.max(.001, distance)).add(orbit.target);
          orbit.update();
        }
        orbit.enableDamping = damping;
      }
    }
    current.frame = clock.elapsedTime; current.vehicle = pose.vehicle_id ?? "";
  }, -2);
  useFrame(({ clock }) => {
    const current = state.current;
    if (current.frame !== clock.elapsedTime) return;
    camera.updateMatrixWorld(true);
    recordAppliedPlayerCamera(camera, clock.elapsedTime, playerId, current.vehicle, "inspection");
  }, -.005);
  // A packet gap disables gestures without replacing the orbit or its target.
  // Menus still replace the gesture owner to discard a partially held drag.
  return <OrbitControls key={inputBlocked ? "passive" : "active"} ref={controls} makeDefault
    domElement={gl.domElement} enabled={interactive} enablePan={false} enableZoom
    rotateSpeed={sensitivity} minDistance={Math.max(2, radius * .4)} maxDistance={radius * 5}
    minPolarAngle={.15} maxPolarAngle={Math.PI / 2 - .03}
    mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }}
    touches={{ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_ROTATE }} />;
}
