import { Color, Mesh, MeshStandardMaterial, type Object3D, type Texture } from "three";
import { garageWrap } from "./garageStyles.ts";
import { acquireGaragePrint } from "./garageWrap.ts";
import { normalizePanelPaint, supportsPanelPaint, type Panel, type PanelPaint } from "./panelPaint.ts";
import type { HeroAppearance } from "./heroLoadouts.ts";

// Use the unhinged GLB's vertex coordinates. They stay with the panel when
// the opening animation rotates it. Never project onto nearby lamps or glass.
export function panelSurface(mesh: Mesh, model: string): Panel | "both" | undefined {
  if (!(mesh.material instanceof MeshStandardMaterial)) return;
  const slot = mesh.material.name;
  if (model === "camaro" && slot === "ext.001") {
    if (mesh.name === "HOOD_2") return "hood";
    if (mesh.name === "TRUNK_WING") return "trunk";
  }
  if (model === "brz" && slot === "body") {
    if (mesh.name === "HOOD") return "hood";
    if (/^TRUNK(?:_03|_SPOILER)?$/.test(mesh.name)) return "trunk";
  }
  // The AE86 panels are two disjoint islands in a single indexed body.
  // The workshop's door split changes the index but retains the vertex IDs.
  if (model === "ae86" && slot === "Primary.002" && mesh.geometry.index) {
    const p = mesh.geometry.getAttribute("position");
    if (p?.count === 16176 && Math.abs(p.getX(0) - .053304) < .0001 &&
        Math.abs(p.getZ(0) + 2.027845) < .0001) return "both";
  }
}

const coords = {
  camaro: "vec3(position.x + .0229, position.y, position.z)",
  brz: "vec3(-position.x, position.y, -position.z - .0391)",
  ae86: "vec3(position.x + .0295, position.y, position.z)",
};
// Centre along Z, half width of the design, printable length and minimum
// height for ink. The full panel below the stripes still gets the base coat.
const frames = {
  camaro: { hood:[1.454,.68,1.27,.80], trunk:[-2.08,.64,.55,1.022] },
  brz: { hood:[1.373,.61,1.10,.62], trunk:[-1.75,.54,.43,.795] },
  ae86: { hood:[1.329,.60,1.12,.61], trunk:[-1.90,.56,.215,.81] },
};
const designIndex: Record<string, number> = {factory:0, heritage:1, rally:2, center:3, stinger:4};

// The Camaro 50 stripe follows the orange outline measured on the factory
// atlas. Reconstruct it in panel coordinates so it can take another color,
// survive mipmapping and fit a shorter hood without copying an atlas.
const artwork = `
  varying vec3 avPanelPoint;
  varying float avPanelSide;
  float avBand(float d, float halfWidth, float edge) {
    return 1.0 - smoothstep(halfWidth - edge, halfWidth + edge, abs(d));
  }
  vec3 avFinish(vec4 frame, float side, vec3 base, vec3 accent, float design, sampler2D image) {
    float x = avPanelPoint.x / frame.y;
    float d = abs(x);
    float t = .5 - side * (avPanelPoint.z - frame.x) / frame.z;
    float aa = max(fwidth(x) * .7, .001);
    float edge = max(fwidth(t), .001);
    if (design == 0.0 || avPanelPoint.y < frame.w) return base;
    if (design == 5.0) {
      // Reframe the centre art of the transparent door print, with a
      // soft border inside the paint. Keep the original image aspect.
      float width = min(frame.y * 4.0, frame.z * 5.6);
      vec2 uv = vec2(.5 + side * avPanelPoint.x / width,
                     .44 + (t - .5) * frame.z * (2048.0 / 573.0) / width);
      vec4 ink = texture2D(image,uv);
      float fade = avBand(uv.x-.5,.195,.024) * avBand(uv.y-.45,.30,.032);
      return mix(base,ink.rgb,ink.a * fade);
    }
    float mask;
    if (design == 1.0) {
      float outer = .48, inner = .42;
      if (side > 0.0) {
        outer = .39 + .19 * smoothstep(.075,.22,t) - .125 * smoothstep(.22,.94,t);
        inner = outer - .035 - .095 * (1.0 - smoothstep(.15,.255,t))
                - .079 * smoothstep(.54,.61,t) * (1.0 - smoothstep(.61,.93,t));
        inner = max(inner,.34);
      }
      mask = avBand(d-(outer+inner)*.5,(outer-inner)*.5,aa);
      mask *= avBand(t-.5,side > 0.0 ? .426 : .48,edge);
      base = mix(base,vec3(.0212),avBand(d,.34,aa) * avBand(t-.5,.45,edge));
    } else if (design == 2.0) {
      mask = max(avBand(d-.224,.16,aa), avBand(d-.421,.011,aa));
    } else {
      float width = design == 3.0 ? .29 : mix(.045,.465,smoothstep(.02,.94,t));
      mask = max(avBand(d,width,aa),avBand(d-width-.042,.012,aa));
    }
    return mix(base,accent,mask);
  }
`;

