import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, LinearFilter,
  Matrix4, Mesh, MeshBasicMaterial, Raycaster, SRGBColorSpace, Vector3, type Object3D } from "three";
import type { VehicleTelemetry } from "../../store/telemetry/vehicleTelemetryStore";

// Measured on the pinned archive A80 interior, in its unscaled source frame.
// The small original dial islands define the centers; the enlarged faces
// follow actual dash triangles instead of floating on a flat cross-car panel.
const centers = [-.3216, -.2104] as const;
const y = .6541, radius = .024, segments = 32, rings = 3, gap = .0015;
const forward = new Vector3(0, 0, 1);

export function supra98DialGeometry(root: Object3D) {
  const dash = root.getObjectByName("int");
  if (!(dash instanceof Mesh) || Array.isArray(dash.material) ||
      dash.material.name !== "Toyota_Supra_Interior" ||
      dash.geometry.attributes.position.count !== 62071 || dash.geometry.index?.count !== 310464) return;
  root.updateWorldMatrix(true, true);
  const local = new Matrix4().copy(root.matrixWorld).invert().multiply(dash.matrixWorld);
  const points = dash.geometry.attributes.position, index = dash.geometry.index;
  const transformed = new Float32Array(points.count * 3), point = new Vector3();
  for (let i=0;i<points.count;i++) point.fromBufferAttribute(points,i).applyMatrix4(local).toArray(transformed,i*3);
  // Restrict ray tests to source triangles in the measured dashboard window.
  // No global GLB material/geometry is edited, and no full-mesh per-ray scan.
  const triangles: number[]=[];
  for (let i=0;i<index.count;i+=3) {
    const a=index.getX(i)*3,b=index.getX(i+1)*3,c=index.getX(i+2)*3;
    const xs=[transformed[a],transformed[b],transformed[c]], ys=[transformed[a+1],transformed[b+1],transformed[c+1]],
      zs=[transformed[a+2],transformed[b+2],transformed[c+2]];
    if (Math.max(...xs)<centers[0]-radius || Math.min(...xs)>centers[1]+radius ||
        Math.max(...ys)<y-radius || Math.min(...ys)>y+radius || Math.max(...zs)<.28 || Math.min(...zs)>.40) continue;
    for (const j of [a,b,c]) triangles.push(transformed[j],transformed[j+1],transformed[j+2]);
  }
  if (!triangles.length) return;
  const proxyGeometry=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(triangles,3));
  const proxyMaterial = new MeshBasicMaterial({ side: DoubleSide });
  const proxy = new Mesh(proxyGeometry, proxyMaterial);
  const ray = new Raycaster(), origin = new Vector3();
  const faces: BufferGeometry[] = [];
  try {
    for (const x of centers) {
      const positions: number[] = [], uv: number[] = [], triangles: number[] = [];
      const vertex = (dx: number, dy: number) => {
        ray.set(origin.set(x + dx, y + dy, .26), forward);
        const hit = ray.intersectObject(proxy, false).find(h => h.point.z >= .28 && h.point.z <= .40);
        if (!hit) return false;
        positions.push(x + dx, y + dy, hit.point.z - gap);
        // The driver's view points along +Z, so screen-right is -X.
        uv.push(.5 - dx / (2 * radius), .5 + dy / (2 * radius));
        return true;
      };
      if (!vertex(0, 0)) return;
      for (let ring = 1; ring <= rings; ring++) {
        for (let i = 0; i < segments; i++) {
          const angle = 2 * Math.PI * i / segments, r = radius * ring / rings;
          if (!vertex(r * Math.cos(angle), r * Math.sin(angle))) return;
          const next = (i + 1) % segments, a = 1 + (ring - 1) * segments + i,
            b = 1 + (ring - 1) * segments + next;
          if (ring === 1) triangles.push(0,b,a);
          else triangles.push(a-segments,b,a,b-segments,b,a-segments);
        }
      }
      const face = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(positions,3))
        .setAttribute("uv",new Float32BufferAttribute(uv,2)).setIndex(triangles);
      face.computeBoundingSphere();
      faces.push(face);
    }
    return faces;
  } finally {
    proxyMaterial.dispose();proxyGeometry.dispose();
    if (faces.length !== centers.length) faces.forEach(face=>face.dispose());
  }
}

