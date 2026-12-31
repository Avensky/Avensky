import {
  Box3, BoxGeometry, BufferGeometry, CylinderGeometry, Group, LatheGeometry, Mesh,
  MeshStandardMaterial, TorusGeometry, Vector2, Vector3, type Object3D,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { factoryAxles, camaroCenter } from "./factoryWheelFit.ts";
import { fitsFlaps, type FlapModel, type TrailKit } from "../cosmetics/hoodOptions.ts";
import type { WrxRallyChoice } from "../cosmetics/wrxRallyChoice.ts";

function bounds(root: Object3D, name: string) {
  const mesh = root.getObjectByName(name);
  if (!(mesh instanceof Mesh)) return;
  const local = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const points = mesh.geometry.getAttribute("position");
  const box = new Box3(), point = new Vector3();
  for (let i = 0; i < points.count; ++i) box.expandByPoint(point.fromBufferAttribute(points, i).applyMatrix4(local));
  if (!box.isEmpty() && Number.isFinite(box.getSize(point).length())) return { mesh, box };
}

const finishes = {
  graphite: { color: 0x202936, roughness: .43, metalness: .35 },
  alloy: { color: 0xb9c7d1, roughness: .23, metalness: .81 },
  gold: { color: 0xe7ad43, roughness: .32, metalness: .54 },
  rubber: { color: 0x151821, roughness: .82 },
  teal: { color: 0x10c7bb, roughness: .48 },
  optic: { color: 0xabc8df, roughness: .23, metalness: .38, emissive: 0xfff2cf },
};
type Finish = keyof typeof finishes;
type Add = (finish: Finish, geometry: BufferGeometry) => void;

// Four driving lights on a shallow cross rail. Keep the intake, grille,
// headlamp covers and their original light draws completely independent.
function lightPod(hood: Box3, add: Add) {
  const center = hood.getCenter(new Vector3()).x;
  const z = hood.max.z - .145, y = hood.max.y - .068;
  for (const side of [-1, 1]) {
    const x = center + side * .27;
    add("graphite", new RoundedBoxGeometry(.09, .085, .15, 1, .012).rotateX(.26).translate(x, y-.08, z));
    add("alloy", new BoxGeometry(.1,.009,.11).translate(x,y-.05,z));
    for (const dx of [-.034,.034]) {
      add("gold", new CylinderGeometry(.008,.008,.012,6).translate(x+dx,y-.044,z+.035));
    }
  }
  add("graphite", new RoundedBoxGeometry(.846,.048,.112,2,.018).translate(center,y-.032,z));
  for (const lane of [-3,-1,1,3]) {
    const outer = Math.abs(lane) === 3;
    const x = center + lane * .107, h = y + (outer ? .078 : .087);
    const angle = outer ? .14 * Math.sign(lane) : 0;
    const place = (g: BufferGeometry) => g.rotateY(angle).translate(x,h,z);
    const barrel = (r: number, back: number, length: number, offset: number) =>
      place(new CylinderGeometry(r, back, length, 32).rotateX(Math.PI / 2).translate(0,0,offset));
    add("graphite", barrel(.101,.075,.145,0));
    add("graphite", barrel(.098,.102,.016,.074));
    add("gold", place(new TorusGeometry(.094,.004,6,32).translate(0,0,.082)));
    add("alloy", place(new TorusGeometry(.085,.005,6,32).translate(0,0,.083)));
    // A convex lens with a separate projector and retaining ring.
    const lens = new LatheGeometry([new Vector2(.083,.082), new Vector2(.053,.093), new Vector2(0,.096)],32);
    add("optic", place(lens.rotateX(Math.PI / 2)));
    add("alloy", place(new TorusGeometry(.032,.003,5,24).translate(0,0,.095)));
    add("optic", barrel(.027,.031,.008,.097));
  }
}

// Clamp to the rear edge of the sill and lower return of the rear bumper.
// Rake the rubber away from the tire so compression never pulls it forward.
function mudFlaps(sill: Box3, bumper: Box3, add: Add) {
  for (const front of [true,false]) {
    const mount = front ? sill : bumper;
    const top = mount.min.y + (front ? .02 : .043);
    const z = mount.max.z - (front ? .045 : .245);
    const height = top - .127;
    for (const sign of [-1,1]) {
      const edge = sign < 0 ? mount.min.x : mount.max.x;
      const x = edge - sign * .106;
      flapAt(x,top,z,height,sign,add);
    }
  }
}

function flapAt(x:number,top:number,z:number,height:number,sign:number,add:Add) {
  const flap = (g: BufferGeometry) => g.rotateX(.15).translate(x,top,z);
  add("rubber", flap(new RoundedBoxGeometry(.299,height,.012,1,.005).translate(0,-height/2,0)));
  add("graphite", flap(new BoxGeometry(.298,.027,.025).translate(0,-.009,0)));
  for (const dx of [-.113,0,.113]) {
    add("alloy", flap(new CylinderGeometry(.006,.006,.029,6).rotateX(Math.PI/2).translate(dx,-.009,0)));
  }
  for (const offset of [0,.026]) {
    add("teal", flap(new BoxGeometry(.015,.044,.003).rotateZ(-sign*.47)
      .translate(sign*(.101-offset),-height+.036,-.0065)));
  }
}

// Neutral wheel centres from the installed garage survey, in metres.
// Socket cars remove their wheel nodes before drawing the moving shell.
// Use the identical frame in the garage and on the road.
type Fit = { y:number; radius:number; center?:number; axles?:readonly [number,number,number] };
const trailAxles: Record<FlapModel, Fit> = {
  // The truck and SUV tuples give half track, front Z and rear Z.
  sierra:      {y:-.6928, radius:.4305, axles:[.8665,2.0058,-1.703]},
  fortuner:    {y:-.6060, radius:.3725, axles:[.7715,1.4004,-1.350]},
  landcruiser: {y:-.5570, radius:.4134, axles:[.8436,1.5262,-1.327]},
  cx30:        {y:-.5044, radius:.3407, axles:[.8125,1.2449,-1.374]},
  // These four share their axle anchors with factory wheel fit.
  brz:         {y:.3274, radius:.3275},
  camaro:      {y:.3633, radius:.3617, center:camaroCenter},
  skyline34:   {y:-.368, radius:.3234},
  ae86:        {y:.265, radius:.265, center:-.02925},
};
export function mountRoadFlaps(root:Object3D,model:string) {
  if (!fitsFlaps(model)) return;
  const {center=0,y,radius,axles} = trailAxles[model];
  const stock = factoryAxles.get(model);
  if (!stock && !axles) return;
  const hubs = (["front","rear"] as const).flatMap(end => {
    const x = stock ? stock[end].track/2 : axles![0];
    const z = stock ? stock[end].z : axles![end === "front" ? 1 : 2];
    return [-1,1].map(side=>({definition:{center:[center+side*x,y,z]}}));
  });
  return mountAxleFlaps(root,hubs,radius);
}

export function mountAxleFlaps(root:Object3D, hubs:readonly {definition:{center:readonly number[]}}[], radius:number) {
  if (hubs.length !== 4 || !(radius >= .24 && radius <= .48)) return;
  return assembleHardware(root,add=>{
    for (const {definition:{center:[x,y,z]}} of hubs) {
      // Clear the steered tire's swept radius plus the outboard bracket.
      const behind = (z>0 ? Math.hypot(radius,.15) : radius)+.043;
      flapAt(x,y-.02,z-behind,radius-.122,Math.sign(x),add);
    }
  });
}

// Preserve the two factory uprights. The wider foil seats across their
// upper tabs. Its short return and end fences stay inside the body envelope.
function rallyWing(fins: Box3, add: Add) {
  const center = fins.getCenter(new Vector3());
  const y = fins.max.y + .009, z = center.z - .091;
  const span = (fins.max.x - fins.min.x) * 1.27;
  add("graphite", new RoundedBoxGeometry(span,.042,.242,2,.018).rotateX(.085).translate(center.x,y,z));
  add("gold", new BoxGeometry(span-.018,.027,.009).rotateX(.22).translate(center.x,y+.038,z-.111));
  for (const side of [-1,1]) {
    const x = center.x + side * span/2;
    add("graphite", new RoundedBoxGeometry(.016,.134,.296,1,.007).rotateX(.13).translate(x,y,z));
    for (const dz of [0,.043]) {
      add("teal", new BoxGeometry(.004,.097,.022).rotateX(.55).translate(x+side*.008,y,z-.075+dz));
    }
  }
}

type Hardware = Pick<WrxRallyChoice, "lamps" | "flaps" | "spoiler">;
export function mountRallyHardware(root: Object3D, choice: Hardware) {
  const { lamps, flaps, spoiler } = choice;
  if (!lamps && !flaps && !spoiler) return;
  root.updateWorldMatrix(true,true);
  const hood = lamps && bounds(root, "Plane090");
  const sill = flaps && bounds(root, "Door_Bottom");
  const bumper = flaps && bounds(root, "Plane123");
  const fins = spoiler && bounds(root, "Rear_Spoiler_Fins");
  const stock = spoiler && bounds(root, "Rear_Spoiler_Top");
  if ((lamps && !hood) || (flaps && (!sill || !bumper)) || (spoiler && (!fins || !stock))) return;
  return assembleHardware(root, add => {
    if (hood) lightPod(hood.box, add);
    if (sill && bumper) mudFlaps(sill.box, bumper.box, add);
    if (fins) rallyWing(fins.box, add);
  }, stock || undefined);
}

function assembleHardware(root: Object3D, draw: (add: Add) => void, stock?: { mesh: Mesh }) {
  const kit = new Group();
  kit.name = "Avensky Rally hardware";
  const batches = new Map<Finish, BufferGeometry[]>();
  const add: Add = (finish, shape) => {
    const parts = batches.get(finish) ?? [];
    if (shape.index) {
      parts.push(shape.toNonIndexed());
      shape.dispose();
    } else parts.push(shape);
    batches.set(finish, parts);
  };
  draw(add);
  // One draw per finish, shared across the four lamps and all accessories.
  const pieces: Mesh<BufferGeometry, MeshStandardMaterial>[] = [];
  let lens: MeshStandardMaterial | undefined;
  for (const [finish, shapes] of batches) {
    const geometry = mergeGeometries(shapes);
    shapes.forEach(shape => shape.dispose());
    const material = new MeshStandardMaterial({ ...finishes[finish], name: "Rally " + finish });
    if (finish === "optic") lens = material;
    const piece = new Mesh(geometry, material);
    piece.name = material.name;
    pieces.push(piece);
    kit.add(piece);
  }
  const visible = stock ? stock.mesh.visible : false;
  if (stock) stock.mesh.visible = false;
  root.add(kit);
  return {
    group: kit,
    setLights(on: boolean) {
      if (lens) lens.emissiveIntensity = on ? 1.4 : 0;
    },
    dispose() {
      kit.removeFromParent();
      if (stock) stock.mesh.visible = visible;
      for (const mesh of pieces.splice(0)) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
  };
}

// Fit the WRX rail to two supported feet, in the hood's neutral frame.
// Keep the same housing on every car and shrink it on short, narrow hoods.
export function mountTrailLights(root: Object3D, choice: TrailKit, center: number, middle: number,
  length: number, sign: number, height: (x:number,z:number)=>number|undefined,
  vents = false) {
  if (choice === "factory") return;
  const desert = choice === "baja";
  for (const scale of (desert ? [1,.85,.72] : [.8,.68])) {
    for (const fraction of [.27,.21,.32,.14,.05]) {
      const z = middle + sign*length*fraction;
      if (vents && length*fraction < .225) continue;
      const feet:number[] = [];
      for (const side of [-1,1]) {
        const x = center + side*.27*scale;
        for (const dx of [-.032,.032]) for (const dz of [-.045,.045]) {
          const y = height(x+dx*scale,z+dz*scale);
          if (y !== undefined && Number.isFinite(y)) feet.push(y);
        }
      }
      if (feet.length !== 8 || Math.max(...feet)-Math.min(...feet) > .042*scale) continue;
      const y = Math.min(...feet)+.118*scale;
      const crown = height(center,z);
      if (crown == null || crown > y-.06*scale) continue;
      const rail = assembleHardware(root, add => {
        // Local origin is the centre of the cross rail.
        lightPod(new Box3(new Vector3(-.5,0,0),new Vector3(.5,.068,.145)), add);
        if (desert) {
          for (const x of [-.414,.414]) {
            add("graphite",new CylinderGeometry(.011,.011,.233,12).translate(x,.084,.046));
          }
          add("gold",new CylinderGeometry(.011,.011,.85,12).rotateZ(Math.PI/2).translate(0,.2,.046));
          for (const x of [-.214,0,.214]) {
            add("graphite",new CylinderGeometry(.006,.006,.229,10).translate(x,.084,.046));
          }
        }
      });
      rail.group.position.set(center,y,z);
      rail.group.scale.setScalar(scale);
      if (sign < 0) rail.group.rotation.y = Math.PI;
      rail.setLights(true);
      return rail;
    }
  }
}
