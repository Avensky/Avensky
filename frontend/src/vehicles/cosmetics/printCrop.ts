import { garageWrap, WRAP_FITS } from "./garageStyles.ts";

export const PRINT_CROPS = {
  factory: "Original", centerpiece: "Centerpiece", portrait: "Portrait", circle: "Circle", diamond: "Diamond",
} as const;

export function printCrop(value?: string) {
  return value && Object.hasOwn(PRINT_CROPS, value) ? value as keyof typeof PRINT_CROPS : "factory";
}

// Focal landmarks in the full transparent print, measured from top left on
// a 250 x 100 reference grid. Thumbnails trim away different margins.
// Third value is the close-up radius in horizontal units.
const landmarks: Record<string, [number,number,number]> = {
  "ajolote-rosa":[122,56,14], "arctic-wink":[127,52,13], "calavera-de-azucar":[124,57,20], "catrina-de-oro":[119,51,13],
  "catrina-monarca":[132,55,14], "charra-carmesi":[125,55,15], "charro-de-animas":[121,52,16], "charro-de-plata":[123,51,17],
  "cherry-bomb":[112,45,11], "el-vaquero":[112,52,12], "fallen-halo":[120,46,11], "frost-kiss":[121,48,12],
  "heaven-sent":[124,54,12], "hellcat-grin":[124,49,12], "jade-dynasty":[137,54,12], "jaguar-alado":[124,63,17],
  "kitsune-fire":[111,51,13], "lone-wolf":[134,48,13], "madrina-de-terciopelo":[117,47,13], "madrina-del-sol":[114,52,14],
  "midnight-vow":[122,55,19], "overboost":[108,47,12], "panthera":[112,46,11], "pixel-crush":[121,52,12],
  "rodeo-rose":[100,52,12], "sakura-rush":[109,51,11], "serpiente-emplumada":[143,55,15], "siren-song":[115,49,12],
  "velvet-bite":[111,45,11], "velvet-monarch":[104,49,11], "venado-azul":[129,55,17], "xolo-guardian":[120,56,16],
};

export function printFrame(id: string, choice?: string) {
  const crop = printCrop(choice), wrap = garageWrap(id);
  if (!wrap || crop === "factory" || !Object.hasOwn(landmarks,id)) return [0,0,0,0];
  const [x,y,r] = landmarks[id];
  const fit = WRAP_FITS[wrap.source];
  const wide = crop === "centerpiece";
  return [(wide ? 125 : x)/250, wide ? .40 : 1-y/100,
    (wide ? 44 : r)/250, fit.length / fit.height];
}

// Unit frame shared by door, horizontal deck and vertical tailgate shaders.
// A soft edge avoids a hard rectangle where the donor's ribbons cross it.
export function cropShader(name: string, sample = "texture2D") {
  return `
  vec4 ${name}(sampler2D art, vec2 p, vec4 frame, float shape) {
    vec2 q = p;
    if (shape == 1.0) q.x *= .48;
    if (shape == 2.0) q.x *= 1.22;
    float d = shape == 4.0 ? (abs(q.x)+abs(q.y))*.84 : length(q);
    vec2 uv = frame.xy + p * frame.z * vec2(1.0,frame.w) * (shape == 1.0 ? .48 : 1.0);
    vec4 ink = ${sample}(art, uv);
    ink.a *= 1.0 - smoothstep(.84, 1.0, d);
    ink.a *= step(0.0,min(uv.x,uv.y))*step(max(uv.x,uv.y),1.0);
    return ink;
  }`;
}
export function cropIndex(choice?: string) {
  return Object.keys(PRINT_CROPS).indexOf(printCrop(choice));
}
