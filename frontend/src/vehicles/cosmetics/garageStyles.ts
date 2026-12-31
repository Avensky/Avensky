/** Authored source frames are in metres. Longitudinal values increase towards
 * the tail (-Z in Three). Side is the minimum distance from the centreline. */
export type WrapFit = {
  length: number; floor: number; height: number; center: number;
  bottom: number; top: number; side: number; front: number; rear: number;
};

function fit(length: number, floor: number, height: number, center: number,
  bottom: number, top: number, side: number, front: number, rear: number): WrapFit {
  return { length, floor, height, center, bottom, top, side, front, rear };
}

export const WRAP_FITS = {
  "brz": fit(4.41, -0.002, 1.265, 0.04, 0.179, 0.789, 0.67, -1.31, 1.3),
  "camaro": fit(4.91, 0.002, 1.372, 0, 0.25, 0.947, 0.71, -1.419, 1.396),
  "charger70": fit(5.32, -0.711, 1.42, -0.143, -0.436, 0.237, 0.715, -1.632, 1.292),
  "sierra": fit(6.02, -1.093, 2.22, -0.21, -0.643, 0.222, 0.745, -2.006, 1.703),
  "supra-1998": fit(3.74, -0.02, 1.014, -0.067, 0.132, 0.65, 0.545, -1.094, 0.956),
  "supra": fit(4.64, 0.005, 1.289, -0.02, 0.133, 0.829, 0.69, -1.239, 1.227),
  "mini": fit(3.94, -0.769, 1.407, 0.08, -0.46, 0.118, 0.6, -1.168, 1.325),
  "ae86": fit(4.27, 0, 1.28, -0.012, 0.207, 0.821, 0.625, -1.252, 1.154),
  cx30: fit(4.34, -.845, 1.54, .065, -.332, .145, .765, -1.245, 1.374),
  fortuner: fit(4.81, -.978, 1.806, -.025, -.498, .194, .76, -1.4, 1.35),
  landcruiser: fit(4.94, -.970, 1.922, -.10, -.354, .195, .805, -1.526, 1.327),
} as const;

// Motorcycle paint remains available. Exclude side graphics before menu
// enumeration, last-wrap recall, profile adoption and texture acquisition.
export function excludesSideWrap(model: string, profile?: string) {
  return /^(motorcycle|motorcycles|motorbike)$/i.test(profile ?? "") ||
    /(?:^|[-_ ])(?:motorcycles?|motorbikes?|ninja)(?:[-_ ]|$)/i.test(model);
}

export function supportsGarageWraps(model: string): model is keyof typeof WRAP_FITS {
  return !excludesSideWrap(model) && Object.hasOwn(WRAP_FITS, model);
}

function design(id: string, name: string, source: keyof typeof WRAP_FITS, collection: string) {
  const base = `/images/vehicle-wraps/${id}`;
  return { id, name, source, collection, url: base + ".webp", thumbnail: base + "-thumb.webp" };
}

// One transparent print per design. Source selects the original panel
// measurements only. No design owns the receiving car's body color or wheels.
export const GARAGE_WRAPS = [
  design("catrina-de-oro", "Catrina de Oro", "charger70", "Midnight Ink"),
  design("pixel-crush", "Pixel Crush", "brz", "Midnight Ink"),
  design("heaven-sent", "Heaven Sent", "supra", "Midnight Ink"),
  design("midnight-vow", "Midnight Vow", "supra-1998", "Midnight Ink"),
  design("kitsune-fire", "Kitsune Fire", "ae86", "Midnight Ink"),
  design("siren-song", "Siren Song", "mini", "Midnight Ink"),
  design("velvet-bite", "Velvet Bite", "camaro", "Midnight Ink"),
  design("rodeo-rose", "Rodeo Rose", "sierra", "Midnight Ink"),
  design("hellcat-grin", "Hellcat Grin", "supra", "Midnight Ink"),
  design("arctic-wink", "Arctic Wink", "brz", "Midnight Ink"),
  design("panthera", "Panthera", "supra-1998", "Midnight Ink"),
  design("frost-kiss", "Frost Kiss", "ae86", "Midnight Ink"),
  design("lone-wolf", "Lone Wolf", "camaro", "Midnight Ink"),
  design("jade-dynasty", "Jade Dynasty", "brz", "Midnight Ink"),
  design("el-vaquero", "El Vaquero", "sierra", "Midnight Ink"),
  design("fallen-halo", "Fallen Halo", "charger70", "Midnight Ink"),
  design("sakura-rush", "Sakura Rush", "brz", "Import Series"),
  design("cherry-bomb", "Cherry Bomb", "supra-1998", "Import Series"),
  design("overboost", "Overboost", "ae86", "Import Series"),
  design("velvet-monarch", "Velvet Monarch", "supra", "Import Series"),
  design("madrina-de-terciopelo", "Madrina de Terciopelo", "charger70", "Flores y Alebrijes"),
  design("charro-de-plata", "Charro de Plata", "camaro", "Flores y Alebrijes"),
  design("charra-carmesi", "Charra Carmesí", "supra", "Flores y Alebrijes"),
  design("madrina-del-sol", "Madrina del Sol", "sierra", "Flores y Alebrijes"),
  design("catrina-monarca", "Catrina Monarca", "brz", "Flores y Alebrijes"),
  design("charro-de-animas", "Charro de Ánimas", "charger70", "Flores y Alebrijes"),
  design("xolo-guardian", "Xolo Guardián", "sierra", "Flores y Alebrijes"),
  design("calavera-de-azucar", "Calavera de Azúcar", "ae86", "Flores y Alebrijes"),
  design("jaguar-alado", "Jaguar Alado", "supra-1998", "Flores y Alebrijes"),
  design("ajolote-rosa", "Ajolote Rosa", "mini", "Flores y Alebrijes"),
  design("venado-azul", "Venado Azul", "sierra", "Flores y Alebrijes"),
  design("serpiente-emplumada", "Serpiente Emplumada", "supra", "Flores y Alebrijes"),
] as const;

export const RIM_STYLES = [
  { id: "factory", name: "Factory" },
  { id: "five", name: "Five spoke" },
  { id: "eight", name: "Eight spoke" },
  { id: "mesh", name: "Mesh" },
  { id: "turbine", name: "Turbine" },
  { id: "wire", name: "Wire" },
  { id: "bead", name: "Beadlock" },
] as const;

const designs = new Map(GARAGE_WRAPS.map(row => [row.id, row]));
export function garageWrap(id?: string) {
  return id ? designs.get(id) : undefined;
}
export function normalizeGarageWrap(value: unknown, model?: string): string {
  if (model && excludesSideWrap(model)) return "factory";
  return typeof value === "string" && designs.has(value) ? value : "factory";
}
export function normalizeRimStyle(value: unknown): string {
  return RIM_STYLES.find(option => option.id === value)?.id ?? "factory";
}
export function normalizeRimColor(value: unknown): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : "factory";
}