export function supra98Readings(data?: Pick<VehicleTelemetry,"signal"|"vehicleId"|"speedKph"|"rpm">) {
  if (data?.signal !== "live" || data.vehicleId.toLowerCase() !== "stage-supra-1998")
    return [null,null] as const;
  const number = (value: number | null, scale: number) =>
    value !== null && Number.isFinite(value) && value >= 0 ? Math.round(value * scale) : null;
  return [number(data.speedKph,.621371192), number(data.rpm,1)] as const;
}

const descriptors = [{ label:"MPH", max:120, step:20 }, { label:"RPM", max:9000, step:1000 }] as const;
function dialTexture(canvas: HTMLCanvasElement, index: number) {
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) return;
  const ctx: CanvasRenderingContext2D = context;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  const { label, max, step } = descriptors[index];
  function paint(value: number | null) {
    ctx.clearRect(0,0,256,256);
    ctx.fillStyle="#171b20"; ctx.beginPath(); ctx.arc(128,128,127,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle="#9aabb4"; ctx.lineWidth=5; ctx.beginPath(); ctx.arc(128,128,121,0,Math.PI*2); ctx.stroke();
    const angle=(v: number)=>Math.PI*.75+Math.PI*1.5*v/max;
    ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.font="bold 19px sans-serif";
    for (let v=0;v<=max;v+=step) {
      const a=angle(v), c=Math.cos(a), s=Math.sin(a);
      ctx.strokeStyle=index===1&&v>=7000?"#f36f59":"#e3edf2";
      ctx.lineWidth=4; ctx.beginPath(); ctx.moveTo(128+c*109,128+s*109);
      ctx.lineTo(128+c*95,128+s*95); ctx.stroke();
      ctx.fillStyle=ctx.strokeStyle; ctx.fillText(String(index===1?v/1000:v),128+c*76,128+s*76);
    }
    ctx.fillStyle="#e3edf2"; ctx.font="bold 22px sans-serif"; ctx.fillText(label,128,165);
    ctx.font="bold 21px monospace"; ctx.fillStyle=value===null?"#9aabb4":"#fff";
    ctx.fillText(value===null?"—":String(value),128,198);
    if (value !== null) {
      const a=angle(Math.min(max,value));
      ctx.strokeStyle="#ff705d";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(128,128);
      ctx.lineTo(128+Math.cos(a)*92,128+Math.sin(a)*92);ctx.stroke();
      ctx.fillStyle="#ccd8dd";ctx.beginPath();ctx.arc(128,128,7,0,Math.PI*2);ctx.fill();
    }
    texture.needsUpdate=true;
  }
  paint(null);
  return { texture, paint };
}

export function mountSupra98Instruments(root: Object3D) {
  const faces=supra98DialGeometry(root);
  if (!faces) return;
  const gauges: {mesh: Mesh; texture: CanvasTexture; paint:(value:number|null)=>void}[]=[];
  for (let i=0;i<faces.length;i++) {
    const dial=dialTexture(document.createElement("canvas"),i);
    if (!dial) {
      for (const gauge of gauges) { gauge.mesh.removeFromParent(); (gauge.mesh.material as MeshBasicMaterial).dispose(); gauge.texture.dispose(); }
      faces.forEach(face=>face.dispose());
      return;
    }
    const mesh=new Mesh(faces[i],new MeshBasicMaterial({ map:dial.texture, side:DoubleSide, toneMapped:false }));
    mesh.name="supra98-"+descriptors[i].label+"-dial";
    root.add(mesh);gauges.push({mesh,...dial});
  }
  let previous: readonly (number|null)[]=[null,null], last=-Infinity;
  return {
    update(data: VehicleTelemetry | undefined, elapsed: number) {
      const next=supra98Readings(data);
      // Clear stale values immediately; throttle ordinary texture updates.
      const lost=next.some((v,i)=>v===null&&previous[i]!==null);
      if (!lost && elapsed-last<.08) return;
      if (next.every((v,i)=>v===previous[i])) return;
      next.forEach((v,i)=>{if(v!==previous[i])gauges[i].paint(v);});
      previous=next;last=elapsed;
    },
    dispose() {
      for (const {mesh,texture} of gauges) {mesh.removeFromParent();mesh.geometry.dispose();(mesh.material as MeshBasicMaterial).dispose();texture.dispose();}
    }
  };
}
