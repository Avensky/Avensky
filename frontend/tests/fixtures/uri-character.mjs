import {
  AnimationClip, Bone, BoxGeometry, Float32BufferAttribute, Group, MeshStandardMaterial,
  Quaternion, QuaternionKeyframeTrack, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3,
} from "three";

// Synthetic contract fixture. No purchased geometry, textures or motion data.
export function uriCharacterFixture() {
  const scene = new Group(); scene.name = "UriExport";
  const pelvis = new Bone(); pelvis.name = "pelvis"; pelvis.position.y = .9;
  const head = new Bone(); head.name = "head"; head.position.y = .65;
  const hand = new Bone(); hand.name = "hand_r"; hand.position.set(.4, .2, 0);
  pelvis.add(head, hand); scene.add(pelvis);
  const geometry = new BoxGeometry(.45, 1.7, .25).translate(0, .85, 0);
  const count = geometry.attributes.position.count;
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(Array.from({ length: count * 4 }, (_, index) => index % 4 === 0 ? 1 : 0), 4));
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = ["eyeBlinkLeft", "eyeBlinkRight", "jawOpen"].map(name => {
    const attribute = new Float32BufferAttribute(new Float32Array(count * 3), 3); attribute.name = name; return attribute;
  });
  const material = new MeshStandardMaterial({ color: "#31564e" });
  const mesh = new SkinnedMesh(geometry, material); mesh.name = "UriBody";
  scene.add(mesh); scene.updateMatrixWorld(true); mesh.bind(new Skeleton([pelvis, head, hand]));
  const axis = new Vector3(1, 0, 0);
  const track = (name, times, angles) => new QuaternionKeyframeTrack(`${name}.quaternion`, times,
    angles.flatMap(angle => new Quaternion().setFromAxisAngle(axis, angle).toArray()));
  const animations = [
    new AnimationClip("UriIdle", 4, [track("head", [0, 2, 4], [0, .03, 0]), track("hand_r", [0, 2, 4], [-.2, -.22, -.2])]),
    new AnimationClip("UriTalk", 3, [track("head", [0, 1.5, 3], [0, .2, 0]), track("hand_r", [0, 1.5, 3], [-.2, -.7, -.2])]),
    new AnimationClip("UriKeyToss", 1.9, [track("head", [0, .25, 1.9], [0, .07, 0]), track("hand_r", [0, .25, 1.9], [-.2, -1, -.2])]),
  ];
  return { scene, animations, mesh, dispose() { geometry.dispose(); material.dispose(); mesh.skeleton.dispose(); } };
}
