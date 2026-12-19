import { useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Group } from "three";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";
import { garageDepartureAudio, useGarageParking } from "./garageParkingStore";
import { createDriverViewMask } from "../../vehicles/drivers/driverViewMask";
import { insideDepartureCar } from "./garageBoarding";
import { boardGarageCar } from "./boardGarageCar";
import { useUIStore } from "../../store/menus/uiStore";

export function GarageBoardingPerformance({ model, characterId, fixed = false }: { model: VehicleModelId; characterId?: string; fixed?: boolean }) {
  const boarding = useRef<ReturnType<typeof boardGarageCar> | null>(null);
  const view = useRef<ReturnType<typeof createDriverViewMask> | null>(null);
  const elapsed = useRef(0);
  const scene = useThree(s => s.scene), invalidate = useThree(s => s.invalidate);
  const committing = useGarageParking(s => s.committingDeparture);
  const inWorld = useUIStore(s => s.screen === "sandbox");
  const held = committing && inWorld;
  useLayoutEffect(() => {
    if (!held) return;
    // Stop every old controller before the deferred hero lease can transfer.
    // The frozen garage pixels remain visible during the world reveal; its
    // eventual unmount must not restore bones on the now-live world actor.
    view.current?.restore();
    view.current = null;
    boarding.current?.dispose();
    boarding.current = null;
  }, [held]);
  useLayoutEffect(() => {
    elapsed.current = 0;
    if (!characterId) {
      useGarageParking.getState().failDeparture("Choose a character from the roster before entering the Harbor.");
      return;
    }
    const timeout = window.setTimeout(() => {
      if (!boarding.current && useGarageParking.getState().departurePhase === "boarding")
        useGarageParking.getState().failDeparture("Your character or vehicle is still loading. Try Enter World again.");
    }, 45000);
    invalidate();
    return () => {
      window.clearTimeout(timeout);
      view.current?.restore();
      view.current = null;
      boarding.current?.dispose();
      boarding.current = null;
      invalidate();
    };
  }, [invalidate, model, characterId]);
  useFrame((_, delta) => {
    const session = useGarageParking.getState();
    if (!session.departurePhase || held) return;
    if (!boarding.current) {
      const actor = scene.getObjectByName("roster-character-pivot") as Group | undefined;
      const actorAsset = actor?.userData.actorAsset;
      if (actorAsset && actorAsset.rigId === characterId && actorAsset.available === false) {
        session.failDeparture("Your character could not load. Try Enter World again or choose another character.");
        return;
      }
      const driver = actor?.getObjectByName("garage-driver")?.children.find(child => child.getObjectByName("head"));
      const vehicle = scene.getObjectByName("garage-parked-vehicle");
      // The two asset owners wake the canvas when their real meshes mount; a slow
      // download does not spend frames polling, or send an empty car to the Harbor.
      if (!actor?.isGroup || !driver || actorAsset?.rigId !== characterId || !actorAsset?.available ||
          vehicle?.userData.model !== model || vehicle.userData.tier !== "full" || !vehicle.children[0]?.children.length) return;
      try {
        const hinge = model === "brz" ? vehicle.userData.driverDoor?.(1) : undefined;
        view.current = createDriverViewMask(driver);
        boarding.current = boardGarageCar(actor, driver, model, garageDepartureAudio(), hinge);
      } catch (error) {
        session.failDeparture(error instanceof Error ? error.message : "The character could not reach the driver door.");
        return;
      }
    }
    elapsed.current += Math.min(delta, .25);
    const seated = boarding.current.sample(elapsed.current);
    view.current?.update(seated && !fixed && insideDepartureCar());
    if (session.departurePhase === "boarding") {
      if (seated) session.finishBoarding();
      invalidate();
    }
  }, -1.15);
  return null;
}
