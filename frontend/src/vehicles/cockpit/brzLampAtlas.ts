/** Cached original SVG symbols from the on-screen dashboard.
 * Decode and tint each active telltale only once, not every frame. */
const ICONS = {
  HI: "headlights2.svg",
  ABS: "abs.svg",
  TRAC: "traction-control.svg",
  SLIP: "traction-control.svg",
  DOOR: "door-open-coupe.svg",
  CRUISE: "cruise-control.svg",
  TIRES: "tire-pressure.svg",
  EPS: "steering-warning.svg",
  OIL: "car-oil.svg",
  BATT: "car-battery.svg",
  CHECK: "engine.svg",
  BELT: "seatBelt.svg",
  FUEL: "gas-station-low.svg",
} as const;
type Lamp = keyof typeof ICONS;
type Cached = { image: HTMLCanvasElement | null; failed: boolean };

export function createBrzLampAtlas(invalidate: () => void) {
  const cached = new Map<string, Cached>();
  let disposed = false;
  function get(lamp: Lamp, color: string): Cached {
    const key = `${lamp}/${color}`;
    const existing = cached.get(key);
    if (existing) return existing;
    const result: Cached = { image: null, failed: false };
    cached.set(key, result);
    const source = new Image();
    source.onload = () => {
      if (disposed) return;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d");
      if (!ctx) { result.failed = true; invalidate(); return; }
      ctx.drawImage(source, 0, 0, 64, 64);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 64, 64);
      ctx.globalCompositeOperation = "source-over";
      result.image = canvas;
      invalidate();
    };
    source.onerror = () => { if (!disposed) { result.failed = true; invalidate(); } };
    source.src = `/images/${ICONS[lamp]}`;
    return result;
  }
  return {
    draw(ctx: CanvasRenderingContext2D, lamp: string, color: string,
      x: number, y: number, size = 13) {
      if (!(lamp in ICONS)) return false;
      const image = get(lamp as Lamp, color).image;
      if (!image) return false;
      ctx.drawImage(image, x - size / 2, y - size / 2, size, size);
      return true;
    },
    dispose() {
      disposed = true;
      for (const entry of cached.values()) {
        if (entry.image) entry.image.width = entry.image.height = 1;
      }
      cached.clear();
    },
  };
}
