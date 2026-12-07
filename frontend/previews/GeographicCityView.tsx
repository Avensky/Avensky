import { useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import type { Mesh, MeshStandardMaterial } from "three";
import { AuthoredWorld } from "../src/world/AuthoredWorld";
import { WorldAtmosphere } from "../src/world/WorldAtmosphere";
import type { MapSnapshot } from "../src/store/world/worldStore";
import type { V3 } from "../src/worldBuilder/document/layoutDocument";

export function GeographicCityView({ map, eye, target }: { map: MapSnapshot; eye: V3; target: V3 }) {
  const { camera, scene, gl } = useThree();
  useLayoutEffect(() => {
    function renderStation(position: V3, lookAt: V3) {
      camera.position.fromArray(position);
      camera.lookAt(...lookAt);
      camera.updateMatrixWorld();
    }
    renderStation(eye, target);
    Object.assign(window, {
      renderStation,
      captureCity: () => {
        gl.render(scene, camera);
        return gl.domElement.toDataURL("image/png");
      },
      cityFrame: () => {
        const ground = scene.getObjectByName("mini-san-diego-survey") as Mesh | undefined;
        return {
          calls: gl.info.render.calls, triangles: gl.info.render.triangles, eye: camera.position.toArray(),
          imageryReady: !!(ground?.material as MeshStandardMaterial | undefined)?.map?.image,
        };
      },
    });
  }, [camera, scene, gl, eye, target]);
  return <>
    <WorldAtmosphere preset={map.sky ?? "foggy_day"} shadows={false} detailedReflections />
    <AuthoredWorld layout={map.authored_layout!} mode="glb" tileX={0} tileZ={0} cell={map.cell} surface={map.surface?.road_y ?? 0} />
  </>;
}
