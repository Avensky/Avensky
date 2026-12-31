/** Paint the instrument hardware into the existing face texture. All dimensions
 * use the original 200-unit dial coordinates, including the asymmetric LCD. */
type Context = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;
const turn = Math.PI * 2;

function ramp(gradient: CanvasGradient, stops: readonly [number, string][]) {
  for (const [stop, color] of stops) gradient.addColorStop(stop, color);
  return gradient;
}

function circle(ctx: Context, radius: number, paint: Paint, width = 0) {
  ctx.beginPath();
  ctx.arc(100, 100, radius, 0, turn);
  if (width) {
    ctx.lineWidth = width; ctx.strokeStyle = paint; ctx.stroke();
  } else {
    ctx.fillStyle = paint; ctx.fill();
  }
}

/** A brushed lip, an inset black gasket and a deep dished dial. Highlights share
 * one direction across all three dials so they read as one instrument pack. */
export function paintDialWell(ctx: Context, inset: boolean, speed = false) {
  const lip = ramp(ctx.createLinearGradient(45, 12, 155, 188), [
    [0, "#697781"], [.12, "#eef3f4"], [.26, "#84919b"], [.42, "#303d49"],
    [.57, "#15212a"], [.78, "#8e9da7"], [.9, "#d4dde1"], [1, "#52616a"],
  ]);
  circle(ctx, 98, "#030508");
  circle(ctx, 97.8, lip);
  circle(ctx, 97.1, "#ffffff59", .6);
  circle(ctx, 94.6, "#0b0f13");
  circle(ctx, 93.6, ramp(ctx.createRadialGradient(97, 112, 2, 100, 100, 95), [
    [0, "#222a32"], [.43, "#151c24"], [.67, "#090e14"],
    [.76, "#111923"], [.95, "#0d141d"], [1, "#03070a"],
  ]));
  circle(ctx, 93.8, "#59636c", .6);
  if (!inset) return;
  // Fine circular tooling is confined to the recessed center, away from print.
  const edge = speed ? 51 : 61;
  for (let r = 16; r < edge; r += 1.65) circle(ctx, r, "#98b6d01a", .42);
  circle(ctx, edge + 1.5, "#03070b", 1.5);
  circle(ctx, edge + .4, "#3b454e", .65);
}

/** The hubs never move. Bake their bevel and contact shadow into the dial
 * once, then start each rotating blade at the outside edge of its cap. */
export function paintPivot(ctx: Context, x: number, y: number, radius: number) {
  const disk = (r: number, fill: Paint, dy = 0) => {
    ctx.beginPath(); ctx.arc(x, y + dy, r, 0, turn);
    ctx.fillStyle = fill; ctx.fill();
  };
  disk(radius + 1.6, "#00000088", 1.2);
  disk(radius, ramp(ctx.createLinearGradient(x, y - radius, x, y + radius), [
    [0, "#c0ccd1"], [.23, "#61707d"], [.43, "#12171c"], [.78, "#1a232a"], [1, "#81929f"],
  ]));
  disk(radius - 1.3, "#030508");
  disk(radius - 2.4, ramp(ctx.createLinearGradient(x - 2, y - radius, x, y + radius), [
    [0, "#46505a"], [.42, "#242d37"], [1, "#0b1018"],
  ]));
}

export function tachometerEnamel(ctx: Context) {
  return ramp(ctx.createRadialGradient(100, 100, 64, 100, 100, 95), [
    [0, "#8e989d"], [.08, "#e3e6e3"], [.44, "#fffdf4"],
    [.77, "#f0f1eb"], [1, "#b7c1c6"],
  ]);
}

export function paintLcdHousing(ctx: Context) {
  ctx.beginPath();
  ctx.moveTo(118,107); ctx.lineTo(182,107); ctx.lineTo(182,141);
  ctx.lineTo(145,141); ctx.lineTo(145,174); ctx.lineTo(61,174);
  ctx.lineTo(61,140); ctx.lineTo(118,140); ctx.closePath();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = ramp(ctx.createLinearGradient(0, 106, 0, 184), [
    [0, "#020407"], [.46, "#36414b"], [.8, "#172028"], [1, "#65717a"],
  ]);
  ctx.stroke();
  ctx.fillStyle = "#050608"; ctx.fill();
  ctx.fillStyle = ramp(ctx.createLinearGradient(0, 109, 0, 177), [
    [0, "#331e0e"], [.32, "#1c1008"], [.75, "#271707"], [1, "#160d05"],
  ]);
  fillReadouts(ctx);
}

export function fillReadouts(ctx: Context) {
  ctx.fillRect(120, 109, 60, 30);
  ctx.fillRect(63, 142, 80, 30);
}
