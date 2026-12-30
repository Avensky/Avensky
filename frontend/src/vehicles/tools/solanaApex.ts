import { MeshPhysicalMaterial, type MeshStandardMaterial } from "three";

// The LB export packs the original sponsors and body color into one sheet.
// Lay the new enamel and graphics directly on the existing shell, without
// another decal pass or texture. Its local axes are X right, Y forward, Z down.
function apexPaint(m: MeshStandardMaterial) {
  m.color.set(0x087047);
  m.metalness = .54;
  m.roughness = .225;
  m.customProgramCacheKey = () => "avensky-solana-apex-v1";
  m.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec3 apexPanel;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n apexPanel = vec3(position.x, -position.z - .0315, position.y);");
    shader.fragmentShader = "varying vec3 apexPanel;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>", `
      #include <color_fragment>
      {
        vec3 ivory = vec3(.87,.91,.80);
        vec3 lime = vec3(.57,.92,.048);
        vec3 ink = vec3(.009,.021,.025);
        float side = smoothstep(.68,.76,abs(apexPanel.x));
        float y = apexPanel.y;
        float z = apexPanel.z;
        // Tapered rocker band sweeping up over the rear quarter.
        float rise = 1. - smoothstep(-1.46,-.18,z);
        float edge = y - (.235 + .54*rise);
        float aa = clamp(fwidth(edge),.0007,.018);
        float sweep = side * (1.-smoothstep(.64,.84,z));
        diffuseColor.rgb = mix(diffuseColor.rgb,ink,sweep*(1.-smoothstep(-aa,aa,edge)));
        diffuseColor.rgb = mix(diffuseColor.rgb,lime,sweep*(1.-smoothstep(.024-aa,.024+aa,abs(edge))));
        diffuseColor.rgb = mix(diffuseColor.rgb,ivory,sweep*(1.-smoothstep(.005-aa,.005+aa,abs(edge-.045))));
        // Offset double stripe over the nose and roof.
        float dx = apexPanel.x - .204;
        float w = clamp(fwidth(dx),.0007,.014);
        float top = smoothstep(.54,.66,y)*smoothstep(-1.8,-1.55,z);
        diffuseColor.rgb = mix(diffuseColor.rgb,lime,top*(1.-smoothstep(.041-w,.041+w,abs(dx))));
        diffuseColor.rgb = mix(diffuseColor.rgb,ivory,top*(1.-smoothstep(.009-w,.009+w,abs(dx-.068))));
        // The same forward-slanted A on both doors.
        vec2 p = vec2(z-.11-.23*(y-.47), y-.47);
        float a = abs(p.x)+.62*p.y;
        float stroke = max(abs(a-.103)-.024,max(-.123-p.y,p.y-.164));
        float crossbar = max(abs(p.y+.022)-.017,abs(p.x)-.091);
        float mark = min(stroke,crossbar);
        float soft = clamp(fwidth(mark),.0007,.016);
        diffuseColor.rgb = mix(diffuseColor.rgb,ivory,side*(1.-smoothstep(-soft,soft,mark)));
      }`);
  };
}

export function apexSurface(source: MeshStandardMaterial, slot: number) {
  if (!source.name.startsWith("GR:Toyota_LBGRSupraRewardRecycled_2020") ||
      ![0,3,11,15,18,19,21].includes(slot)) return;
  const m = source.clone();
  if (slot === 0) {
    m.visible = false;
  } else if (slot === 11) {
    // The two recessed oval mounts share an island, rotated in UV space.
    // Retain both curved mounts, replacing the embossed emblem with enamel.
    // The script and trim badges use separate vertices on this same draw.
    m.map = m.normalMap = null;
    m.transparent = false;
    m.depthWrite = true;
    m.metalness = .56;
    m.roughness = .26;
    m.customProgramCacheKey = () => "apex-enamel-mark";
    m.onBeforeCompile = shader => {
      shader.vertexShader = "varying vec2 apexBadge;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\n apexBadge = uv;");
      shader.fragmentShader = "varying vec2 apexBadge;\n" + shader.fragmentShader.replace(
        "#include <color_fragment>", `
        #include <color_fragment>
        {
          if (apexBadge.x > .58 || apexBadge.y > .766) discard;
          vec2 p = (vec2(.3915,.2966) - apexBadge.yx)/vec2(.364,.251);
          float edge = smoothstep(.84,.93,length(p));
          float leg = max(abs(abs(p.x)+.39*p.y-.265)-.085, max(-.53-p.y,p.y-.68));
          float bar = max(abs(p.y+.09)-.074,abs(p.x)-.29);
          float mark = 1.-smoothstep(-.04,.04,min(leg,bar));
          diffuseColor.rgb = mix(vec3(.008,.030,.025),vec3(.74,.86,.78),max(mark,edge));
        }`);
    };
  } else if (slot === 3 || slot === 15) {
    // Keep the tire, alloy, drilled brake rotor and engine detail. Mask the
    // tire lettering and the printed labels on the cooler and pressure cap.
    const tire = slot === 3;
    m.transparent = false;
    m.depthWrite = true;
    m.roughness = tire ? .55 : .33;
    m.customProgramCacheKey = () => "apex-atlas-" + slot;
    m.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `
        #include <map_fragment>
        #ifdef USE_MAP
        {
          vec2 uvA = fract(vMapUv);
          ${tire ? `float r = length(uvA - vec2(.5));
          if (r > .317 && r < .39) diffuseColor.rgb = vec3(.016);` :
          `if ((uvA.x > .69 && uvA.y < .29) || (uvA.y > .53 && uvA.y < .96)) diffuseColor.rgb = vec3(.115);`}
        }
        #endif`);
      if (tire) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", `
        vec3 originalNormal = normal;
        #include <normal_fragment_maps>
        #ifdef USE_MAP
          float sidewall = length(fract(vMapUv) - vec2(.5));
          if (sidewall > .317 && sidewall < .39) normal = originalNormal;
        #endif`);
    };
  } else {
    m.map = m.alphaMap = null;
    m.vertexColors = m.transparent = false;
    m.opacity = 1;
    m.alphaTest = 0;
    m.depthWrite = true;
    m.color.set(slot === 18 ? 0x1f2627 : 0x263134);
    m.roughness = .36;
    // Printed secondary panels also contain the negative space of old logos.
    if (slot === 19 || slot === 21) apexPaint(m);
  }
  if (m instanceof MeshPhysicalMaterial) m.specularColor.set(0xffffff);
  return m;
}
