import * as T from 'three';
import { unpack } from './wheels.mjs';
export const panels = [
  'shell',
  'hood',
  'trunk',
  'spoiler',
  'door L',
  'door R',
  'mirror L',
  'mirror R',
  'bumper F',
  'bumper R',
  'arch FL',
  'arch FR',
  'arch RL',
  'arch RR',
  'skirt L',
  'skirt R',
];
export const labels = [
  'Body shell',
  'Hood',
  'Trunk',
  'Spoiler',
  'Left door',
  'Right door',
  'Left mirror',
  'Right mirror',
  'Front bumper',
  'Rear bumper',
  'Left front fender',
  'Right front fender',
  'Left rear fender',
  'Right rear fender',
  'Left skirt',
  'Right skirt',
];
export const label = (part) => labels[panels.indexOf(part)] || part;
export const hinges = {
  hood: [0, 0.79, 0.81, 'x', -0.68],
  trunk: [0, 0.87, -1.53, 'x', 0.85],
  'door L': [0.81, 0.59, 0.705, 'y', -1.02],
  'door R': [-0.81, 0.59, 0.705, 'y', 1.02],
  'mirror L': [0.817, 0.839, 0.332, 'y', 1.12],
  'mirror R': [-0.811, 0.839, 0.325, 'y', -1.12],
};
function blade(points, bottom, height, material) {
  const s = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)));
  const g = new T.ExtrudeGeometry(s, {
    steps: 1,
    depth: height,
    bevelSegments: 2,
    bevelSize: 0.005,
    bevelThickness: 0.004,
  }).rotateX(-Math.PI / 2);
  return new T.Mesh(g.translate(0, bottom, 0), material);
}
function applyLivery(material, style, ink) {
  material.customProgramCacheKey = () => 'aven-panels-1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.avenStyle = style;
    shader.uniforms.avenInk = ink;
    shader.vertexShader =
      'attribute vec3 closedPosition;varying vec3 vPanel;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPanel=closedPosition;');
    shader.fragmentShader =
      'varying vec3 vPanel;uniform int avenStyle;uniform vec3 avenInk;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
    float x=abs(vPanel.x), y=vPanel.y, z=vPanel.z;
    float d=2.;
    if(avenStyle==1) d=min(abs(x-.125)-.092, abs(x-.252)-.012);
    if(avenStyle==2) d=min(abs(vPanel.x+.376)-.109,abs(vPanel.x+.208)-.022);
    if(avenStyle==3 && x>.665) {
      float u=y+.083*z;
      d=min(abs(u-.414)-.072,abs(u-.529)-.012);
      if(abs(z+.54+y*.69)<.05||abs(z+.69+y*.69)<.034)d=1.;
    }
    if(avenStyle==4)d=.76-y+.078*z;
    float pad=max(.0004,fwidth(d)*.6);
    diffuseColor.rgb=mix(diffuseColor.rgb,avenInk,1.-smoothstep(-pad,pad,d));`,
      );
  };
}
export function buildBody(root, pack) {
  const groups = {},
    paint = [],
    kit = [],
    aero = [],
    style = { value: 0 },
    ink = { value: new T.Color() },
    owned = [],
    repair = [];
  const black = new T.MeshStandardMaterial({
    color: '#232429',
    roughness: 0.33,
    metalness: 0.42,
    side: T.DoubleSide,
  });
  const add = (key, parent = root) => {
    const group = new T.Group();
    group.name = key;
    groups[key] = group;
    const h = hinges[key];
    if (h) group.position.fromArray(h);
    root.add(group);
    if (parent !== root) parent.attach(group);
    group.userData.zone = key;
    return group;
  };
  root.updateMatrixWorld(true);
  for (const part of panels)
    add(
      part,
      part === 'spoiler' ? groups.trunk : part.startsWith('mirror') ? groups['door ' + part.at(-1)] : root,
    );
  const meshes = [];
  root.traverse((m) => {
    if (m.isMesh && pack.map[m.name]) meshes.push(m);
  });
  for (const obj of meshes) {
    const zone = pack.map[obj.name];
    if (!groups[zone]) continue;
    if (obj.material.name === 'body') {
      const mat = obj.material.clone();
      mat.roughness = 0.236;
      mat.metalness = 0.43;
      const g = obj.geometry.clone();
      g.setAttribute('closedPosition', g.attributes.position.clone().applyMatrix4(obj.matrixWorld));
      applyLivery(mat, style, ink);
      paint.push({ obj, mat, original: mat.color.clone(), zone });
      const oldG = obj.geometry,
        oldM = obj.material;
      obj.geometry = g;
      obj.material = mat;
      repair.push(() => {
        obj.geometry = oldG;
        obj.material = oldM;
        g.dispose();
        mat.dispose();
      });
    }
    groups[zone].attach(obj);
  }
  const factory = root.getObjectByName('TRUNK_SPOILER');
  function item(mesh, zone, collection, index) {
    root.add(mesh);
    groups[zone].attach(mesh);
    collection.push([mesh, index]);
    owned.push(mesh);
    return mesh;
  }
  const half = [
    [0, 2.255],
    [0.28, 2.24],
    [0.48, 2.207],
    [0.65, 2.145],
    [0.83, 2.024],
    [0.95, 1.9],
    [0.968, 1.695],
    [0.835, 1.696],
    [0.715, 1.83],
    [0.42, 2.02],
    [0, 2.038],
  ];
  const mirror = half
    .slice(1, -1)
    .reverse()
    .map(([x, z]) => [-x, z]);
  item(blade([...half, ...mirror], 0.055, 0.032, black), 'bumper F', kit, 1);
  for (const side of [-1, 1]) {
    item(
      blade(
        [
          [0.82, -0.91],
          [1.014, -0.96],
          [1.014, -0.69],
          [0.958, 0.73],
          [0.976, 0.922],
          [0.826, 0.887],
        ].map(([x, z]) => [side * x, z]),
        0.038,
        0.031,
        black,
      ),
      side > 0 ? 'skirt L' : 'skirt R',
      kit,
      1,
    );
    item(
      blade(
        [
          [0.91, 1.992],
          [0.965, 1.881],
          [0.96, 1.695],
          [0.932, 1.72],
        ].map(([x, z]) => [x * side, z]),
        0.081,
        0.128,
        black,
      ),
      'bumper F',
      kit,
      2,
    );
  }
  item(
    blade(
      [
        [-0.83, -1.91],
        [-0.64, -2.08],
        [0, -2.173],
        [0.64, -2.08],
        [0.83, -1.91],
        [0.68, -1.8],
        [-0.68, -1.8],
      ],
      0.09,
      0.035,
      black,
    ),
    'bumper R',
    kit,
    2,
  );
  for (let i = -2; i <= 2; i++)
    item(
      new T.Mesh(new T.BoxGeometry(0.018, 0.103, 0.326).translate(i * 0.146, 0.101, -1.995), black),
      'bumper R',
      kit,
      2,
    );
  // Donor is a single contoured Camaro deck piece. Keep it confined to the measured deck.
  const wing = unpack(pack.wing);
  wing.scale(0.89, 0.88, 0.72);
  wing.translate(0.008, 0.774, -2.022);
  const wingMat = black.clone();
  item(new T.Mesh(wing, wingMat), 'spoiler', aero, 2);
  for (const sign of [-1, 1]) {
    item(
      new T.Mesh(
        new T.BoxGeometry(0.044, 0.247, 0.107).rotateX(-0.28).translate(0.389 * sign, 0.969, -1.916),
        wingMat,
      ),
      'spoiler',
      aero,
      3,
    );
    item(
      new T.Mesh(new T.BoxGeometry(0.022, 0.137, 0.326).translate(0.749 * sign, 1.093, -1.956), wingMat),
      'spoiler',
      aero,
      3,
    );
  }
  item(
    blade(
      [
        [-0.75, -2.1],
        [0, -2.128],
        [0.75, -2.1],
        [0.75, -1.88],
        [0, -1.83],
        [-0.75, -1.88],
      ],
      1.076,
      0.036,
      wingMat,
    ),
    'spoiler',
    aero,
    3,
  );
  for (const group of Object.values(groups)) {
    group.userData.rest = { parent: group.parent, pos: group.position.clone(), q: group.quaternion.clone() };
  }
  function update(state) {
    style.value = state.livery;
    ink.value.set(state.ink);
    for (const { mat, zone, original } of paint) {
      const tone = state.paint[zone] || state.paint.all;
      if (tone) mat.color.set(tone);
      else mat.color.copy(original);
    }
    wingMat.color.set(state.paint.spoiler || '#2b2d32');
    factory.visible = state.aero === 1;
    for (const [obj, i] of aero) obj.visible = state.aero === i;
    for (const [obj, i] of kit) obj.visible = state.kit >= i;
  }
  return {
    groups,
    paint,
    update,
    dispose() {
      repair.forEach((f) => f());
      owned.forEach((m) => m.geometry.dispose());
      black.dispose();
      wingMat.dispose();
    },
  };
}
