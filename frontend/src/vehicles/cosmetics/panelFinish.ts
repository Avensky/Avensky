import { timecarMoldingSource } from "../tools/timecarMolding.ts";
import { mountBodyKit } from "./mountBodyKit.ts";
import { mountHood } from "./hoodFit.ts";
import { mountRoadFlaps } from "../tools/wrxRally.ts";
import { fitsHood, trailFor } from "./hoodOptions.ts";
import { mountWeave } from "./carbonWeave.ts";
import { cropIndex, cropShader, printFrame } from "./printCrop.ts";
import { mountPartPaint } from "./partFinish.ts";
import { fitSierraCab } from "./sierraCab.ts";
import { usesSierraCab } from "../tools/sierraFleetCab.ts";
import { mountCamaroRoof } from "./camaroRoof.ts";
import { Color, Mesh, MeshStandardMaterial, type Object3D, type Texture } from "three";
import { garageWrap } from "./garageStyles.ts";
import { acquireGaragePrint } from "./garageWrap.ts";
import { normalizePanelPaint, PANELS, type Panel, type PanelPaint } from "./panelPaint.ts";
import type { HeroAppearance } from "./heroLoadouts.ts";
import { panelFit } from "./fleetPanelFits.ts";
import type { FleetPanelFit, PanelMask } from "./fleetPanelTypes.ts";

// A door split keeps the original vertex order and removes only door indices.
// Do not bind the full model's selection to a decimated or re-exported mesh.
function binding(mesh: Mesh, fit: FleetPanelFit) {
  if (!(mesh.material instanceof MeshStandardMaterial)) return;
  const slot = mesh.material.name;
  const source = timecarMoldingSource(mesh.geometry);
  const vertices = source.attributes.position;
  const indices = source.index?.count ?? 0;
  return fit.surfaces.find(s => s.mesh === mesh.name && s.material === slot &&
    s.vertices === vertices?.count && (s.indices === indices || s.doorSplitIndices === indices) &&
    (s.material !== "Primary.002" || (Math.abs(vertices.getX(0) - .053304) < .0001 &&
      Math.abs(vertices.getZ(0) + 2.027845) < .0001)));
}

export function panelSurface(mesh: Mesh, model: string): Panel | "both" | undefined {
  const fit = panelFit(model);
  const s = fit && binding(mesh, fit);
  if (s) return s.hood ? s.trunk ? "both" : "hood" : "trunk";
}

// Build a balanced decision tree once at compile time. Even the patrol car's
// interleaved livery needs no duplicate geometry or per-instance UV buffers.
function vertexMask(mask?: PanelMask): string {
  if (!mask || (Array.isArray(mask) && !mask.length)) return "false";
  if (typeof mask !== "object") return "true";
  if (mask.length === 1) {
    const [a,b] = mask[0];
    return a === b ? `gl_VertexID == ${a}` : `(gl_VertexID >= ${a} && gl_VertexID <= ${b})`;
  }
  const mid = mask.length >> 1;
  return `(gl_VertexID < ${mask[mid][0]} ? ${vertexMask(mask.slice(0,mid))} : ${vertexMask(mask.slice(mid))})`;
}

const designIndex: Record<string, number> = {factory:0, heritage:1, rally:2, center:3, stinger:4, spear:6};

