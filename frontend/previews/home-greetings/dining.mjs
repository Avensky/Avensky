import { seatDistance } from "./motion.mjs";

// Dimensions match InteractionChair, oriented along the facing axis.
export function diningFurniture(box, solo, distance = seatDistance, table = !solo, top = .79, aisle = false) {
  for (const sign of solo ? [1] : [-1, 1]) {
    const x = sign * distance - (aisle && sign < 0 ? .09 : 0);
    box([.46, .06, .48], [x, .425, 0], 0x36484b);
    box([.055, .35, .47], [x + sign * .207, .725, 0], 0x36484b);
    for (const a of [-.175, .175]) for (const b of [-.195, .195])
      box([.036, .42, .036], [x + a, .21, b], 0x626c71);
    for (const b of [-.195, .195]) box([.029, .145, .029], [x + sign * .197, .49, b], 0x626c71);
  }
  if (!table) return;
  const dy = top - .79;
  box([aisle ? .492 : .52, .045, 1.24], [0, .7675 + dy, 0], 0xb57950);
  box([.49, .023, 1.21], [0, .735 + dy, 0], 0x6c3e29);
  box([.177, .003, 1.23], [0, .792 + dy, 0], 0xeed8b4);
  for (const a of aisle ? [-.104, .104] : [-.19, .19]) for (const b of [-.53, .53])
    box([.048, .73 + dy, .048], [a, (.73 + dy) / 2, b], 0x513327);
}
