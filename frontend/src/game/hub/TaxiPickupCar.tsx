import { Suspense, useCallback } from "react";
import { Box3, Vector3 } from "three";
import { useShallow } from "zustand/react/shallow";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { AssetBoundary } from "../../components/debugger/AssetBoundary";
import { vehicleLodUrl } from "../../vehicles/assetCatalog";
import { FACTORY_APPEARANCE } from "../../vehicles/cosmetics/heroLoadouts";
import { useCommittedResource } from "../characters/useCommittedResource";
import { prepareGarageFleetVehicle } from "../preview/prepareGarageFleetVehicle";
import { useHubStore } from "./hubStore";

const CAB_MODEL = vehicleLodUrl("cx30", "medium");

function RoofLight({ height }: { height: number }) {
  return <mesh name="taxi-roof-light" position={[0, height + .075, 0]}>
    <boxGeometry args={[.57, .15, .21]} />
    <meshStandardMaterial color="#fff0b0" emissive="#ffc84e" emissiveIntensity={.75} />
  </mesh>;
}

// Keep a legible pickup even while the installed fleet exterior is streaming.
function CabSilhouette() {
  return <>
    <mesh position-y={.59}><boxGeometry args={[1.7, .61, 4.05]} /><meshStandardMaterial color="#e8a726" /></mesh>
    <mesh position-y={1.05}><boxGeometry args={[1.44, .65, 2.2]} /><meshStandardMaterial color="#40515a" /></mesh>
    {[-.79, .79].flatMap(x => [-1.27, 1.27].map(z =>
      <mesh key={x + "/" + z} position={[x, .31, z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[.31, .31, .19, 10]} /><meshStandardMaterial color="#27282b" />
      </mesh>))}
    <RoofLight height={1.38} />
  </>;
}

function CabExterior() {
  const { scene } = useAssetGLTF(CAB_MODEL, "/draco/");
  const prepare = useCallback(() => {
    const car = prepareGarageFleetVehicle(scene);
    const bounds = new Box3().setFromObject(car.root);
    const size = bounds.getSize(new Vector3());
    if (Math.min(size.x, size.y, size.z) <= 0) {
      car.dispose();
      throw Error("Taxi exterior has no footprint.");
    }
    const scale = Math.min(1.78 / size.x, 4.15 / size.z, 1.65 / size.y);
    const center = bounds.getCenter(new Vector3());
    car.root.scale.multiplyScalar(scale);
    car.root.position.multiplyScalar(scale).sub(new Vector3(center.x, bounds.min.y, center.z).multiplyScalar(scale));
    car.paint({ ...FACTORY_APPEARANCE, body: "#e8a726" });
    return { ...car, roof: size.y * scale };
  }, [scene]);
  const car = useCommittedResource(prepare);
  if (!car) return <CabSilhouette />;
  return <><primitive object={car.root} dispose={null} /><RoofLight height={car.roof} /></>;
}

function ParkedCab({ id }: { id: string }) {
  const pose = useHubStore(useShallow(s => {
    const taxi = s.actors[id]?.taxi;
    return taxi?.stage === "ready" && !taxi.live ? [...taxi.cab, taxi.yaw] as const : null;
  }));
  if (!pose) return null;
  return <group name="harbor-taxi" position={[pose[0], pose[1], pose[2]]} rotation-y={pose[3]}>
    <AssetBoundary fallback={<CabSilhouette />}><Suspense fallback={<CabSilhouette />}><CabExterior /></Suspense></AssetBoundary>
  </group>;
}

export function TaxiPickupCars() {
  const ids = useHubStore(useShallow(s => Object.keys(s.actors).filter(id => s.actors[id].taxi?.stage === "ready" && !s.actors[id].taxi?.live)));
  return ids.map(id => <ParkedCab key={id} id={id} />);
}
