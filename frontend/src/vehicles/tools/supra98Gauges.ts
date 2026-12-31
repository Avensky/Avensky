import { CanvasTexture, CircleGeometry, Matrix4, Mesh, SRGBColorSpace, type Object3D, type WebGLProgramParametersWithUniforms } from "three";

// Unpowered print only. Needles, counters and telltales belong to the live cockpit.
// Centers/radii come from the five UV islands of the archive's 'int' primitive.
let print: CanvasTexture | undefined;
function dialAtlas() {
  if (print || typeof document === "undefined") return print;
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 288;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const bone = "#f6f3e5", mint = "#8ce1d1", copper = "#ff8556";
  ctx.fillStyle = "#10161c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const face = (u: number, v: number, radius: number, unit: string, step = 0, ends = "") => {
    ctx.save();
    ctx.translate(u * canvas.width, (v - .10) * canvas.width);
    const scale = radius * canvas.width / 100;
    ctx.scale(scale, scale);
    const tach = step === 1;
    const ticks = tach ? 5 : step ? 4 : 3;
    const divisions = ticks * (step ? 9 : 4);
    const sweep = (step ? 1.5 : 1.16) * Math.PI;
    const start = -Math.PI / 2 - sweep / 2;
    const arc = (r: number, width: number, color: string, from = 0, to = 1) => {
      ctx.beginPath();
      ctx.arc(0, 0, r, start + from * sweep, start + to * sweep);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    arc(94, 2, "#818b90", 0, Math.PI * 2 / sweep);
    arc(87, 2, mint);
    if (tach) arc(86, 5, copper, 7/9);
    for (let i = 0; i <= divisions; ++i) {
      const major = i % ticks === 0;
      const angle = start + i / divisions * sweep;
      const x = Math.cos(angle), y = Math.sin(angle);
      const color = tach && i >= 7 * ticks ? copper : bone;
      const inner = major ? 71 : 78;
      ctx.strokeStyle = color;
      ctx.lineWidth = major ? 3.8 : 1.7;
      ctx.beginPath();
      ctx.moveTo(x * inner, y * inner);
      ctx.lineTo(x * 85, y * 85);
      ctx.stroke();
      if (major && (step || i === 0 || i === divisions)) {
        ctx.fillStyle = color;
        ctx.font = `bold ${tach ? 17 : step ? 14 : 22}px sans-serif`;
        ctx.fillText(step ? String(i * step / ticks) : ends[i ? 1 : 0], x * 56, y * 56, 27);
      }
    }
    ctx.fillStyle = mint;
    ctx.font = `bold ${step ? 13 : 19}px sans-serif`;
    ctx.fillText(unit, 0, step ? 27 : 44, step ? 68 : 97);
    arc(8, 3, "#68747c", 0, Math.PI * 2 / sweep);
    ctx.restore();
  };
  face(.1626, .2948, .1520, "MPH", 20);
  face(.4743, .2938, .1454, "RPM ×1000", 1);
  face(.7086, .2120, .0778, "TEMP", 0, "CH");
  face(.7086, .3781, .0808, "OIL", 0, "LH");
  face(.8849, .3786, .0783, "FUEL", 0, "EF");

  print = new CanvasTexture(canvas);
  print.name = "A80 dial print";
  print.flipY = false;
  print.colorSpace = SRGBColorSpace;
  return print;
}

// A separate live cluster supplies the material, canvas, readings and lifetime.
// Register its two display surfaces in the original recessed faces. The smaller
// temperature, oil and fuel dials keep the printed atlas in the right UV column.
const displayFaces = new Map([
  ["supra98-MPH-dial", { x: -.170977, y: .603603, z: .353768, radius: .0405 }],
  ["supra98-RPM-dial", { x: -.266963, y: .624746, z: .358187, radius: .0385 }],
]);

export function watchSupra98Cluster(root: Object3D, present: { value: boolean }) {
  const dash = root.getObjectByName("int");
  const mounted = new Map<Mesh, () => void>();
  const sync = () => {
    for (const [mesh, release] of mounted) {
      if (mesh.parent === root) continue;
      release();
      mounted.delete(mesh);
    }
    present.value = false;
    for (const mesh of root.children) {
      const face = displayFaces.get(mesh.name);
      if (!face) continue;
      present.value = true;
      if (!(mesh instanceof Mesh) || !dash || mounted.has(mesh)) continue;
      // Screen right is -X. Follow the measured face slope, leaving 0.6 mm
      // of depth clearance and a millimeter of space inside the bezel.
      dash.updateWorldMatrix(true, false);
      mesh.updateWorldMatrix(true, false);
      const local = new Matrix4().copy(mesh.matrixWorld).invert().multiply(dash.matrixWorld);
      const original = mesh.geometry;
      const fitted = new CircleGeometry(face.radius, 64)
        .rotateY(Math.PI).rotateX(Math.atan(.203))
        .translate(face.x, face.y, face.z - .0006).applyMatrix4(local);
      mesh.geometry = fitted;
      mounted.set(mesh, () => {
        if (mesh.geometry === fitted) mesh.geometry = original;
        fitted.dispose();
      });
    }
  };
  sync();
  root.addEventListener("childadded", sync);
  root.addEventListener("childremoved", sync);
  return () => {
    root.removeEventListener("childadded", sync);
    root.removeEventListener("childremoved", sync);
    for (const release of mounted.values()) release();
    mounted.clear();
  };
}

export function shadeSupra98Gauges(shader: WebGLProgramParametersWithUniforms, mounted: { value: boolean }) {
  const atlas = dialAtlas();
  if (!atlas) return;
  shader.uniforms.a80LiveCluster = mounted;
  shader.uniforms.a80Dials = { value: atlas };
  // Other cabin trim reuses these UVs. Require the recessed face plane too.
  shader.vertexShader = "varying vec3 a80Dial;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
    #include <begin_vertex>
    bool dial = uv.y > .13 && uv.y < .46 && abs(position.z - position.y * .203 - .2313) < .001;
    a80Dial = vec3(uv.x, (uv.y - .10) * (8. / 3.), dial ? 1. : 0.);`);
  shader.fragmentShader = "varying vec3 a80Dial; uniform sampler2D a80Dials; uniform bool a80LiveCluster;\n" +
    shader.fragmentShader.replace("// A80_INSTRUMENTS", `
      if (a80Dial.z > .5 && (!a80LiveCluster || a80Dial.x > .625)) {
        vec3 ink = texture2D(a80Dials, a80Dial.xy).rgb;
        diffuseColor.rgb = ink;
        totalEmissiveRadiance += ink * .32;
        roughnessFactor = .58;
        metalnessFactor = .025;
      }`);
}
