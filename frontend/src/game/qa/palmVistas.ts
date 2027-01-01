import {exit4Axis} from "../../world/palmExit4Sign.ts";

type Vista = {
  title: string;
  eye: [number,number,number];
  aim: [number,number,number];
  focus: [number,number];
  fov: number;
};

// Keep both approaches at the same scale. Aim short of the crossing so
// the westbound pocket stays in the foreground while streaming the junction.
function westboundPocket(street:string,x:number,y:number,z:number):Vista {
  return {title:"Coronado Ave · west at "+street, eye:[x+41,y+46,z], aim:[x+12,y,z], focus:[x,z], fov:63};
}

const board=exit4Axis(), approach=exit4Axis(board.z-52.15);

// +X looks east, +Z looks south. Keep the lens inside or immediately
// alongside the public right of way, with the stream centered on the subject.
export const palmVistas = {
  east: { title:"Palm looking east", eye:[6888,12.65,14661.65], aim:[7030,13.6,14660], focus:[7000,14659], fov:44 },
  overview: { title:"Interchange overview", eye:[6840,120,14812], aim:[6997,10,14640], focus:[6980,14659], fov:50 },
  bridge: { title:"On the overpass", eye:[7004,13.38,14663.6], aim:[7052,12.7,14674], focus:[7052,14659], fov:56 },
  freeway: { title:"I-5 below Palm", eye:[7043,14.15,14674.25], aim:[7085,4.2,14733], focus:[7096,14727], fov:58 },
  garden: { title:"Bike path rejoin", eye:[6982,12.76,14677.62], aim:[6992,11.65,14671.9], focus:[6995.635,14672.25], fov:54 },
  approach: { title:"Facing the flyover from Exit 5A", eye:[6930.96,13.72,14623], aim:[6930.7,12.3,14685], focus:[6930,14665], fov:59 },
  // Eastbound lane four, the fork, then the driver's and rider's views of the same crossing.
  split: { title:"Freeway lanes", eye:[6654,6.1,14672.6], aim:[6704,8.5,14670.3], focus:[6704,14670], fov:43 },
  ramp: { title:"I-5 North and South split", eye:[6730,8.46,14674.85], aim:[6800,9,14669], focus:[6791,14676], fov:52 },
  slip: { title:"I-5 South approach", eye:[6844,12.34,14688.05], aim:[6885,10.35,14698.6], focus:[6885,14698.7], fov:48 },
  yield: { title:"I-5 South yield", eye:[6935,13.07,14711.8], aim:[6959,11.9,14709.25], focus:[6955,14717], fov:64 },
  cycle: { title:"Bike crossing", eye:[6937,12.44,14717.47], aim:[6955,11.6,14712.3], focus:[6955,14717], fov:63 },
  trail: { title:"Under the ramp", eye:[6961,12.53,14713.5], aim:[6971,12.36,14684], focus:[6971,14688], fov:66 },
  // Look across the slip from its outer bank. Keep both the green crossing
  // in the foreground and the first exposed column beyond the end of fill.
  bank: { title:"Flyover from I-5 South", eye:[6952,13.26,14727], aim:[6945,14,14692], focus:[6954,14691.53], fov:74 },
  south: { title:"I-5 South descent", eye:[6972.7,12.77,14721.78], aim:[7018.39,8.8,14739.99], focus:[7018.39,14739.99], fov:50 },
  exit: { title:"Exit 5A north", eye:[7155.7,5.32,14913], aim:[7148,6.6,14852], focus:[7141,14884], fov:49 },
  climb: { title:"Climb to Palm", eye:[7159,7.8,14797], aim:[7159,12,14674], focus:[7160,14710], fov:43 },
  signal: { title:"Northbound signal", eye:[7161.825,12.29,14693], aim:[7155,13,14648], focus:[7160,14660], fov:55 },
  return: { title:"Palm looking west", eye:[7195,11.52,14652], aim:[7145,14,14649], focus:[7125,14655], fov:49 },
  hollister: { title:"Hollister and Blue Line", eye:[7354,14.25,14665.65], aim:[7412,14.2,14661.5], focus:[7383.3,14661.51], fov:55 },
  island: { title:"East from Hollister", eye:[7385.5,14.85,14665.75], aim:[7405,13.48,14662.85], focus:[7404,14665], fov:54 },
  eastgate: { title:"East across the rails", eye:[7407,14.85,14665.6], aim:[7425,13.4,14662.1], focus:[7416,14665], fov:55 },
  turnwest: { title:"Westbound left at Hollister", eye:[7424,14.75,14659.1], aim:[7401,13.35,14661.15], focus:[7410.74,14661], fov:54 },
  station: { title:"Palm Avenue Station", eye:[7464,69,14729], aim:[7410,12.4,14636], focus:[7410.74,14661.51], fov:59 },
  parkride: { title:"Palm Station · park and ride", eye:[7460,121,14355], aim:[7455,12.4,14517], focus:[7456,14560], fov:40 },
  palmcourt: { title:"Palm Station · garden court", eye:[7431.6,14.23,14643.1], aim:[7435.1,14.47,14634.5], focus:[7436,14634], fov:57 },
  benches: { title:"Palm Station · seat check", eye:[7447.45,14.03,14642.75], aim:[7445.04,13.47,14639.77], focus:[7436,14634], fov:39 },
  platforms: { title:"Palm Station · boarding platforms", eye:[7415.9,14.58,14634], aim:[7413.1,14.9,14609], focus:[7416,14609], fov:65 },
  palmlights: { title:"Palm Station at night", eye:[7423.54,21.5,14651.51], aim:[7411.84,12.45,14620.51], focus:[7416,14620.5], fov:28 },
  parking: { title:"Turn into station parking", eye:[7462,14.45,14655], aim:[7453,13.25,14617], focus:[7458,14633], fov:65 },
  gates: { title:"Westbound at the tracks", eye:[7448,14.32,14654.1], aim:[7405,14,14660], focus:[7410.74,14654], fov:58 },
  centerlane: { title:"Hollister to I-5 North", eye:[7370,14.21,14657.55], aim:[7262,7.95,14659.5], focus:[7304,14657], fov:53 },
  harris: { title:"Station access and Harris", eye:[7493,15.18,14654.2], aim:[7432,14.25,14660.5], focus:[7458,14661.51], fov:53 },
  north: { title:"Stacked bridges", eye:[7101.425,5.1439,14726], aim:[7085,7.4,14641], focus:[7088,14660], fov:42 },
  under: { title:"Main Street sign", eye:[7095,4.27,14693], aim:[7087,10,14651], focus:[7088,14660], fov:60 },
  seat: { title:"Palm bridge embankment", eye:[7091,4.8,14704], aim:[7111,6.5,14668], focus:[7101,14668], fov:55 },
  side: { title:"Ramp hillside", eye:[7082.7,4.32,14531], aim:[7107,7.1,14524], focus:[7081,14575], fov:61 },
  reverse: { title:"Looking back", eye:[7079.8,4.52,14531], aim:[7087,7.9,14631], focus:[7086,14632], fov:50 },
  crest: { title:"On the I-5 North curve", eye:[6969,19.945,14690.75], aim:[7030,20.2,14667.18], focus:[6970,14691], fov:61 },
  descent: { title:"Northbound descent", eye:[7108.43,14.945,14520], aim:[7093,7.9,14406], focus:[7106,14520], fov:53 },
  merge: { title:"Palm return merge", eye:[7097.23,9.79,14432], aim:[7081,6.63,14310], focus:[7097,14432], fov:53 },
  auxiliary: { title:"I-5 North merge", eye:[7079.67,7.23,14285], aim:[7061,5.92,14161], focus:[7079.67,14285], fov:52 },
  main: { title:"Exit 5B to Main Street", eye:[6985.4,7.33,13586], aim:[6973,5.9,13456], focus:[6976,13505], fov:55 },
  loop: { title:"Palm West to I-5 South", eye:[6947,87,14688], aim:[7000,5,14603], focus:[7000,14604], fov:56 },
  bend: { title:"Southbound loop", eye:[6986,12.24,14641.4], aim:[6962,10.1,14624], focus:[6980,14609], fov:62 },
  crown: { title:"Flyover hill", eye:[6954,13.23,14661.85], aim:[6941,14,14691], focus:[6941,14692], fov:72 },
  fork: { title:"Beach and Silver Strand", eye:[4394,7.42,14626.7], aim:[4317,6.7,14617], focus:[4317,14617], fov:52 },
  ninth: { title:"9th Street", eye:[4622,6.22,14640.4], aim:[4548,4.5,14639], focus:[4548,14646], fov:51 },
  stop: { title:"Florence side-street stop", eye:[5242,9.4,14686], aim:[5244,9.6,14677], focus:[5240,14674], fov:61 },
  allway: { title:"Donax and 11th · four-way stop", eye:[4860,7.9,14819], aim:[4893,7.35,14817], focus:[4894,14817], fov:54 },
  tee: { title:"18th Street · T intersection", eye:[6337,6.85,14672], aim:[6372,4.3,14679], focus:[6372,14671], fov:55 },
  florence: { title:"Florence crest", eye:[5200,9.31,14661.6], aim:[5340,7.7,14663], focus:[5240,14661], fov:48 },
  divider: { title:"16th Street · westbound median lights", eye:[5968,9.4,14653.8], aim:[5918,10.2,14653.6], focus:[5920,14653], fov:39 },
  wash: { title:"1350 Palm · car wash exit", eye:[5443,14,14652], aim:[5416,5,14641], focus:[5419,14647], fov:50 },
  queue: { title:"13th Street · long westbound left", eye:[5475,36,14687], aim:[5404,4.8,14654], focus:[5419,14649], fov:46 },
  turn16: { title:"16th Street · bike crossing and right turn", eye:[5846,9.6,14673.4], aim:[5902,5.5,14676.8], focus:[5921,14674], fov:49 },
  wetland: { title:"East toward 16th", eye:[5654,5.02,14668.3], aim:[5845,6.65,14669], focus:[5760,14669], fov:43 },
  saturn: { title:"Saturn Boulevard", eye:[6565,5.7,14652], aim:[6502,1.8,14652], focus:[6516,14660], fov:44 },
  night: { title:"Saturn Boulevard at night", eye:[6462,4.19,14670.7], aim:[6545,3.26,14670.2], focus:[6520,14670], fov:55 },
  plaza: { title:"Saturn north to Southland", eye:[6509.2,3.33,14576], aim:[6518,2.75,14458], focus:[6514,14466], fov:53 },
  donax: { title:"Saturn south to Donax", eye:[6548.28,4.49,14810.71], aim:[6574.25,4.4,14861.23], focus:[6574.25,14861.23], fov:52 },
  thirteenth: { title:"13th Street and Donax", eye:[5354,8.6,14764], aim:[5351,6.65,14828], focus:[5354,14820], fov:56 },
  pocket: { title:"11th Street · left-turn divider", eye:[4965,22,14639], aim:[4919,5.6,14652], focus:[4919,14652], fov:49 },
  median: { title:"Palm planted median", eye:[5496,7.9,14666.1], aim:[5577,3.4,14657], focus:[5560,14666], fov:55 },
  rainbow: { title:"Rainbow bus pull-in", eye:[3961,12.7,14390], aim:[3932,4.3,14354], focus:[3929,14355], fov:54 },
  bikeway: { title:"Bayshore bike connection", eye:[4097,28,14034], aim:[4066,2.3,13987], focus:[4068,13980], fov:54 },
  seacoast: { title:"Beach sidewalk", eye:[3195,8,14653], aim:[3090,3.9,14649], focus:[3125,14650], fov:53 },
  i5divider: { title:"I-5 · inside shoulders", eye:[7373,26,15282], aim:[7342,4.6,15252], focus:[7344,15252], fov:52 },
  northlink: { title:"I-5 North · Coronado to Palm", eye:[7320,342,15225], aim:[7257,4,15146], focus:[7257,15146], fov:64 },
  exit4sign: { title:"I-5 South · Coronado Avenue sign",
    eye:[approach.x,approach.y+1.8,approach.z], aim:[board.x,board.y+4.4,board.z],
    focus:[board.x,board.z], fov:48 },
  exit4: { title:"I-5 South · Exit 4 turns", eye:[7374.5,13.35,15426], aim:[7379,13,15472], focus:[7379.97,15459], fov:51 },
  exit4west: { title:"Coronado Ave · west over Exit 4", eye:[7615,825,15260], aim:[7465,6,15260], focus:[7500,15425], fov:78 },
  exit4north: { title:"I-5 North · Exit 4 to Outer Road", eye:[7861,286,15943], aim:[7740,6,15769], focus:[7770,15780], fov:67 },
  hollisterwalk: { title:"Hollister · Crosswalks and freeway entrance", eye:[7390,82,15503], aim:[7387,11,15470], focus:[7380,15475], fov:47 },
  outerapproach: { title:"Outer Road facing I-5 North", eye:[7709.775,15.8,15448], aim:[7708,10.85,15491], focus:[7707,15490], fov:47 },
  outerhill: { title:"I-5 North · dirt crest above the loop", eye:[7659,10.45,15561], aim:[7659,12.1,15524], focus:[7659,15558], fov:53 },
  outerbend: { title:"Outer Road to Palm", eye:[7655,161,15443], aim:[7554,9,15337], focus:[7554,15335], fov:62 },
  coronadoover: { title:"Coronado Avenue over I-5", eye:[7565,209,15668], aim:[7549,7,15477], focus:[7553,15475], fov:54 },
  coronadowest: { title:"West to the I-5 South return", eye:[7472,38,15449], aim:[7409,9,15455], focus:[7425,15473], fov:56 },
  outerroad: { title:"Outer Road facing west", eye:[7811,79,15467], aim:[7690,9,15485], focus:[7716,15475], fov:55 },
  coronadoterminal: { title:"Hollister St · Coronado Avenue lanes", eye:[7367,93,15483], aim:[7367,11.6,15475.615], focus:[7379.97,15475.615], fov:58 },
  hollisterlights: { title:"Coronado at Hollister · night", eye:[7399,30,15468.5], aim:[7379,15,15475.6], focus:[7379.97,15475.615], fov:61 },
  coronadosaturn: { title:"Saturn south to Coronado", eye:[6566.6,18.1,15438], aim:[6569,12.3,15476.2], focus:[6569.59,15471.48], fov:42 },
  hollistersaturn: { title:"Coronado Ave · Hollister to Saturn", eye:[6975,310,15481], aim:[6975,9,15474], focus:[6975,15474], fov:84 },
  nestor: westboundPocket("Nestor Way",7253.54,10.70,15474.17),
  greenbay: westboundPocket("Green Bay St",6972.97,10.15,15474.90),
  coronado: { title:"Coronado Avenue", eye:[6263.25,11.82,15469.77], aim:[6130,10.4,15468.99], focus:[6164.3,15471.12], fov:48 },
} satisfies Record<string,Vista>;
export type PalmVista = keyof typeof palmVistas;
export const palmViews = Object.keys(palmVistas) as PalmVista[];
export type CameraMode = "chase" | PalmVista;
