import { CanvasTexture, SRGBColorSpace, type MeshStandardMaterial } from "three";

// The A12 rescue truck's red, navy and pulse insignia. The sides are drawn
// independently so the lettering reads correctly from both pavements.
const red = "#c31e29", navy = "#133458", white = "#ffffff";
function drawSheet(vito: boolean) {
  if (typeof document === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const context = canvas.getContext("2d");
  if (!context) return;
  const c = context;

  // Artwork coordinates are metres above the road and along the panel.
  function band(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.fillRect(x-w/2,y-h/2,w,h);
  }
  function label(text: string, x: number, y: number, w: number, h: number, color: string) {
    const ctx = c;
    ctx.save();
    ctx.font = "900 100px Arial, sans-serif";
    ctx.textAlign = "center";
    const m = ctx.measureText(text);
    ctx.translate(x,y);
    ctx.scale(w/m.width,-h/(m.actualBoundingBoxAscent || 72));
    ctx.fillStyle = color;
    ctx.strokeStyle = white;
    ctx.lineWidth = 7;
    ctx.lineJoin = "round";
    if (color !== white) ctx.strokeText(text,0,36);
    ctx.fillText(text,0,36);
    ctx.restore();
  }
  function pulse(x: number, y: number, size: number) {
    const ctx = c;
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(size,size);
    for (const width of [.34,.28]) {
      for (let i=0; i<3; i++) {
        band(0,0,width,.97+width-.28,width>.3 ? white : navy);
        ctx.rotate(Math.PI/3);
      }
    }
    ctx.fillStyle = white;
    ctx.beginPath();
    ctx.arc(0,0,.235,0,Math.PI*2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-.187,0); ctx.lineTo(-.10,0);
    ctx.lineTo(-.047,-.094); ctx.lineTo(.03,.136);
    ctx.lineTo(.093,0); ctx.lineTo(.18,0);
    ctx.lineWidth = .04;
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.strokeStyle = red;
    ctx.stroke();
    ctx.restore();
  }
  const unit = vito ? "A21" : "A92";
  const stripe = vito ? .856 : 1.17;
  function belt(width: number) {
    band(0,stripe,width,.247,white);
    band(0,stripe+.025,width,.173,red);
    band(0,stripe-.09,width,.043,navy);
  }
  for (const side of [1,-1]) {
    c.setTransform(1536/5.6,0,0,-512/2.6,768,side===1?512:1024);
    belt(5.47);
    if (vito) {
      band(0,1.896,5.47,.065,navy);
      band(0,1.946,5.47,.018,red);
      label("AMBULANCE",side*.827,2.1,1.31,.138,red);
      label("AVENSKY EMS",-side*.81,.88,.96,.09,white);
      label(unit,-side*.84,1.038,.255,.076,navy);
      pulse(side*1.765,1.475,.448);
    } else {
      label("AMBULANCE",side*.132,1.627,1.056,.147,navy);
      label("AVENSKY EMS",side*.132,1.432,.89,.082,red);
      label(unit,-side*1.981,.945,.241,.078,navy);
      label("CALL 911",side*1.804,1.197,.491,.091,white);
      pulse(side*1.566,1.562,.399);
    }
  }

  // Rear safety chevrons end below the handles and inside both lamp stacks.
  c.setTransform(512/2.2,0,0,-512/2.6,1792,512);
  belt(2.12);
  if (vito) {
    label("AMBULANCE",0,2.083,.78,.113,red);
    band(0,1.883,2.12,.064,navy);
    label("KEEP",-.336,.88,.37,.084,white);
    label("BACK",.336,.88,.37,.084,white);
  } else {
    for (const x of [-.342,.342]) pulse(x,1.568,.342);
    label("AMBULANCE",0,2.111,.836,.098,navy);
  }
  const low = vito ? .465 : .644;
  c.save();
  c.beginPath();
  c.rect(-.658,low,1.316,.247);
  c.clip();
  band(0,low+.124,1.32,.26,white);
  c.lineWidth = .092;
  c.strokeStyle = red;
  for (let y=low-.12; y<low+.88; y+=.211) {
    c.beginPath();
    c.moveTo(-.7,y-.55); c.lineTo(0,y); c.lineTo(.7,y-.55);
    c.stroke();
  }
  c.restore();
  label(unit,0,low+.125,.242,.094,navy);
  if (!vito) label("KEEP BACK",0,.969,.763,.093,navy);

  // Hood. The legend faces the vehicle ahead in its rear-view mirror.
  c.setTransform(-512/2.2,0,0,-512/2.6,1792,1024);
  label("AMBULANCE",0,vito?1.47:1.225,1.042,.26,red);
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  texture.name = "Avensky EMS " + unit;
  return texture;
}

const sheets = new Map<boolean,{texture:CanvasTexture, users:number}>();
function retainSheet(material: MeshStandardMaterial, vito: boolean) {
  let entry = sheets.get(vito);
  if (!entry) {
    const texture = drawSheet(vito);
    if (!texture) return;
    sheets.set(vito,entry={texture,users:0});
  }
  const sheet = entry;
  sheet.users++;
  function release() {
    material.removeEventListener("dispose",release);
    if (--sheet.users === 0) {
      sheets.delete(vito);
      sheet.texture.dispose();
    }
  }
  material.addEventListener("dispose",release);
  return sheet.texture;
}

// Use the shell's local coordinates so every mark follows ride height,
// steering and preview rotation. Never modify the cached GLB or its maps.
export function fitFleetMarkings(coat: MeshStandardMaterial, vito: boolean) {
  const texture = retainSheet(coat,vito);
  if (vito) coat.map = null;
  coat.customProgramCacheKey = () => "avensky-ems-1-" + (vito ? "vito" : "shvan");
  coat.onBeforeCompile = shader => {
    if (texture) shader.uniforms.emsSheet = { value:texture };
    const varying = "varying vec3 emsPanel;\n";
    shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n emsPanel = position;");
    shader.fragmentShader = varying + "uniform sampler2D emsSheet;\n" + shader.fragmentShader
      .replace("#include <map_fragment>", `
        vec3 panel = emsPanel;
        float ax = abs(panel.x);
        bool rear = panel.z < ${vito ? "-2.29" : "-1.89"} && ax < .804;
        bool hood = panel.z > 1.84 && ax < .77 && panel.y > .97;
        vec2 uvEMS = vec2(.375 - sign(panel.x)*panel.z*(.75/5.6),
                         (panel.x>0. ? .5 : 1.) - panel.y/5.2);
        if (rear) uvEMS = vec2(.875 - panel.x/8.8, .5 - panel.y/5.2);
        if (hood) uvEMS = vec2(.875 + panel.x/8.8, .5 + (panel.z-1.84)*.5);
        vec4 ink = texture2D(emsSheet,uvEMS);
        float cover = (rear || hood || ax > .62) && panel.y > .27 ? ink.a : 0.;
        diffuseColor.rgb = mix(diffuseColor.rgb,ink.rgb,cover);
        #ifdef USE_MAP
          // Only the underside of the Shvan hood uses the hardware island.
          if (vMapUv.x>.551 && vMapUv.y>.705) diffuseColor.rgb = texture2D(map,vMapUv).rgb;
        #endif
      `)
      .replace("#include <lights_physical_fragment>", `
        float dz = min(abs(panel.z-${vito ? "1.832" : "1.836"}),abs(panel.z+${vito ? "1.625" : "1.299"}));
        float arch = length(vec2(dz,max(0.,panel.y-.35)));
        float lip = smoothstep(.827,.885,ax) * (1.-smoothstep(.414,.438,arch));
        vec2 grainUV = panel.yz*240.;
        vec2 flake = fract(floor(grainUV)*vec2(.1031,.11369));
        float grain = 2.*fract(37.7*dot(flake,flake.yx+.19))-1.;
        grain *= 1. - smoothstep(.55,1.4,length(fwidth(grainUV)));
        diffuseColor.rgb *= 1. - lip*(.135+.035*grain);
        roughnessFactor = mix(roughnessFactor,.335,cover);
        roughnessFactor = clamp(roughnessFactor+lip*(.11+.085*grain),.045,1.);
        metalnessFactor = mix(metalnessFactor,.068,cover);
        #include <lights_physical_fragment>
      `);
  };
}
