import { grSupraInstalled } from "../../vehicles/grSupraInstalled.ts";

// Garage sketches are local to the workshop. Never derive traction or install
// permissions from a donor name, an illustration or a width multiplier.
export const RIMS = {
  stock: 'Standard reference', brz: 'BRZ split spoke', ae86: 'AE86 classic eight',
  camaro: 'Camaro twin five', cx30: 'CX-30 touring', charger70: 'Charger Heritage',
  mini: 'Study · Mini · two-tone',
  skyline34: 'Study · Skyline · silver star',
  enforcer: 'Study · Enforcer · blade',
  interceptor: 'Study · Interceptor · claw',
  sierra: 'Study · Sierra · work alloy',
  supra: 'Study · Supra · dark alloy',
  wire: 'Concept · cross lace',
  aero: 'Concept · aero disc',
  trident: 'Concept · three spoke',
  rally: 'Concept · gravel',
  mesh: 'Concept mesh', turbine: 'Concept turbine', steel: 'Concept steel',
} as const;
export const TIRES = {
  stock: 'Standard reference', brz: 'BRZ Street', ae86: 'AE86 Sport', cx30: 'CX-30 Touring',
} as const;
export const TREADS = {
  donor: 'Match tire', street: 'Street ribs', sport: 'Sport chevron', tour: 'Touring',
  rain: 'Directional rain', semi: 'Semi-slick', slick: 'Slick', at: 'All terrain',
  mud: 'Mud blocks', snow: 'Winter sipes',
} as const;
export const FINISHES = { cut: 'Machined', gloss: 'Gloss', satin: 'Satin', chrome: 'Chrome' } as const;
export const WALLS = { black: 'Black', white: 'Whitewall', red: 'Redline', gold: 'Gold stripe' } as const;
export const ROAD_STUDIES = [
  'brz','ae86','camaro','cx30','charger70','sierra','fortuner','landcruiser',
  'supra','skyline34','mini','enforcer','interceptor','timecar',
] as const;
const hosts: readonly string[] = ['brz','ae86','camaro','cx30','charger70'];
const tires: readonly string[] = ['brz','ae86','cx30'];
export type Axle = 'front' | 'rear';
export type Target = Axle | 'both';
export type Wheel = {
  rim: keyof typeof RIMS;
  tire: keyof typeof TIRES;
  tread: keyof typeof TREADS;
  finish: keyof typeof FINISHES;
  wall: keyof typeof WALLS;
  face: string;
  lip: string;
  hardware: string;
  rimWidth: number;
  tireWidth: number;
};
export type Setup = Record<Axle, Wheel>;

export function wheelStudyAvailable(id: string) {
  return ROAD_STUDIES.some(key => key === id);
}
export function initialWheels(id: string): Setup {
  const wheel: Wheel = {
    rim: hosts.includes(id) ? id as Wheel['rim'] : 'stock',
    tire: tires.includes(id) ? id as Wheel['tire'] : hosts.includes(id) ? 'brz' : 'stock',
    face: '#dce2e6', lip: '#bbc4ca', hardware: '#4b5157', finish: 'cut',
    wall: 'black', tread: 'donor', rimWidth: 100, tireWidth: 100,
  };
  return { front: wheel, rear: { ...wheel } };
}
export function treadOf(w: Wheel) {
  if (w.tread !== 'donor') return w.tread;
  if (w.tire === 'ae86') return 'sport';
  if (w.tire === 'cx30') return 'tour';
  return 'street';
}