// The Camaro 50 stripe follows the orange outline measured on the factory
// atlas. Reconstruct it in panel coordinates so it can take another color,
// survive mipmapping and fit a shorter hood without copying an atlas.
const artwork = `
  ${cropShader("avDeckCrop")}
  varying vec3 avPanelPoint;
  varying float avPanelSide;
  float avBand(float d, float halfWidth, float edge) {
    return 1.0 - smoothstep(halfWidth - edge, halfWidth + edge, abs(d));
  }
  vec3 avFinish(vec4 frame, float side, vec3 base, vec3 accent, float design, sampler2D image, vec4 crop, float shape, float aspect) {
    float x = avPanelPoint.x / frame.y;
    float d = abs(x);
    float along = AV_VERTICAL_REAR && side < 0.0 ? avPanelPoint.y : avPanelPoint.z;
    float t = .5 - side * (along - frame.x) / frame.z;
    float aa = max(fwidth(x) * .7, .001);
    float edge = max(fwidth(t), .001);
    if (design == 0.0 || avPanelPoint.y < frame.w) return base;
    if (design == 5.0) {
      if (shape > 0.0) {
        // Keep close-ups between coupe vents. Place wider art
        // on the uninterrupted band toward the windshield.
        bool vents = AV_VENTED && side > 0.0;
        float radius = min(frame.z*.45, frame.y*(shape == 1.0 ? .43 : .88));
        if (vents) radius = shape == 1.0 ? .16 : (AV_FRS ? .19 : .235);
        vec2 p = vec2(side*avPanelPoint.x, (t-.5)*frame.z - (vents && shape == 1.0 ? (AV_FRS ? .28 : .31) : 0.0)) / radius;
        vec4 cut = avDeckCrop(image, p, crop, shape);
        return mix(base,cut.rgb,cut.a);
      }
      // Reframe the centre art of the transparent door print, with a
      // soft border inside the paint. Keep the original image aspect.
      float width = min(frame.y * 4.0, frame.z * 5.6);
      vec2 uv = vec2(.5 + side * avPanelPoint.x / width,
                     .44 + (t - .5) * frame.z * aspect / width);
      vec4 ink = texture2D(image,uv);
      float fade = avBand(uv.x-.5,.195,.024) * avBand(uv.y-.45,.30,.032);
      return mix(base,ink.rgb,ink.a * fade);
    }
    float mask;
    if (design == 6.0) {
      // Match the band widths at both windows. Taper toward each outer
      // edge and round the end of the white slot in panel metres.
      float run = side > 0.0 ? 1.21 : frame.z;
      float alongPanel = side > 0.0 ? avPanelPoint.z - .96 : (1.0 - t) * run;
      float u = clamp(alongPanel / run, 0.0, 1.0);
      float outer = mix(.245, .208, u);
      float inner = mix(.063, .045, u);
      float joinAt = side > 0.0 ? .956 : .68 * run;
      float slot = length(vec2(avPanelPoint.x, max(alongPanel - joinAt, 0.0))) - inner;
      float feather = max(.0006, .65 * fwidth(slot));
      mask = avBand(abs(avPanelPoint.x), outer, aa * frame.y) * smoothstep(-feather, feather, slot);
    } else if (design == 1.0) {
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
      if (AV_CAMARO && side > 0.0 && accent.r > 3.0*max(accent.g,accent.b)) {
        float mark = t - .16 * (d-.69);
        float pair = max(avBand(mark-.225,.022,edge), avBand(mark-.302,.022,edge));
        mask = max(mask, pair*avBand(d-.69,.114,aa));
      }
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
  const crop = {value:[0,0,0,0]}, shape = {value:0}, aspect = {value:2048/573};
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
    crop.value = printFrame(id,style[`${panel}Crop`]);
    shape.value = cropIndex(style[`${panel}Crop`]);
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
      const size = texture.image as {width:number; height:number} | null;
      if (size?.height) aspect.value = size.width / size.height;
      design.value = 5;
      invalidate?.();
      return true;
    }, () => false);
  }
  return { color, accent, design, image, crop, shape, aspect, update, dispose() {
    handle?.release();
    handle = undefined;
    image.value = null;
  }};
}

// Install before the separate side print. A material clone isolates the hood
// and trunk from other meshes using the same atlas. No geometry or draw calls
// are added and successive swatch edits only change uniforms.
export function mountPanelPaint(root: Object3D, model: string, invalidate?: () => void) {
  const fit = panelFit(model);
  if (!fit) return;
  const layers = {hood:makeLayer("hood",invalidate), trunk:makeLayer("trunk",invalidate)};
  const wing = model === "camaro" ? {value:new Color("#1f1f1f")} : undefined;
  const release: Array<() => void> = [];
  const present = new Set<Panel>();
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const surface = binding(mesh, fit);
    if (!surface) return;
    const source: MeshStandardMaterial = mesh.material;
    const paint = source.clone();
    // These two shells contain the Camaro's baked stripes. Other meshes
    // retain the atlas, including badges, tail lamps and grille.
    if (model === "camaro") paint.map = null;
    const key = source.customProgramCacheKey(), previous = source.onBeforeCompile;
    const panels = PANELS.filter(panel => surface[panel] && fit[panel]);
    paint.customProgramCacheKey = () => key + "|deck-paint-2-" + model + "-" + surface.mesh;
    paint.onBeforeCompile = function(shader, renderer) {
      previous.call(this, shader, renderer);
      const side = `avPanelSide = ${vertexMask(surface.hood)} ? 1.0 : ${vertexMask(surface.trunk)} ? -1.0 : 0.0;`;
      shader.vertexShader = "varying vec3 avPanelPoint; varying float avPanelSide;\n" +
        shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\navPanelPoint = " + surface.coords + ";\n" + side);
      let declarations = "", calls = "vec3 p = avPanelPoint;\n";
      for (const panel of panels) {
        const name = "av" + panel;
        const layer = layers[panel];
        shader.uniforms[name+"Color"] = layer.color;
        shader.uniforms[name+"Accent"] = layer.accent;
        shader.uniforms[name+"Design"] = layer.design;
        shader.uniforms[name+"Image"] = layer.image;
        shader.uniforms[name+"Crop"] = layer.crop;
        shader.uniforms[name+"Shape"] = layer.shape;
        shader.uniforms[name+"Aspect"] = layer.aspect;
        shader.uniforms[name+"Frame"] = {value:fit[panel]};
        declarations += `uniform vec3 ${name}Color, ${name}Accent;
          uniform float ${name}Design; uniform sampler2D ${name}Image; uniform vec4 ${name}Frame, ${name}Crop; uniform float ${name}Shape, ${name}Aspect;\n`;
        const sign = panel === "hood" ? "1.0" : "-1.0";
        const mask = surface[panel];
        const fragment = typeof mask === "string" ? " && (" + mask + ")" : "";
        // Inherit the original atlas until a coat is chosen. When the MINI
        // hood gets a design, its two white stripe islands follow body blue.
        const inherit = model === "mini" && panel === "hood"
          ? `(${name}Design == 0.0 ? diffuseColor.rgb : vec3(0.0, .13014, .50888))`
          : "diffuseColor.rgb";
        calls += `if (avPanelSide * ${sign} > .5${fragment})
          diffuseColor.rgb = avFinish(${name}Frame, ${sign}, ${name}Color.r < 0.0 ? ${inherit} : ${name}Color, ${name}Accent, ${name}Design, ${name}Image, ${name}Crop, ${name}Shape, ${name}Aspect);\n`;
      }
      shader.fragmentShader = declarations + artwork.replace("AV_CAMARO",String(model === "camaro")).replace("AV_VENTED",String(model === "camaro" || model === "brz")).replaceAll("AV_FRS",String(model === "brz")).replace("AV_VERTICAL_REAR", String(!!fit.rearVertical)) +
        shader.fragmentShader.replace("#include <roughnessmap_fragment>", calls + "#include <roughnessmap_fragment>");
      if (wing && surface.mesh === "TRUNK_WING") {
        // Restore solid paint after the temporary projected patterns, before
        // lighting. The raised blade overlaps the deck in every top view.
        shader.uniforms.avWingColor = wing;
        shader.fragmentShader = "uniform vec3 avWingColor;\n" + shader.fragmentShader.replace(
          "#include <normal_fragment_begin>",
          "if (avPanelSide > -.5) diffuseColor.rgb = avWingColor;\n#include <normal_fragment_begin>");
      }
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
      const style = normalizePanelPaint(appearance, model);
      const body = appearance?.body && /^#[\da-f]{6}$/i.test(appearance.body) ? appearance.body :
        model === "camaro" ? "#1f1f1f" : undefined;
      if (wing && body) wing.value.set(body);
      return Promise.all([...present].map(panel => layers[panel].update(style, body))).then(results => results.every(Boolean));
    },
    dispose() {
      for (const restore of release.splice(0)) restore();
      layers.hood.dispose();
      layers.trunk.dispose();
    },
  };
}

// Both paint layers share the garage, driving and portrait lifetimes.
// The spoiler override sits above the original rear design and releases first.
export function mountWorkshopPaint(root: Object3D, model: string, invalidate?: () => void) {
  const panels = mountPanelPaint(root, model, invalidate);
  if (!panels) return;
  const hoods: ReturnType<typeof mountHood>[] = [];
  const fit = panelFit(model);
  let singleCab = false, lights = false;
  let restoreCab: ReturnType<typeof fitSierraCab>;
  function mountHoods() {
    if (!fitsHood(model) || !fit?.hood) return;
    const frame = fit.hood;
    root.traverse(child => {
      if (!(child instanceof Mesh)) return;
      const mask = binding(child,fit)?.hood;
      if (mask && typeof mask !== "string") hoods.push(mountHood(child,model,frame,mask));
    });
  }
  mountHoods();
  const kit = mountBodyKit(root,model);
  const parts = mountPartPaint(root, model);
  const roof = model === "camaro" ? mountCamaroRoof(root) : undefined;
  const weave = mountWeave(root,model);
  let guards: ReturnType<typeof mountRoadFlaps>;
  return {
    setLights(on: boolean) { lights = on; for (const hood of hoods) hood.setLights(on); },
    update(appearance?: HeroAppearance) {
      // The hood captures its base geometry. Remove it before swapping
      // cabs, then bind it to the new shell so a hood reset keeps the cab.
      const nextCab = usesSierraCab(model, appearance?.roofStyle);
      if (singleCab !== nextCab) {
        for (const hood of hoods.splice(0)) hood.dispose();
        restoreCab?.();
        restoreCab = nextCab ? fitSierraCab(root) : undefined;
        singleCab = nextCab;
        mountHoods();
      }
      for (const hood of hoods) {
        hood.update(appearance);
        hood.setLights(lights);
      }
      const flaps = hoods.length > 0 && trailFor(appearance?.trailKit,model) !== "factory" &&
        !(model === "ae86" && appearance?.ae86_parts?.hood === "mesa");
      if (flaps) guards ??= mountRoadFlaps(root,model);
      else if (guards) { guards.dispose(); guards = undefined; }
      kit?.update(appearance);
      weave.update(appearance);
      parts?.update(appearance);
      roof?.update(appearance);
      return panels.update(appearance);
    },
    dispose() {
      guards?.dispose();
      for (const hood of hoods.splice(0)) hood.dispose();
      restoreCab?.();
      kit?.dispose();
      roof?.dispose();
      weave.dispose();
      parts?.dispose();
      panels.dispose();
    },
  };
}
