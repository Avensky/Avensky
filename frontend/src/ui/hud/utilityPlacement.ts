export type UtilityObstacle = { left: number; right: number; top: number; bottom: number };

type UtilityPlacement = { left: number; top: number; available: number };

/** Choose an edge gap from cached layout and physical cockpit geometry. A
 * narrow gap cannot fit a touch control; a shorter useful gap can still scroll
 * larger optional panels. Keeping the first useful gap ahead of lower gaps
 * favors the windshield edge over space between dashboard instruments. */
export function placeNativeUtility({ width, preferredLeft, alternateLeft, top, bottom, contentHeight, blockers }: {
  width: number; preferredLeft: number; alternateLeft: number; top: number; bottom: number;
  contentHeight: number; blockers: readonly UtilityObstacle[];
}): UtilityPlacement {
  const candidates = [...new Set([preferredLeft, alternateLeft])];
  const gaps: (UtilityPlacement & { order: number; side: number })[] = [];
  candidates.forEach((left, side) => {
    let cursor = top, order = 0;
    const addGap = (end: number) => {
      const available = Math.min(bottom, end) - cursor;
      if (available >= 44) gaps.push({ left, top: cursor, available, order: order++, side });
    };
    const column = blockers.filter(rect => rect.right > left && rect.left < left + width)
      .sort((a, b) => a.top - b.top);
    for (const rect of column) {
      if (rect.bottom + 8 <= cursor) continue;
      addGap(rect.top - 8);
      cursor = Math.max(cursor, rect.bottom + 8);
      if (cursor >= bottom) break;
    }
    addGap(bottom);
  });
  const ordered = gaps.sort((a, b) => a.order - b.order || a.side - b.side);
  const whole = ordered.find(gap => gap.available >= Math.max(44, contentHeight));
  return whole ?? ordered[0] ?? { left: preferredLeft, top, available: 0 };
}
