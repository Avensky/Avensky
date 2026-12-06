import {
  BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PlaneGeometry, LatheGeometry, Vector2, type BufferGeometry, type Material,
} from "three";
import { GARAGE_PROP_IDS, type GaragePropId, type GarageRoomLayout } from "./garageServiceLayout";
import { buildServiceTools } from "./garageServiceTools";
import { garagePaintedFinish } from "./garagePaintedFinish";
import { garageRoutePlan } from "./garageRoutePlan";

type EvaluationProp = "engine-crane" | "car-jack" | "cabinet";

type Triple = [number, number, number];
type Finish = "steel" | "round" | "glass" | "light" | "shade" | "paper" | "rubber";
type Part = { owner: GaragePropId; matrix: Matrix4; color: string };

const iron = "#554f48", dark = "#343839", edge = "#8f8580", brass = "#ac8966";
const timber = "#aa815f", canvas = "#aaa58e";
const level: Triple = [0, 0, 0];

/** All bolts, drawer faces and cabinet vents share static batches across the room. */
export function buildFurnishings(portrait?: GaragePropId, replaced?: ReadonlySet<GaragePropId>) {
  const group = new Group();
  group.name = "garage-menu-furnishings";
  const parts: Record<Finish, Part[]> = { steel: [], round: [], glass: [], light: [], shade: [], paper: [], rubber: [] };
  const local = new Object3D();
  let owner: GaragePropId = "lockers";
  function part(finish: Finish, color: string, position: Triple, size: Triple, rotation: Triple = level) {
    local.position.set(...position);
    local.rotation.set(...rotation);
    local.scale.set(...size);
    local.updateMatrix();
    parts[finish].push({ owner, matrix: local.matrix.clone(), color });
  }
  const box = (color: string, x: number, y: number, z: number, w: number, h: number, d: number) =>
    part("steel", color, [x, y, z], [w, h, d]);

  // Vented steel lockers, hardware, a standing mirror and slatted changing bench.
  owner = "lockers";
  const lockerStart = parts.steel.length;
  box(dark, .32, 1.02, -.16, 1.48, 1.93, .48);
  for (let column = 0; column < 3; column++) {
    const x = -.15 + column * .47;
    box(["#69706b", "#626963", "#626862"][column], x, 1.04, .1, .44, 1.84, .05);
    for (const y of [.27, 1.72]) {
      for (let i = 0; i < 4; i++) box(dark, x, y + .031 * i, .132, .25, .013, .012);
    }
    box(edge, x, 1.55, .133, .108, .048, .009);
    box(canvas, x, 1.55, .139, .084, .027, .004);
    box(iron, x + .13, 1.00, .14, .048, .19, .035);
    box(brass, x + .13, 1.03, .169, .025, .093, .033);
  }
  const lockerPanels = parts.steel.splice(lockerStart);
  for (const x of [1.26, 1.84]) box(iron, x, .048, .28, .07, .08, .54);
  box(brass, 1.55, .98, .12, .78, 1.83, .09);
  box(dark, 1.55, .98, .17, .72, 1.77, .018);
  part("glass", "#c0c8bf", [1.55, .98, .186], [.671, 1.716, .012]);
  for (const x of [.14, .97]) box(iron, x, .225, .46, .076, .43, .32);
  for (const z of [.31, .44, .57]) box(timber, .56, .47, z, 1.19, .064, .108);

  // A low rolling stand supports the portable donor chest, which has no wheels.
  owner = "toolbox";
  for (const x of [-.34, .34]) {
    for (const z of [-.20, .08]) {
      part("round", dark, [x, .087, z], [.14, .06, .14], [0, 0, Math.PI / 2]);
      box(iron, x, .155, z, .07, .13, .07);
    }
  }
  box(iron, 0, .22, -.06, .88, .07, .52);

  // Drafting desk, weighted paper, plan rack, swing-arm lamp and workshop stool.
  owner = "desk";
  for (const x of [-.83, .83]) {
    for (const z of [-.47, .47]) box(iron, x, .424, z, .079, .85, .079);
    box(dark, x, .23, 0, .08, .06, .98);
  }
  box(dark, 0, .27, .32, 1.77, .069, .07);
  for (let i = 0; i < 5; i++) {
    const z = (i - 2) * .226;
    const color = ["#907259", "#9f7960", "#a88366", "#9a765c", "#947258"][i];
    part("steel", color, [0, .847 - .12 * z, z], [1.89, .085, .226], [.12, 0, 0]);
  }
  part("paper", "#ffffff", [-.12, .90, .016], [1.32, .82, 1], [-Math.PI / 2 + .12, 0, 0]);
  for (const x of [-.72, .45]) {
    for (const z of [-.32, .34]) box(brass, x, .916 - .12 * z, z, .08, .023, .048);
  }
  for (let i = 0; i < 3; i++) {
    const x = -.68 + i * .122;
    part("round", i === 1 ? "#ab9e85" : canvas, [x, .45, .39], [.092, .77, .092], [Math.PI / 2, 0, 0]);
    part("round", "#49443b", [x, .45, .777], [.059, .007, .059], [Math.PI / 2, 0, 0]);
  }
  part("round", iron, [.82, 1.00, .04], [.11, .20, .11]);
  for (let i = 0; i < 4; i++) {
    part("round", i % 2 ? brass : "#c89458", [.80 + i * .013, 1.12 + i * .011, .04], [.012, .18, .012], [0, 0, (i - 1.5) * .12]);
  }
  part("steel", "#c1af8e", [.63, .896, .11], [.041, .015, .67], [.12, .05, 0]);
  part("round", iron, [.68, .94, -.30], [.28, .064, .28]);
  part("steel", brass, [.75, 1.18, -.30], [.042, .50, .047], [0, 0, -.27]);
  part("steel", iron, [.59, 1.46, -.30], [.46, .048, .052], [0, 0, .22]);
  part("shade", "#9e8466", [.34, 1.41, -.30], [.34, .17, .34], [-.50, 0, -.28]);
  part("light", "#ffe1ad", [.315, 1.334, -.259], [.335, .018, .335], [-.50, 0, -.28]);
  for (const x of [-.25, .01]) {
    for (const z of [-.98, -.76]) box(iron, x, .32, z, .039, .64, .039);
  }
  part("round", timber, [-.12, .66, -.86], [.44, .063, .44]);
  // An open planning alcove: steel-framed half partitions leave the authored
  // sign and practical lights visible through the upper panels.
  const alcoveX = 0, rear = -1.32, side = .98;
  box("#484e4c", alcoveX, .45, rear, 1.8, .85, .043);
  box("#484e4c", side, .45, rear + .64, .043, .85, 1.28);
  box("#575c57", alcoveX, .43, rear, 1.8, .84, .078);
  box("#575c57", side, .43, rear + .64, .078, .84, 1.28);
  for (const x of [alcoveX - .90, side]) box(iron, x, 1.18, rear, .064, 2.36, .064);
  box(iron, side, 1.18, rear + 1.28, .064, 2.36, .064);
  for (const y of [.87, 2.34]) {
    box(edge, alcoveX, y, rear, 1.86, .045, .064);
    box(edge, side, y, rear + .64, .064, .045, 1.28);
  }
  box(iron, alcoveX, 1.49, rear, 1.56, 1.09, .093);
  part("paper", "#e8e2d2", [alcoveX, 1.49, rear + .057], [1.39, .87, 1]);

  // Four upright tires rest on two rails over the top shelf. One lathed cross
  // section supplies the shoulders, sidewalls and circumferential tread grooves.
  owner = "shelf";
  for (const z of [-.14, .14]) box(dark, 0, 2.217, z, 1.10, .04, .04);
  for (const x of [-.375, -.125, .125, .375]) part("rubber", "#ffffff", [x, 2.502, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
  const profile = [
    [.179,-.08],[.185,-.095],[.237,-.108],[.285,-.104],[.305,-.086],
    [.312,-.066],[.312,-.052],[.304,-.048],[.304,-.043],[.313,-.038],
    [.313,-.012],[.305,-.009],[.305,-.004],[.313,0],[.313,.026],
    [.305,.030],[.305,.035],[.312,.040],[.312,.066],[.305,.086],
    [.285,.104],[.237,.108],[.185,.095],[.179,.08],[.179,-.08],
  ];
  const tire = new LatheGeometry(profile.map(([r,y]) => new Vector2(r,y)), 32);
  const rubber = new MeshStandardMaterial({ color: "#393b3b", roughness: .77, emissive: "#111210" });
  const map = garageRoutePlan();
  const painted = new MeshStandardMaterial({ metalness: .3, roughness: .53, emissive: "#100e0b", vertexColors: true });
  painted.onBeforeCompile = garagePaintedFinish;
  const surface = new MeshStandardMaterial({ metalness: .92, roughness: .17, envMapIntensity: 1.25, emissive: "#171b1b" });
  // Keep the real fixture probe on the glass. Two soft strips supply a stable
  // reflected rack silhouette even on devices which disable that probe.
  surface.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 panelUV;\n" + shader.vertexShader.replace(
      "#include <uv_vertex>", "#include <uv_vertex>\n panelUV = uv;");
    shader.fragmentShader = "varying vec2 panelUV;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      vec2 p = panelUV;
      float horizon = .31 + .09*p.x;
      float ground = 1.-smoothstep(horizon-.025,horizon+.025,p.y);
      vec3 glassBase = mix(vec3(.033,.043,.044),vec3(.105,.080,.061),ground);
      float slant = p.y-.24*p.x;
      float rack = (1.-smoothstep(.009,.023,abs(slant-.47)))
                 + (1.-smoothstep(.009,.019,abs(slant-.66)));
      float stripEnds = smoothstep(.05,.1,p.x)*(1.-smoothstep(.62,.72,p.x));
      float haze = (1.-smoothstep(.02,.19,abs(slant-.58)))*.03;
      totalEmissiveRadiance += glassBase + vec3(.48,.32,.15)*rack*stripEnds + haze;
    `);
  };
  const printed = new MeshBasicMaterial({ map, color: "#d4c7ac" });
  const luminous = new MeshBasicMaterial();
  const cube = new BoxGeometry();
  const tube = new CylinderGeometry(.5, .5, 1, 16);
  const shade = new CylinderGeometry(.18, .5, 1, 16, 1, true);
  const paper = new PlaneGeometry();
  const meshes: InstancedMesh[] = [];
  const batches: { mesh: InstancedMesh; instances: Part[] }[] = [];
  // Portraits build their own resources from the same authored geometry. Keep
  // only this furnishing's local-space instances; never borrow live scene meshes.
  const show = (id: GaragePropId) => (!portrait || portrait === id) && !replaced?.has(id);
  if (portrait || replaced?.size) {
    for (const finish of Object.keys(parts) as Finish[]) {
      parts[finish] = parts[finish].filter(part => show(part.owner));
    }
  }
  function batch(kind: Finish, geometry: BufferGeometry, material: Material) {
    const instances = parts[kind];
    const mesh = new InstancedMesh(geometry, material, instances.length);
    const tint = new Color();
    instances.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.set(color));
    });
    mesh.name = "garage-furnishing-" + kind;
    mesh.computeBoundingSphere();
    group.add(mesh);
    meshes.push(mesh);
    batches.push({ mesh, instances });
    return mesh;
  }
  // Keep the fallback locker at the tail of the existing draw so it can be hidden independently.
  const fixedSteelCount = parts.steel.length;
  const lockerCount = show("lockers") ? lockerPanels.length : 0;
  if (lockerCount) parts.steel.push(...lockerPanels);
  const steel = batch("steel", cube, painted);
  batch("round", tube, painted);
  batch("shade", shade, painted);
  batch("glass", cube, surface);
  batch("light", tube, luminous);
  batch("paper", paper, printed);
  batch("rubber", tire, rubber);
  const serviceTools = buildServiceTools(cube, tube, painted);
  if (show("jack")) group.add(serviceTools["car-jack"]);
  if (show("crane")) group.add(serviceTools["engine-crane"]);
  // Keep the original batches, meshes and materials on every edit. Only the
  // instance matrices of changed furnishings are uploaded to the GPU.
  const transforms = new Map<GaragePropId, Matrix4>();
  const worldMatrix = new Matrix4();
  let previous: GarageRoomLayout | undefined;
  return {
    group,
    apply(layout: GarageRoomLayout) {
      const changed = new Set<GaragePropId>();
      for (const id of GARAGE_PROP_IDS) {
        const pose = layout[id], before = previous?.[id];
        if (before && before.x === pose.x && before.z === pose.z && before.yaw === pose.yaw) continue;
        changed.add(id);
        transforms.set(id, new Matrix4().makeRotationY(pose.yaw).setPosition(pose.x, 0, pose.z));
        const tool = id === "jack" ? serviceTools["car-jack"] : id === "crane" ? serviceTools["engine-crane"] : undefined;
        if (tool) {
          tool.position.set(pose.x, 0, pose.z);
          tool.rotation.y = pose.yaw;
          tool.updateMatrix();
          tool.matrixWorldNeedsUpdate = true;
        }
      }
      for (const { mesh, instances } of batches) {
        let updated = false;
        instances.forEach(({ owner: id, matrix }, i) => {
          if (!changed.has(id)) return;
          mesh.setMatrixAt(i, worldMatrix.multiplyMatrices(transforms.get(id)!, matrix));
          updated = true;
        });
        if (updated) {
          mesh.instanceMatrix.needsUpdate = true;
          // Hidden fallback locker instances must be in the culling sphere too.
          const count = mesh.count;
          mesh.count = instances.length;
          mesh.computeBoundingSphere();
          mesh.count = count;
        }
      }
      previous = layout;
    },
    showFallback(name: EvaluationProp, visible: boolean) {
      if (name === "cabinet") steel.count = fixedSteelCount + (visible ? lockerCount : 0);
      else serviceTools[name].visible = visible;
    },
    dispose() {
      for (const tool of Object.values(serviceTools)) tool.geometry.dispose();
      for (const mesh of meshes) mesh.dispose();
      for (const geometry of [cube, tube, shade, paper, tire]) geometry.dispose();
      for (const material of [painted, surface, printed, luminous, rubber]) material.dispose();
      map.dispose();
    },
  };
}
