import * as T from "three";

export function makeCamera(scene, root, rig, number) {
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(520, 600);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  const sceneLight = new T.HemisphereLight(0xfffaf3, 0xbacbea, 1.75);
  scene.add(sceneLight);
  scene.background = new T.Color(0x293449);
  for (const [x, y, z, intensity] of [
    [3, 5, 4, 2.25],
    [-2, 3, -4, 2.55],
    [-4, 1, 2, 0.9],
  ]) {
    const light = new T.DirectionalLight(0xfff8eb, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  }
  const camera = new T.OrthographicCamera(-0.52, 0.52, 0.6, -0.6, 0.02, 15);
  return (angle, car = false) => {
    const hip = root.getObjectByName("pelvis").getWorldPosition(new T.Vector3());
    const head = root.getObjectByName("head").getWorldPosition(new T.Vector3());
    const target = hip.lerp(head, number === 1 ? 0.82 : 0.43);
    if (number !== 1) target.y -= 0.015;
    const dir = new T.Vector3(Math.sin(angle), 0.115, Math.cos(angle));
    if (car) {
      // Keep the car camera fixed during the approach, grip and step over the sill.
      target.set(1.16, 0.87, -0.48);
      dir.y = 0.29;
    } else dir.applyQuaternion(root.getWorldQuaternion(new T.Quaternion()));
    camera.position.copy(target).addScaledVector(dir, 3.3);
    camera.lookAt(target);
    camera.zoom = car ? 0.53 : number === 1 ? 1.57 : 1;
    camera.updateProjectionMatrix();
    rig.root.visible = car;
    renderer.render(scene, camera);
    rig.root.visible = true;
    return renderer.domElement.toDataURL("image/jpeg", 0.93);
  };
}
