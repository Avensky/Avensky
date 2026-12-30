// Additional materials for both regional cameras, starting at layer 7.
// Keep the six surface, paint and coastal layers stable.
// Keep the fixed signal aspects distinct from bike paint and sign faces.
export const signalLayers={green:32,red:33} as const;
export const stationLayers={aqua:34,solar:35} as const;
const aqua=0x62f5ef;
const signalGreen=0x32ff99,signalRed=0xff3425;
export function bayEmission(color:number) {
  return color===aqua || color===0xffeab1 || color===signalGreen || color===signalRed ? color : 0;
}

export const bayColors = [
  0xc1b6a3, 0x71818b, 0x517b93, 0xe6d6bb, 0xab5a40, 0x527444,
  0x795039, 0x308492, 0x293b49, 0xe1a541, 0xe4e8df,
  0x248962, 0x678245, 0x606b69, 0xffeab1, 0xbe4551, 0x3baebc, 0x776599,
  0xb58559, 0xe7bd7c, 0xc4996f, 0xa27a56, 0x916645, 0xc39760, 0xff6419,
  signalGreen, signalRed, aqua, 0x183654,
] as const;

export const bajaLayers = {
  dirt:25, sand:26, shoulder:27, bank:28, dirtTrack:29, sandTrack:30, orange:31,
} as const;
export function isBajaGround(layer:number) {
  return layer>=bajaLayers.dirt && layer<=bajaLayers.bank;
}
