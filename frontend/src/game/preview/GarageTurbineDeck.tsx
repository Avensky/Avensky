import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3, type Group, type Object3D } from "three";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { garageParkingPose } from "./garageParkingCamera";
import { useGarageParking } from "./garageParkingStore";
import { useGarageDrive } from "./garageDriveStore";
import { boardingDoor } from "./garageBoarding";
import { prepareGaragePointLights } from "./garagePointLights";
import { createGarageTurbine } from "./garageTurbine";
import { GARAGE_PARKING } from "./garageServiceLayout";

const home = new Vector3(...GARAGE_PARKING.position);
const centre = new Vector3();

function onStage(object: Object3D, root: Object3D) {
  let current: Object3D | null = object;
  while (current && current.visible && current !== root) current = current.parent;
  return current === root;
}

/** The home floor stays put as the car leaves. The workshop variant lives in
 * the inspection turntable, so both the tiles and the foot samples turn. */
export function GarageTurbineDeck({ radius = 3.1, parked = false }: { radius?: number; parked?: boolean }) {
  const deck = useMemo(() => createGarageTurbine(radius), [radius]);
  const position = parked ? home : centre;
  const group = useRef<Group>(null);
  const contacts = useRef({ point: new Vector3(), feet: [] as Object3D[], latched: false });
  const invalidate = useThree(state => state.invalidate);
  const brightness = usePreferencesStore(s => s.garageEffects.accentBrightness);
  const contrast = usePreferencesStore(s => s.highContrast);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const reducedOS = useMemo(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useLayoutEffect(() => {
    const release = prepareGaragePointLights(deck.mesh);
    return () => { release(); deck.dispose(); };
  }, [deck]);
  useLayoutEffect(() => {
    deck.setBrightness(contrast ? Math.min(.36, brightness) : brightness);
    invalidate();
  }, [deck, brightness, contrast, reduced, invalidate]);

  useFrame(({ scene }, delta) => {
    const root = group.current;
    if (!root) return;
    const parking = useGarageParking.getState(), phase = parking.departurePhase;
    const drive = useGarageDrive.getState().stage;
    const boarding = parked ? phase === "boarding" : drive === "opening" || drive === "entering" || drive === "closing";
    if (parked) {
      // Closing the door at the end of boarding must not stop the turbine.
      if (!boarding) contacts.current.latched = false;
      else if (boardingDoor.opening > .001) contacts.current.latched = true;
    }
    const overDeck = Math.hypot(garageParkingPose.x - home.x, garageParkingPose.z - home.z) < radius;
    const engaged = parked ? overDeck && (contacts.current.latched || phase === "rolling" || parking.driving)
      : boarding || drive === "driving";
    if (boarding) {
      const { feet, point } = contacts.current;
      if (!feet.length || !onStage(feet[0], scene)) {
        feet.length = 0;
        const actor = scene.getObjectByName("garage-driver");
        for (const name of ["foot_l", "foot_r"]) {
          const foot = actor?.getObjectByName(name);
          if (foot && onStage(foot, scene)) feet.push(foot);
        }
      }
      for (const foot of feet) {
        root.worldToLocal(foot.getWorldPosition(point));
        if (point.y >= -.02 && point.y < .145) deck.press(point.x, point.z);
      }
    } else contacts.current.feet.length = 0;
    const still = reduced || Boolean(reducedOS && reducedOS.matches);
    if (deck.advance(delta, engaged, still)) invalidate();
  }, -.1);
  return <group ref={group} position={position} name="garage-display-platform">
    <primitive object={deck.mesh} dispose={null} />
  </group>;
}
