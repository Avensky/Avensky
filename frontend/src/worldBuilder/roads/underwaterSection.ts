/** Metres from the roadway median. Positive Z is on the driver's right
 * when travelling along the slab's local +X, including on level pieces. */
export const SEA_ROAD = {
  prefix: "subsea-highway-",
  lane: 3.6, median: 1, inner: 1, shoulder: 3, cycleway: 4, wall: .6,
  headroom: 6, cap: .8, pavement: .5,
} as const;

const { lane, median, inner, shoulder, cycleway, wall } = SEA_ROAD;
export const insideLine = median / 2 + inner;
export const outsideLine = insideLine + 2 * lane;
export const roadEdge = outsideLine + shoulder;
export const pathCenter = roadEdge + wall + cycleway / 2;
export const seaWidth = 2 * roadEdge + 3 * wall + cycleway;
export const slabOffset = (cycleway + wall) / 2;