function width(n: number, previous: number) {
  return Number.isFinite(n) ? Math.max(75, Math.min(125, Math.round(n / 5) * 5)) : previous;
}
export function editWheels(setup: Setup, target: Target, patch: Partial<Wheel>): Setup {
  const apply = (key: Axle) => {
    const old = setup[key];
    if (target !== 'both' && key !== target) return old;
    const w = { ...old, ...patch };
    w.rimWidth = width(w.rimWidth, old.rimWidth);
    w.tireWidth = width(w.tireWidth, old.tireWidth);
    for (const k of ['face','lip','hardware'] as const) {
      if (!/^#[0-9a-f]{6}$/i.test(w[k])) w[k] = old[k];
    }
    return w;
  };
  return { front: apply('front'), rear: apply('rear') };
}

type WheelModeDraft = {
  wheels?: Setup | null;
  rimStyle?: string;
  rimColor?: string;
};

/**
 * Build the reversible appearance patch for the Standard rims / Custom wheels
 * switch. The toggle is a real preview action, so the displayed vehicle never
 * lags behind the selected mode until a second option is chosen.
 */
export function wheelModePatch(vehicle: string, custom: boolean, draft: WheelModeDraft) {
  if (!custom) return { wheels: null };
  if (draft.wheels) return { wheels: draft.wheels };
  const patch: Partial<Wheel> = {};
  if (draft.rimStyle === 'wire' || draft.rimStyle === 'mesh' || draft.rimStyle === 'turbine') {
    patch.rim = draft.rimStyle;
  }
  if (typeof draft.rimColor === 'string' && /^#[0-9a-f]{6}$/i.test(draft.rimColor)) {
    patch.face = draft.rimColor;
  }
  return { wheels: editWheels(initialWheels(vehicle), 'both', patch) };
}

// The five hosts share a visually inspected default envelope only.
export function offlinePair(id: string, { front, rear }: Setup) {
  return hosts.includes(id) && hosts.includes(front.rim) && tires.includes(front.tire)
    && front.rim === rear.rim && front.tire === rear.tire
    && [front, rear].every(w => w.tread === 'donor' && w.tireWidth === 100 && w.rimWidth === 100);
}

// Material IDs from the full-detail spinning assemblies. A missing or
// simplified corner leaves the entire stock set intact.
export const tireSlots: Record<string,string> = {
  supra: grSupraInstalled ? "rims:_TNRRims_142A18WaTireBlur_Material1" : "w:_TNRRims_84A18NaTireBlur_Material1",
  enforcer:'TireRubber_cop:tore', interceptor:'TireRubber_Iner:_2B_C1_9A1',
  timecar:'Time:BTTF_TimeMachine1_1985_Wheel1A_3D_3DWheel1A_Material1',
  skyline34:'TireRubber_rNissan_SkylineGTRR34F2_1999_Wheel1A_3D_3DWheel1A_Material1.003',
  brz:'M_2022_Subaru_Impreza_WRX_EXT_Tyre', camaro:'tyre.001', mini:'Tire',
  charger70:'Wheel1A', ae86:'TireMaterial.002', cx30:'tire', sierra:'Tyre',
  fortuner:'fortuner_tire_thread', landcruiser:'landcruiser_tire',
};
export function canFitWheels(id: string) { return Object.hasOwn(tireSlots,id); }

// Percentages refer to each model's fitted wheel. Keep the allowed saved
// values aligned with appearance.rs when adjusting the visual fit.
const closeFit = new Set(['skyline34','supra','timecar','interceptor']);
export function wheelWidthRange(model?: string) {
  if (model === 'enforcer') return [95,120] as const;
  return [75,model && closeFit.has(model) ? 100 : 125] as const;
}

// The Sierra rear wheel well clears 120% but its trim intersects at 125%.
export function tireWidthLimit(model: string | undefined, target: Target) {
  return model === 'sierra' && target !== 'front' ? 120 : wheelWidthRange(model)[1];
}

export function normalizeWheels(value: unknown, model?: string): Setup | null {
  if (!value || typeof value !== 'object' || (model !== undefined && !canFitWheels(model))) return null;
  const [min,max] = wheelWidthRange(model);
  const validWidth = (v:number) => Number.isInteger(v) && v >= min && v <= max && v % 5 === 0;
  function axle(w: Wheel) {
    if (!w || typeof w !== 'object') return null;
    const {rim,tire,tread,finish,wall,face,lip,hardware,rimWidth,tireWidth} = w;
    if (!Object.hasOwn(RIMS,rim) || !Object.hasOwn(TIRES,tire) || !Object.hasOwn(TREADS,tread)
        || !Object.hasOwn(FINISHES,finish) || !Object.hasOwn(WALLS,wall)
        || ![rim,tire,tread,finish,wall].every(v=>typeof v==='string')
        || ![face,lip,hardware].every(v=>typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v))
        || !validWidth(rimWidth) || !validWidth(tireWidth)) return null;
    return {rim,tire,tread,finish,wall,face,lip,hardware,rimWidth,tireWidth};
  }
  const front = axle((value as Setup).front), rear = axle((value as Setup).rear);
  return front && rear && rear.tireWidth <= tireWidthLimit(model,'rear') ? {front,rear} : null;
}
