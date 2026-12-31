// X increases eastward. Keep the same edge dimensions on the native
// span, its bearing seats and both levels of the rendered bridge.
export const deck = {
  start:7470, end:7600, walk:2.1, curb:.4, parapet:.23,
  hollisterLanding:7412, outerLanding:7690,
};
export const northInset=deck.walk-deck.curb;

export function deckEdge(x:number,side:number) {
  // The north sidewalk ends on the Hollister ramp landing. Taper the
  // curb back out to the full corner landing before the Outer Road arc.
  if(side>0 || x<=deck.hollisterLanding || x>=deck.outerLanding)return deck.walk;
  return deck.curb;
}

export function bearingLimits(x:number) {
  const north=-11.52+northInset,south=11.52;
  return x<7500 ? [north,south] : [south,north];
}
