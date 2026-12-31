import { Vector4 } from "three";

// The plate's local artwork is twice as wide as it is tall. The model itself
// measures 265 × 117 mm, so a round dial needs a little extra height here.
export const dialStretch = 1.131;
export const mainHub = 10.5, auxiliaryHub = 7.5;
export const dials = {
  speed: [170, 300, 1.64],
  rpm: [512, 234, 2.03],
  auxiliary: [854, 300, 1.64],
} as const;
const positions = [
  [dials.speed, 100, 100],
  [dials.rpm, 100, 100],
  [dials.auxiliary, 121, 79],
  [dials.auxiliary, 121, 121],
] as const;

// Each blade is confined to one of four disjoint regions of the UV sheet.
// Evaluate one tapered pointer per fragment, with pixel-sized antialiasing
// on the enamel, copper edge and light pipe. Rotation only changes uniforms.
// No extra mesh, canvas upload, mip rebuild or loss of the wheel's depth test.
export const needleFragment = `
  vec2 plate = vec2(vMapUv.x, 1.0 - vMapUv.y) * vec2(1024.0, 512.0);
  plate.y /= ${dialStretch};
  vec2 pixel = fwidth(plate);
  bool smallDial = plate.x >= 704.0;
  vec4 blade = smallDial ? (plate.y < 300.0 ? brzNeedles[2] : brzNeedles[3])
                         : (plate.x < 320.0 ? brzNeedles[0] : brzNeedles[1]);
  vec2 p = plate - blade.xy;
  float along = dot(p, blade.zw);
  float across = abs(dot(p, vec2(-blade.w, blade.z)));
  float base = smallDial ? ${auxiliaryHub} : ${mainHub};
  float tip = smallDial ? 60.0 : (plate.x < 320.0 ? 51.0 : 90.0);
  float aa = max(0.001, 0.55 * dot(pixel, abs(blade.zw)));
  if (along > base - 1.0 - aa && along < tip + 1.0 + aa && across < 3.2 + aa) {
    float halfBlade = mix(smallDial ? 1.65 : 2.4, 0.7, (along-base) / (tip-base));
    float ends = max(base - along, along - tip);
    float edge = max(ends, across - halfBlade);
    float copper = 1.0 - smoothstep(0.7 - aa, 0.7 + aa, edge);
    float red = 1.0 - smoothstep(-aa, aa, edge);
    float core = 1.0 - smoothstep(-aa, aa, max(ends, across - (smallDial ? 0.4 : 0.6)));
    // These are the linear-light equivalents of the CSS pointer colors.
    vec3 lit = mix(vec3(0.102, 0.005, 0.004), vec3(1.0, 0.058, 0.017), red);
    lit = mix(lit, vec3(1.0, 0.445, 0.112), core);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(lit * diffuse, 1.0)).rgb, copper);
  }`;

export function prepareNeedles() {
  const vectors = positions.map(([[cx, cy, scale], x, y]) =>
    new Vector4(cx + (x - 100) * scale, cy / dialStretch + (y - 100) * scale, 0, 0));
  const angles: (number | null)[] = [null, null, null, null];
  let revision = 0;
  return {
    uniform: { value: vectors },
    get revision() { return revision; },
    set(index: number, angle: number | null) {
      if (angles[index] === angle) return;
      angles[index] = angle;
      const blade = vectors[index], scale = positions[index][0][2];
      blade.z = angle === null ? 0 : Math.cos(angle) / scale;
      blade.w = angle === null ? 0 : Math.sin(angle) / scale;
      revision++;
    },
    // The optional native-resolution CSS face uses the same pivots and
    // directions. Only composite when it is requested and has changed.
    paint(ctx: CanvasRenderingContext2D) {
      const density = ctx.canvas.width / 1024;
      for (let i = 0; i < vectors.length; i++) {
        if (angles[i] === null) continue;
        const blade = vectors[i], scale = positions[i][0][2], small = i > 1;
        const dx = blade.z * scale, dy = blade.w * scale;
        const half = small ? 1.65 : 2.4, hub = small ? auxiliaryHub : mainHub, tip = small ? 60 : i === 0 ? 51 : 90;
        ctx.setTransform(scale * density, 0, 0, scale * density * dialStretch,
          blade.x * density, blade.y * density * dialStretch);
        ctx.beginPath();
        ctx.moveTo(tip * dx - .7 * dy, tip * dy + .7 * dx);
        ctx.lineTo(tip * dx + .7 * dy, tip * dy - .7 * dx);
        ctx.lineTo(hub * dx + half * dy, hub * dy - half * dx);
        ctx.lineTo(hub * dx - half * dy, hub * dy + half * dx);
        ctx.closePath();
        ctx.strokeStyle = "#5a100d"; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.fillStyle = "#ff4423"; ctx.fill();
        ctx.beginPath(); ctx.moveTo(hub * dx, hub * dy); ctx.lineTo((tip - 1) * dx, (tip - 1) * dy);
        ctx.lineWidth = small ? .8 : 1.2; ctx.strokeStyle = "#ffb25e"; ctx.stroke();
      }
      ctx.resetTransform();
    },
  };
}
