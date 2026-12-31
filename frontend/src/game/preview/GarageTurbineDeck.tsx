import { softwareGarage } from "./garageBudget";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3, type Group, type Object3D } from "three";
import { selectedGarageTheme } from "../../theme/catalog";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { garageParkingFootprint, garageParkingPose } from "./garageParkingCamera";
import { createTireSampler } from "./garageTirePressure";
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

/** The physical deck belongs to the room. Only standalone previews mount a
 * local deck under a rotating subject. Tire contacts transform into its frame. */
export function GarageTurbineDeck({ radius = GARAGE_PARKING.radius, parked = false, workshop = false }:
  { radius?: number; parked?: boolean; workshop?: boolean }) {
  const deck = useMemo(() => createGarageTurbine(radius), [radius]);
  const position = parked || workshop ? home : centre;
  const group = useRef<Group>(null);
  const vehicle = useRef<Object3D>(null);
  const sampleTires = useMemo(() => createTireSampler(), []);
  const contacts = useRef({ point: new Vector3(), feet: [] as Object3D[], latched: false });
  const invalidate = useThree(state => state.invalidate);
  const limited = useThree(s=>softwareGarage(s.gl));
  const demand = useThree(state => state.frameloop === "demand");
  const theme = usePreferencesStore(selectedGarageTheme);
  const appTheme = usePreferencesStore(s => s.theme);
  const brightness = usePreferencesStore(s => s.garageEffects.accentBrightness);
  const contrast = usePreferencesStore(s => s.highContrast);
  const reduced = usePreferencesStore(s => s.reducedMotion);
  const reducedOS = useMemo(() => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)"), []);
  useLayoutEffect(() => {
    const release = prepareGaragePointLights(deck.mesh);
    return () => { release(); deck.dispose(); };
  }, [deck]);
  useLayoutEffect(() => {
    deck.setTheme(theme, contrast, appTheme);
    deck.setBrightness(contrast ? Math.min(.36, brightness) : brightness);
    invalidate();
  }, [deck, theme, appTheme, brightness, contrast, reduced, invalidate]);
  useLayoutEffect(() => {
    if (limited || !demand || !brightness || reduced || contrast || typeof document === "undefined") return;
    // The roster can sleep indefinitely between inputs. Only wake a visible
    // idle scene at 10 Hz. Boarding and tire trails request their own frames.
    let timer: number | undefined;
    const stop = () => window.clearInterval(timer);
    const refresh = () => {
      stop();
      if (!document.hidden && !(reducedOS && reducedOS.matches)) {
        timer = window.setInterval(() => invalidate(), 100);
      }
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    if (reducedOS) reducedOS.addEventListener?.("change", refresh);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", refresh);
      if (reducedOS) reducedOS.removeEventListener?.("change", refresh);
    };
  }, [limited, demand, brightness, contrast, reduced, reducedOS, invalidate]);

  useFrame(({ scene }, delta) => {
    const root = group.current;
    if (!root) return;
    const stage = parked || workshop ? scene : root.parent ?? scene;
    const subject = parked ? "garage-parked-vehicle" : "selection-vehicle-glb";
    if (vehicle.current?.name !== subject || !onStage(vehicle.current, stage)) {
      vehicle.current = stage.getObjectByName(subject) ?? null;
    }
    const car = vehicle.current;
    if (car && onStage(car, stage) && car.children[0]?.visible) {
      // The home car carries its centering offset in a child. The workshop
      // applies that offset and its preview scale on the named group itself.
      sampleTires(parked ? car.children[0] : car, root, car.userData.model, deck.press,
        parked ? garageParkingFootprint : undefined, !parked);
    }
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
    const speed = parked ? garageParkingPose.speed : drive === "driving" ? 1 : 0;
    if (deck.advance(delta, engaged, still, speed)) invalidate();
  }, -.1);
  return <group ref={group} position={position} name="garage-display-platform">
    <primitive object={deck.mesh} dispose={null} />
    <primitive object={deck.lights} dispose={null} />
  </group>;
}
