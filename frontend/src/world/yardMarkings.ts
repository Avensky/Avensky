import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, SRGBColorSpace } from "three";
import { towYard } from "./towYard.ts";

const amber = "#ffb837", mint = "#7ce7d3", ivory = "#fff5d9", navy = "#12333e";
const panels = ["HARBOR  TOW  YARD", "EXIT    •    SOUTH  AVE", "OWNER  RELEASE", "LOAD", "BAY  01", "BAY  02", "BAY  03"];

// Seven sign rows and one white swatch for tinted linework, all in one draw.
export function yardAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0,0,512,512);
  panels.forEach((text,i) => {
    ctx.fillStyle = navy;
    ctx.fillRect(0,i*64,512,64);
    const accent = i < 4 ? amber : mint;
    ctx.fillStyle = accent;
    for (const x of [7,487]) for (let j=0; j<3; j++) {
      const y = i*64+6+18*j;
      ctx.beginPath(); ctx.moveTo(x,y+4); ctx.lineTo(x+18,y);
      ctx.lineTo(x+18,y+11); ctx.lineTo(x,y+15); ctx.fill();
    }
    ctx.textAlign = "center";
    ctx.fillStyle = i < 3 ? ivory : accent;
    ctx.font = "900 48px sans-serif";
    ctx.fillText(text,256,i*64+49,435);
  });
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function paint() {
  const xyz: number[] = [], uv: number[] = [], rgb: number[] = [], indices: number[] = [];
  const ink = new Color();
  function quad(color: string, x: number, y: number, z: number,
    width: number, height: number, angle = 0, face: 0 | 1 | -1 = 0, row = -1) {
    const base = xyz.length/3, c = Math.cos(angle), s = Math.sin(angle);
    ink.set(color);
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
      const dx = width*(u-.5), dy = height*(v-.5);
      if (face) xyz.push(x+dx*face,y+dy,z);
      else xyz.push(x+c*dx-s*dy,y,z-s*dx-c*dy);
      if (row < 0) uv.push(.5,.0625);
      else uv.push(.004+.992*u, 1-(row*64+61-58*v)/512);
      rgb.push(ink.r,ink.g,ink.b);
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  function finish() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(xyz,3));
    geometry.setAttribute("color",new Float32BufferAttribute(rgb,3));
    geometry.setAttribute("uv",new Float32BufferAttribute(uv,2));
    geometry.setIndex(indices);
    return geometry;
  }
  return { quad, finish };
}

export function yardMarkings() {
  const { quad, finish } = paint();
  const [gate,,entry] = towYard.entrance;
  const [ox,,oz] = towYard.office, [ow,od] = towYard.officeSize;
  const wall = towYard.center[2]-towYard.size[1]/2+.42;
  quad("#fff",gate,6.2,entry-.65,towYard.gateWidth+.5,1.98,0,1,0);
  quad("#fff",gate,6.2,entry-1.35,towYard.gateWidth+.5,1.98,0,-1,1);
  quad("#fff",ox,2.74,oz-od/2-.025,ow-.6,.85,0,-1,2);
  quad("#fff",ox,2.91,oz+od/2+.025,ow-.6,1.28,0,1,2);
  for (let i=-1;i<=1;i++) {
    quad(navy,ox+i*3.1,1.45,oz-od/2-.025,3,1.52,0,-1);
    quad("#487582",ox+i*3.1,1.55,oz-od/2-.04,2.84,1.13,0,-1);
    quad(ivory,ox+i*3.1,2,oz-od/2-.05,2.6,.07,0,-1);
  }
  quad(amber,ox,.02,towYard.counter[2],9.5,.16);
  for (const side of [-1,1]) {
    quad(ivory,gate+side*7.55,.02,entry-5,.13,10);
    for (let i=0; i<6; i++) quad(navy,gate+side*8.25,.36+i*.57,entry-.66,.49,.24,0,1);
  }
  for (let i=0;i<4;i++) quad(amber,gate,.02,entry-1-i*3,.12,1.65);
  [...towYard.bays,towYard.load].forEach(([x,,z],i) => {
    const load = i === towYard.bays.length, color = load ? amber : mint, half = load ? 4 : 2.67;
    quad("#fff",x,1.75,wall,6.5,1.36,0,1,load ? 3 : i+4);
    for (const side of [-1,1]) {
      quad(color,x+side*half,.018,z,.14,10.3);
      quad(color,x+side*(half-.55),.018,z+5.1,1.1,.14);
    }
    quad(color,x,.018,z-5.1,half*2,.14);
    for (let j=-3;j<=3;j++) quad(color,x+j*.62,.018,z-6.2,.27,1.38,-.41);
    quad("#fff",x,.018,z+3.25,4,1.05,0,0,load ? 3 : i+4);
  });
  return finish();
}

// Server boxes have a +Z opening. Chevrons point back into the bay toward -Z.
// Clip the paint to the exact outer limits used by the server hull test.
export function dockMarkings(width: number, length: number, reverse: boolean) {
  const { quad, finish } = paint();
  const x = width/2, z = length/2, white = "#fff";
  for (const side of [-1,1]) {
    quad(white,side*(x-.085),.035,0,.17,length);
    quad(white,side*(x-.48),.035,z-.09,.96,.18);
    quad(white,side*(x-.39),.035,0,.78,.18);
    if (reverse) {
      // Extend the centerline into the approach so the driver can square up
      // before crossing the mouth of the bay.
      for (let i=0;i<4;i++) quad(white,side*(x-.085),.035,z+.9+i*1.55,.105,.9);
      for (const dz of [-1.7,0,1.7]) quad(white,side*.52,.035,dz,1.23,.23,-side*.53);
    }
  }
  quad(white,0,.035,-z+.105,width,.21);
  return finish();
}