function makeLayer(panel: Panel, invalidate?: () => void) {
  const color = { value:new Color() }, accent = { value:new Color() };
  const design = { value:0 }, image = { value:null as Texture | null };
  let handle: ReturnType<typeof acquireGaragePrint> | undefined;
  let art: string | undefined;
  let ready = Promise.resolve(true);
  function update(style: Required<PanelPaint>, body: string | undefined) {
    const id = style[`${panel}Art`], tint = style[`${panel}Accent`], base = style[`${panel}Color`];
    // A negative sentinel lets the shader inherit the actual material,
    // including factory colors supplied by the GLB rather than a swatch.
    if (base === "factory" && !body) color.value.setRGB(-1,-1,-1);
    else color.value.set(base === "factory" ? body! : base);
    accent.value.set(tint === "factory" ? id === "heritage" ? "#ef7023" : "#20232a" : tint);
    if (art === id) return ready;
    art = id;
    handle?.release();
    handle = undefined;
    image.value = null;
    design.value = designIndex[id] ?? 0;
    const wrap = garageWrap(id);
    if (!wrap) return ready = Promise.resolve(true);
    const request = handle = acquireGaragePrint(wrap.url);
    return ready = request.image.then(texture => {
      if (handle !== request) return false;
      image.value = texture;
      design.value = 5;
      invalidate?.();
      return true;
    }, () => false);
  }
  return { color, accent, design, image, update, dispose() {
    handle?.release();
    handle = undefined;
    image.value = null;
  }};
}

// Install before the separate side print. A material clone isolates the hood
// and trunk from other meshes using the same atlas. No geometry or draw calls
// are added and successive swatch edits only change uniforms.
export function mountPanelPaint(root: Object3D, model: string, invalidate?: () => void) {
  if (!supportsPanelPaint(model)) return;
  const car = model as keyof typeof frames;
  const layers = {hood:makeLayer("hood",invalidate), trunk:makeLayer("trunk",invalidate)};
  const release: Array<() => void> = [];
  const present = new Set<Panel>();
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const role = panelSurface(mesh,car);
    if (!role) return;
    const source: MeshStandardMaterial = mesh.material;
    const paint = source.clone();
    // These two shells contain the Camaro's baked stripes. Other meshes
    // retain the atlas, including badges, tail lamps and grille.
    if (car === "camaro") paint.map = null;
    const key = source.customProgramCacheKey(), previous = source.onBeforeCompile;
    const panels: Panel[] = role === "both" ? ["hood","trunk"] : [role];
    paint.customProgramCacheKey = () => key + "|deck-paint-1-" + car + "-" + role;
    paint.onBeforeCompile = function(shader, renderer) {
      previous.call(this, shader, renderer);
      const side = role === "both" ? `
        avPanelSide = gl_VertexID >= 12908 && gl_VertexID <= 14539 ? 1.0 :
          gl_VertexID >= 14865 && gl_VertexID <= 15667 ? -1.0 : 0.0;`
        : "avPanelSide = " + (role === "hood" ? "1.0;" : "-1.0;");
      shader.vertexShader = "varying vec3 avPanelPoint; varying float avPanelSide;\n" +
        shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\navPanelPoint = " + coords[car] + ";\n" + side);
      let declarations = "", calls = "";
      for (const panel of panels) {
        const name = "av" + panel;
        const layer = layers[panel];
        shader.uniforms[name+"Color"] = layer.color;
        shader.uniforms[name+"Accent"] = layer.accent;
        shader.uniforms[name+"Design"] = layer.design;
        shader.uniforms[name+"Image"] = layer.image;
        shader.uniforms[name+"Frame"] = {value:frames[car][panel]};
        declarations += `uniform vec3 ${name}Color, ${name}Accent;
          uniform float ${name}Design; uniform sampler2D ${name}Image; uniform vec4 ${name}Frame;\n`;
        const sign = panel === "hood" ? "1.0" : "-1.0";
        calls += `if (avPanelSide * ${sign} > .5)
          diffuseColor.rgb = avFinish(${name}Frame, ${sign}, ${name}Color.r < 0.0 ? diffuse : ${name}Color, ${name}Accent, ${name}Design, ${name}Image);\n`;
      }
      shader.fragmentShader = declarations + artwork + shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>", calls + "#include <roughnessmap_fragment>");
    };
    mesh.material = paint;
    panels.forEach(panel => present.add(panel));
    release.push(() => {
      if (mesh.material === paint) mesh.material = source;
      paint.dispose();
    });
  });
  return {
    update(appearance?: HeroAppearance) {
      const style = normalizePanelPaint(appearance);
      const body = appearance?.body && /^#[\da-f]{6}$/i.test(appearance.body) ? appearance.body :
        car === "camaro" ? "#1f1f1f" : undefined;
      return Promise.all([...present].map(panel => layers[panel].update(style, body))).then(results => results.every(Boolean));
    },
    dispose() {
      for (const restore of release.splice(0)) restore();
      layers.hood.dispose();
      layers.trunk.dispose();
    },
  };
}
